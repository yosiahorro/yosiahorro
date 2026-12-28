// Envío automático de contratos al CRM de una compañía.
// Regla principal: ante la duda no se repite. Un contrato duplicado es peor que uno que Pablo revisa a mano.
import { esc, fecha } from "./pagina.js";

const ESPERA = 12e3, ATASCADO = 10 * 60e3, MAX_INTENTOS = 6;

// Lo que puede responder un conector cuando el contrato no entra:
//   rechazo: el CRM no acepta los datos. No se repite.
//   espera: es seguro que no se ha creado (CRM caído o saturado). Se repite solo.
// Cualquier otro error, también quedarse sin respuesta, es una duda: lo mira Pablo.
export class FalloCrm extends Error { constructor(tipo, texto) { super(texto); this.tipo = tipo; } }

// Cada CRM es un conector con dos funciones:
//   comprueba(env, { iban, cups }, señal) -> { iban, cups }, con true, false o null si no lo sabe
//   crea(env, contrato, señal) -> { referencia }
// `entorno` dice qué solicitudes acepta. Las claves van en secretos de Cloudflare, nunca aquí.
export const CONECTORES = {
  // No envía nada a ningún sitio. Sirve para ensayar el recorrido entero con datos inventados.
  simulado: {
    entorno: () => "pruebas",
    comprueba: async () => ({ iban: true, cups: true }),
    crea: async (env, c) => ({ referencia: `SIMULADO-${c.ref.slice(0, 8)}` }),
  },
};

const conector = env => env.CRM && Object.hasOwn(CONECTORES, env.CRM) ? CONECTORES[env.CRM] : null;
export const companias = env => conector(env) ? String(env.CRM_COMPANIAS || "").split(",").map(x => x.trim()).filter(Boolean) : [];
export const vaAlCrm = (env, tarifa) => !!tarifa && companias(env).includes(tarifa.datos.compania);
// Una solicitud de prueba nunca llega a un CRM de verdad, ni una de verdad a uno de pruebas
const encaja = (env, modo) => conector(env).entorno(env) === (modo === "real" ? "real" : "pruebas");

export function cupsValido(v) {
  const m = /^ES(\d{16})([A-Z]{2})(\d[FPRCXYZ])?$/.exec(v);
  if (!m) return false;
  const n = Number(BigInt(m[1]) % 529n), L = "TRWAGMYFPDXBNJZSQVHLCKE";
  return m[2] === L[Math.floor(n / 23)] + L[n % 23];
}

const conLimite = f => f(AbortSignal.timeout(ESPERA));

// Antes de enviar la solicitud. Si el CRM no contesta, no se frena a la persona: queda "sin comprobar".
export async function comprueba(env, datos) {
  try {
    const r = await conLimite(s => conector(env).comprueba(env, datos, s));
    return { iban: r?.iban ?? null, cups: r?.cups ?? null };
  } catch (e) { console.error("crm: no comprueba", e.name); return { iban: null, cups: null }; }
}

export const encola = (env, id) => env.DB.prepare("INSERT INTO envios (solicitud, tocado) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(id, Date.now()).run();

function contratoDe(env, s, archivos) {
  const d = JSON.parse(s.datos), t = d.titular;
  return {
    ref: s.id, // el CRM debe guardarla: permite encontrar el contrato si se corta la conexión
    oferta: { compania: d.tarifa.datos.compania, tarifa: d.tarifa.datos.tarifa, energia: d.tarifa.energia, peaje: d.tarifa.peaje, ambito: d.tarifa.ambito, precios: d.tarifa.datos },
    titular: t ? { ...t } : { tipo: "particular", nombre: d.nombre, nif: d.nif },
    correo: d.correo, telefono: d.telefono, iban: d.iban, suministro: d.suministro,
    documentos: archivos.map(f => ({ campo: f.campo, nombre: f.nombre, tipo: f.tipo, lee: async () => (await env.ARCHIVOS.get(f.clave)).arrayBuffer() })),
  };
}

// Devuelve el estado en que queda
export async function envia(env, id) {
  // Solo uno se la queda, aunque coincidan la tarea de cada hora y el botón del panel
  const mio = await env.DB.prepare("UPDATE envios SET estado = 'enviando', intentos = intentos + 1, tocado = ? WHERE solicitud = ? AND estado = 'pendiente' RETURNING intentos").bind(Date.now(), id).first();
  if (!mio) return null;
  const queda = async (estado, motivo = "", referencia = "") => {
    await env.DB.prepare("UPDATE envios SET estado = ?, motivo = ?, referencia = ?, tocado = ? WHERE solicitud = ?").bind(estado, String(motivo).slice(0, 200), String(referencia).slice(0, 80), Date.now(), id).run();
    return estado;
  };
  let contrato;
  try {
    const s = await env.DB.prepare("SELECT * FROM solicitudes WHERE id = ?").bind(id).first();
    if (!conector(env)) return await queda("revisar", "El envío al CRM está apagado.");
    if (!encaja(env, s.modo)) return await queda("revisar", s.modo === "real" ? "Es una solicitud real y el CRM está en pruebas." : "Es una solicitud de prueba y el CRM es el de verdad.");
    const { results } = await env.DB.prepare("SELECT * FROM archivos WHERE solicitud = ? AND tipo <> ''").bind(id).all();
    contrato = contratoDe(env, s, results);
  } catch (e) { console.error("crm: no se prepara", id, e.message); return queda("revisar", "No se ha podido preparar el contrato. No se ha enviado nada."); }
  try {
    const r = await conLimite(señal => conector(env).crea(env, contrato, señal));
    return r?.referencia ? await queda("enviado", "", r.referencia) : await queda("revisar", "El CRM ha contestado sin número de contrato.");
  } catch (e) {
    if (e.tipo === "rechazo") return queda("rechazado", e.message);
    if (e.tipo === "espera") return mio.intentos < MAX_INTENTOS ? queda("pendiente", e.message) : queda("revisar", `${MAX_INTENTOS} intentos sin éxito. ${e.message}`);
    console.error("crm: duda", id, e.name); // sin el mensaje: podría llevar datos de la persona
    return queda("revisar", "El CRM no ha confirmado si el contrato ha entrado.");
  }
}

// Cada hora: repite los que esperan y saca de "enviando" los que se quedaron a medias. Avisa de los que necesitan a Pablo.
export async function reintenta(env, alerta, ahora = Date.now()) {
  const { results: a } = await env.DB.prepare("UPDATE envios SET estado = 'revisar', motivo = 'El envío se cortó a medias.', tocado = ? WHERE estado = 'enviando' AND tocado < ? RETURNING solicitud").bind(ahora, ahora - ATASCADO).all();
  const mal = a.map(x => x.solicitud);
  const { results } = await env.DB.prepare("SELECT solicitud FROM envios WHERE estado = 'pendiente' AND tocado < ? ORDER BY tocado LIMIT 10").bind(ahora - ATASCADO).all();
  for (const { solicitud } of results) if (["revisar", "rechazado"].includes(await envia(env, solicitud))) mal.push(solicitud);
  if (mal.length) await alerta(mal);
}

export const envioDe = (env, id) => env.DB.prepare("SELECT * FROM envios WHERE solicitud = ?").bind(id).first();
export const TEXTO = { pendiente: "Esperando al CRM", enviando: "Enviando al CRM", enviado: "En el CRM", rechazado: "Rechazado por el CRM", revisar: "Revisar envío al CRM" };

export function panelEnvio(e) {
  if (!e) return "";
  const b = (accion, texto, c = "") => `<form method="post" action="/panel/${esc(e.solicitud)}/${accion}"><button class="${c}">${texto}</button></form>`;
  const mal = e.estado === "rechazado" || e.estado === "revisar";
  return `<h2>Envío al CRM</h2><p${mal ? ' class="av"' : ""}><b>${TEXTO[e.estado]}.</b> ${esc(e.motivo)}</p><dl>${e.referencia ? `<dt>Número en el CRM</dt><dd>${esc(e.referencia)}</dd>` : ""}<dt>Último cambio</dt><dd>${fecha(e.tocado)}</dd><dt>Intentos</dt><dd>${e.intentos}</dd></dl>${mal ? `${e.estado === "revisar" ? "<p>Antes de enviarlo otra vez, mira en el CRM si ya está. Si está, no lo repitas.</p>" : ""}${b("crm-repetir", "Enviar otra vez")}${b("crm-dentro", "Ya está en el CRM", "g")}` : ""}`;
}

export async function accionEnvio(env, id, accion) {
  if (accion === "crm-dentro") return env.DB.prepare("UPDATE envios SET estado = 'enviado', motivo = 'Marcado a mano.', tocado = ? WHERE solicitud = ? AND estado IN ('rechazado', 'revisar')").bind(Date.now(), id).run();
  await env.DB.prepare("UPDATE envios SET estado = 'pendiente', intentos = 0, motivo = '', tocado = ? WHERE solicitud = ? AND estado IN ('rechazado', 'revisar')").bind(Date.now(), id).run();
  return envia(env, id);
}
