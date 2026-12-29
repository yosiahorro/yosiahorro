// Envío automático de contratos al CRM. La configuración está en la tabla ajustes, clave "crm", y no en el repositorio:
//   { "url": "https://…/api", "real": false, "tarifas": { "hogar|luz||naturgy-tranquila": { "retailer", "tariff", "access" } } }
// En luz 2.0TD el catálogo puede tener una tarifa hasta 10 kW ("tariff") y otra para más de 10 kW ("mas10").
// Cada tarifa de la web va con su equivalente exacto en el catálogo del CRM. Las que no están ahí no se envían.
import { slug } from "./calculo.js";
import { hoyES } from "./correo.js";
import { marcaSolicitud } from "./analisis.js";
import { esc, fecha } from "./pagina.js";
import { enTexto } from "./tarifa.js";

const ESPERA = 20e3, ATASCADO = 10 * 60e3, MAX_INTENTOS = 6;
const MAX_DOCUMENTOS = 5, MAX_BASE64 = 9.5e6; // el CRM admite 5 adjuntos y 10 MB por petición

// rechazo: el CRM no acepta los datos. revisar: lo tiene que mirar Pablo. Cualquier otro error se repite solo:
// el CRM reconoce cada contrato por su identificador, así que repetirlo nunca crea otro.
export class FalloCrm extends Error { constructor(tipo, texto, errores) { super(texto); this.tipo = tipo; this.errores = errores; } }

const ajuste = async (env, clave) => JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(clave).first())?.valor ?? "null");
const encendido = env => env.CRM === "simulado" || env.CRM === "api";
export const configura = async env => encendido(env) ? await ajuste(env, "crm") : null;

export const idTarifa = t => [t.ambito, t.energia, t.peaje || "", slug(t.datos)].join("|"); // igual que idDe() en web/app.js
export const ofertas = async env => Object.keys((await configura(env))?.tarifas ?? {});
export const vaAlCrm = async (env, tarifa) => !!tarifa && !tarifa.mano && (await ofertas(env)).includes(idTarifa(tarifa));

// En 2.0TD el formulario pregunta si se pasa de 10 kW. Igual que conPot() en web/app.js
export const pidePotencia = t => t.energia === "luz" && ["", "2.0TD"].includes(t.peaje || "");

export function cupsValido(v) {
  const m = /^ES(\d{16})([A-Z]{2})(\d[FPRCXYZ])?$/.exec(v);
  if (!m) return false;
  const n = Number(BigInt(m[1]) % 529n), L = "TRWAGMYFPDXBNJZSQVHLCKE";
  return m[2] === L[Math.floor(n / 23)] + L[n % 23];
}

function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf", "image/webp": "webp", "image/heic": "heic" };

// Primero el DNI y después la factura. Lo que no cabe se queda fuera y se dice. leidos: los que ya se han traído, si van en varios contratos
async function documentos(env, archivos, leidos = null) {
  const orden = c => ["dni-delante", "dni-detras"].indexOf(c) + 1 || 3, lista = [...archivos].sort((a, b) => orden(a.campo) - orden(b.campo));
  const van = []; let peso = 0, fuera = 0;
  for (const f of lista) {
    const mide = Math.ceil(f.bytes / 3) * 4;
    if (van.length >= MAX_DOCUMENTOS || peso + mide > MAX_BASE64) { fuera++; continue; }
    const trae = async () => { const o = await env.ARCHIVOS.get(f.clave); return o && base64(new Uint8Array(await o.arrayBuffer())); }, dni = f.campo !== "factura" && !f.campo.startsWith("factura-");
    const b = await (dni && leidos ? leidos[f.clave] ??= trae() : trae());
    if (!b) throw new FalloCrm("revisar", "Falta un documento de la solicitud. No se ha enviado nada.");
    peso += mide;
    van.push({ doc_type: dni ? "dni" : "invoice", filename: `${dni ? f.campo : "factura"}-${van.length + 1}.${EXTENSION[f.tipo] || "bin"}`, content_base64: b });
  }
  return { van, fuera };
}

const tipoDoc = nif => /^[XYZ]/.test(nif) ? "nie" : "dni";
export function contratoDe(s, cfg) {
  const d = JSON.parse(s.datos), t = d.titular, x = d.suministro, eq = cfg.tarifas?.[idTarifa(d.tarifa)];
  if (!eq?.retailer || !eq.tariff) throw new FalloCrm("revisar", "Esta tarifa no tiene equivalente en el catálogo del CRM. No se ha enviado nada.");
  if (eq.mas10 && !["hasta10", "mas10"].includes(x.potencia)) throw new FalloCrm("revisar", "Falta saber si la potencia pasa de 10 kW. No se ha enviado nada.");
  const empresa = t?.tipo === "sociedad", nombre = t ? t.nombre : d.nombre, nif = t ? t.nif : d.nif;
  return {
    external_id: s.id,
    customer: {
      customer_type: empresa ? "empresa" : t ? "autonomo" : "particular", name: nombre, nif, nif_kind: empresa ? "cif" : tipoDoc(nif), email: d.correo, phone: d.telefono,
      ...(empresa ? { signer: { full_name: t.representante, document_number: d.firmanteNif, document_kind: tipoDoc(d.firmanteNif) } } : {}),
    },
    supply: {
      ...(d.tarifa.energia === "gas" ? { product: "gas" } : {}), cups: x.cups, street_name: x.calle, street_number: x.numero, ...(x.piso ? { floor: x.piso } : {}),
      postal_code: x.cp, city: x.municipio, province_code: x.cp.slice(0, 2), ...(eq.access || d.tarifa.peaje ? { access_tariff: eq.access || d.tarifa.peaje } : {}),
    },
    contract: { retailer: eq.retailer, tariff: x.potencia === "mas10" && eq.mas10 || eq.tariff, iban: d.iban, iban_holder_name: nombre, notes: `Precios que vio el cliente:\n${enTexto({ ...d.tarifa, anual: undefined })}`.slice(0, 4000) },
  };
}

async function llama(env, cfg, ruta, cuerpo) {
  if (!env.CRM_CLAVE) throw new FalloCrm("revisar", "Falta guardar la clave del CRM en Cloudflare.");
  if (!/^https:\/\//.test(cfg.url || "")) throw new FalloCrm("revisar", "Falta la dirección del CRM.");
  const r = await fetch(cfg.url + ruta, { method: cuerpo ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(ESPERA), headers: { authorization: `Bearer ${env.CRM_CLAVE}`, accept: "application/json", ...(cuerpo ? { "content-type": "application/json" } : {}) }, body: cuerpo && JSON.stringify(cuerpo) });
  if (r.status === 401) throw new FalloCrm("revisar", "El CRM no acepta la clave.");
  if (r.status === 429 || r.status >= 500) throw new Error("El CRM no está disponible ahora mismo.");
  return { estado: r.status, json: await r.json().catch(() => null) };
}

// Los mensajes del CRM no se copian: podrían repetir datos de la persona. Bastan el campo y el código
const CAMPO = { "customer.nif": "DNI, NIE o CIF", "supply.cups": "CUPS", "contract.iban": "IBAN", "contract.retailer": "compañía", "contract.tariff": "tarifa", "customer.phone": "teléfono", "customer.email": "correo" };
function motivoDe(errores) {
  const l = (Array.isArray(errores) ? errores : []).map(e => {
    const c = String(e?.field ?? "").replace(/[^\w.[\]]/g, "").slice(0, 50), n = CAMPO[c] || c || "sin detalle";
    return e?.code === "conflict" ? `${c ? n : "El titular o el suministro"}: ya consta en el CRM, habla con tramitación` : `${n}: no válido`;
  });
  return l.length ? `${[...new Set(l)].join(". ")}.` : "El CRM no ha dicho por qué.";
}

// Con una solicitud de prueba, el CRM solo valida y no guarda nada
async function crea(env, cfg, contrato, ensayo) {
  if (env.CRM === "simulado") return;
  const { estado, json } = await llama(env, cfg, `/v1/ingest/contracts${ensayo ? "?dry_run=true" : ""}`, contrato);
  if (estado === 200 && ["ok", "duplicate"].includes(json?.status)) return;
  if (json?.status === "rejected" || estado === 422) throw new FalloCrm("rechazo", motivoDe(json?.errors), json?.errors);
  throw new FalloCrm("revisar", `El CRM ha contestado algo inesperado (${estado}).`);
}

// Un documento ilegible o con contraseña hace que el CRM rechace el contrato entero. Si es lo único que falla, se envía sin él
async function creaSinMalos(env, cfg, contrato, ensayo) {
  try { await crea(env, cfg, contrato, ensayo); return 0; } catch (e) {
    const malos = new Set((Array.isArray(e.errores) ? e.errores : []).map(x => /^documents\.(\d+)/.exec(x?.field)?.[1]));
    if (e.tipo !== "rechazo" || !malos.size || malos.has(undefined)) throw e;
    await crea(env, cfg, { ...contrato, documents: contrato.documents.filter((_, i) => !malos.has(String(i))) }, ensayo);
    return malos.size;
  }
}

export async function encola(env, { id, datos }) {
  const n = JSON.parse(datos).suministros?.length || 0, ahora = Date.now();
  await env.DB.batch([env.DB.prepare("INSERT INTO envios (solicitud, tocado) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(id, ahora), ...n ? [env.DB.prepare("INSERT INTO envios_partes (solicitud, n, tocado) SELECT ?, value, ? FROM json_each(?) WHERE true ON CONFLICT DO NOTHING").bind(id, ahora, JSON.stringify(Array.from({ length: n }, (_, i) => i + 1)))] : []]);
}
const cuantos = n => n === 1 ? "1 documento" : `${n} documentos`;
const notas = (ensayo, malos, fuera) => [ensayo && "Ensayo: el CRM lo da por bueno y no ha guardado nada.", malos && `El CRM no puede leer ${cuantos(malos)}: pídeselo al cliente y mándalo tú.`, fuera && `No ha cabido todo. Falta por mandar: ${cuantos(fuera)}.`].filter(Boolean).join(" ");

// ---------- Varios suministros ----------
// Uno por suministro, con su propio identificador. Van por tandas: cada visita del servidor tiene un tope de peticiones y de memoria
const TANDA = 20, A_LA_VEZ = 2, CORTE = 20e3;
export const partesDe = async (env, id) => (await env.DB.prepare("SELECT * FROM envios_partes WHERE solicitud = ? ORDER BY n").bind(id).all()).results;
async function enviaPartes(env, cfg, s, archivos, ensayo, tope) {
  const d = JSON.parse(s.datos), ini = Date.now(), leidos = {}, cola = (await partesDe(env, s.id)).filter(p => p.estado === "pendiente").slice(0, tope);
  const una = async p => {
    const x = d.suministros[p.n - 1], queda = (estado, motivo = "") => env.DB.prepare("UPDATE envios_partes SET estado = ?, motivo = ?, intentos = intentos + 1, tocado = ? WHERE solicitud = ? AND n = ?").bind(estado, motivo.slice(0, 300), Date.now(), s.id, p.n).run();
    try {
      // Con la misma tarifa pero otros precios, la del catálogo no es la que ha firmado
      if (x.tarifa.mano) throw new FalloCrm("revisar", "Es una oferta escrita a mano: tramítala tú. No se ha enviado nada.");
      const contrato = contratoDe({ id: `${s.id}-${p.n}`, datos: JSON.stringify({ ...d, ...d.titular && x.tarifa.ambito === "hogar" ? { titular: undefined, nombre: d.titular.nombre, nif: d.titular.nif } : {}, suministros: undefined, tarifa: x.tarifa, suministro: x.suministro }) }, cfg);
      const { van, fuera } = await documentos(env, archivos.filter(f => f.campo === `factura-${p.n}` || f.campo.startsWith("dni-")), leidos); contrato.documents = van;
      await queda("enviado", notas(ensayo, await creaSinMalos(env, cfg, contrato, ensayo), fuera));
    } catch (e) {
      if (e instanceof FalloCrm) return queda(e.tipo === "rechazo" ? "rechazado" : "revisar", e.message);
      console.error("crm: se repetirá", s.id, p.n, e.name);
      await (p.intentos + 1 < MAX_INTENTOS ? queda("pendiente", "El CRM no ha contestado bien.") : queda("revisar", `${MAX_INTENTOS} intentos sin respuesta del CRM.`)); return "corta";
    }
  };
  let corta = false; await Promise.all(Array.from({ length: A_LA_VEZ }, async () => { while (cola.length && !corta && Date.now() - ini < CORTE) if (await una(cola.shift()) === "corta") corta = true; })); // si no contesta, no se insiste con los demás
  return { ...resume(await partesDe(env, s.id), d.suministros, ensayo), corta };
}
// Cómo va la solicitud entera. Solo es «rechazado» si no ha entrado ninguno: si no, se podría contratar otra vez lo que ya está dentro
function resume(partes, l, ensayo) {
  const de = e => partes.filter(p => p.estado === e), si = de("enviado").length, espera = de("pendiente").length, mal = [...de("rechazado"), ...de("revisar")].sort((a, b) => a.n - b.n), n = partes.length;
  if (espera) return { estado: "pendiente", motivo: `Enviados ${n - espera} de ${n} contratos.`, sigue: 1 };
  if (!mal.length) return { estado: "enviado", motivo: `${n} contratos, uno por suministro.${ensayo ? " Ensayo: el CRM los da por buenos y no ha guardado nada." : ""}${partes.some(p => /pídeselo|cabido/.test(p.motivo)) ? " Falta algún documento: mira cada suministro." : ""}` };
  return { estado: de("rechazado").length === n ? "rechazado" : "revisar", motivo: `${si ? `Han entrado ${si} de ${n} contratos. ` : ""}Mira ${mal.length > 4 ? `${mal.length} suministros` : mal.map(p => l[p.n - 1].nombre).join(", ")}.` };
}

// Devuelve el estado en que queda
export async function envia(env, id, cupo = { n: TANDA }) {
  // Solo uno se la queda, aunque coincidan la tarea de cada hora y el botón del panel
  const mio = await env.DB.prepare("UPDATE envios SET estado = 'enviando', intentos = intentos + 1, tocado = ? WHERE solicitud = ? AND estado = 'pendiente' RETURNING intentos").bind(Date.now(), id).first();
  if (!mio) return null;
  const queda = async (estado, motivo = "", sigue = 0) => {
    await env.DB.prepare("UPDATE envios SET estado = ?, motivo = ?, tocado = ?, sigue = ? WHERE solicitud = ?").bind(estado, motivo.slice(0, 300), Date.now(), sigue, id).run();
    return estado;
  };
  try {
    const cfg = await configura(env);
    if (!cfg) throw new FalloCrm("revisar", "El envío al CRM está apagado.");
    const s = await env.DB.prepare("SELECT * FROM solicitudes WHERE id = ?").bind(id).first(), ensayo = s.modo !== "real";
    // Los contratos de verdad necesitan permiso expreso en la configuración
    if (!ensayo && (cfg.real !== true || env.CRM === "simulado")) throw new FalloCrm("revisar", "El CRM está en pruebas y no acepta contratos de verdad. No se ha enviado nada.");
    const varios = !!JSON.parse(s.datos).suministros, contrato = varios ? null : contratoDe(s, cfg), { results } = await env.DB.prepare("SELECT * FROM archivos WHERE solicitud = ? AND tipo <> ''").bind(id).all();
    if (varios) {
      const r = await enviaPartes(env, cfg, s, results, ensayo, Math.min(TANDA, cupo.n)); cupo.n -= TANDA;
      if (r.estado === "enviado") await marcaSolicitud(env, id, "firma").catch(e => console.error("análisis", e.message));
      return await queda(r.estado, r.motivo, r.sigue && !r.corta ? 1 : 0);
    }
    const { van, fuera } = await documentos(env, results);
    contrato.documents = van;
    const malos = await creaSinMalos(env, cfg, contrato, ensayo);
    // Pedido desde un estudio: ya está enviado a firma, y el estudio también
    if (JSON.parse(s.datos).copia) await marcaSolicitud(env, id, "firma").catch(e => console.error("análisis", e.message));
    return await queda("enviado", notas(ensayo, malos, fuera));
  } catch (e) {
    if (e instanceof FalloCrm) return queda(e.tipo === "rechazo" ? "rechazado" : "revisar", e.message);
    console.error("crm: se repetirá", id, e.name); // sin el mensaje: podría llevar datos de la persona
    return mio.intentos < MAX_INTENTOS ? queda("pendiente", "El CRM no ha contestado bien.") : queda("revisar", `${MAX_INTENTOS} intentos sin respuesta del CRM.`);
  }
}

// Cada hora: repite los que esperan y los que se cortaron a medias
export async function reintenta(env, alerta, ahora = Date.now()) {
  if (!encendido(env)) return;
  await env.DB.prepare("UPDATE envios SET estado = 'pendiente' WHERE estado = 'enviando' AND tocado < ?").bind(ahora - ATASCADO).run();
  const { results } = await env.DB.prepare("SELECT solicitud FROM envios WHERE estado = 'pendiente' AND tocado < ? ORDER BY tocado LIMIT 5").bind(ahora - ATASCADO).all(), mal = [];
  const cupo = { n: TANDA }; for (const { solicitud } of results) if (cupo.n > 0 && ["revisar", "rechazado"].includes(await envia(env, solicitud, cupo))) mal.push(solicitud);
  if (mal.length) await alerta(mal);
}

const SITUACION = { received: "Recibido", in_review: "En revisión", incident: "Incidencia", processing: "En trámite", active: "Activo", rejected: "Rechazado", cancelled: "Cancelado", completed: "Finalizado" };
// Una vez al día, desde las 06:00 de Madrid: pregunta qué contratos han cambiado. Los domingos los repasa todos
export async function sincroniza(env, alerta, ahora = Date.now()) {
  const hoy = hoyES(ahora), hora = Number(new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(ahora));
  if (env.CRM !== "api" || hora < 6) return;
  const cfg = await configura(env), ultima = await ajuste(env, "crm:sincronizado");
  if (cfg?.real !== true || ultima?.dia === hoy) return;
  const base = !ultima || new Date(`${hoy}T12:00:00Z`).getUTCDay() === 0 ? "full=true" : `since=${encodeURIComponent(new Date(ultima.desde - 10 * 60e3).toISOString())}`;
  const mal = []; let cursor = "";
  for (let i = 0; i < 40; i++) {
    const { estado, json } = await llama(env, cfg, `/v1/ingest/contracts/changes?${base}${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    if (estado !== 200 || !Array.isArray(json?.contracts)) throw new Error(`cambios: ${estado}`);
    for (const c of json.contracts) {
      const s = SITUACION[c.status], accion = c.needs_action === true ? 1 : 0;
      if (!s) continue;
      const [, padre, parte] = /^(.{36})-(\d{1,2})$/.exec(String(c.external_id)) || [];
      if (parte) {
        const p = await env.DB.prepare("UPDATE envios_partes SET situacion = ?1, accion = ?2 WHERE solicitud = ?3 AND n = ?4 AND (situacion <> ?1 OR accion <> ?2) RETURNING n").bind(s, accion, padre, +parte).first(); if (!p) continue;
        // En el resumen, lo común a todos los que ya han contestado
        await env.DB.prepare("UPDATE envios SET (situacion, accion) = (SELECT CASE WHEN count(DISTINCT situacion) > 1 THEN 'Según el suministro' ELSE max(situacion) END, max(accion) FROM envios_partes WHERE solicitud = ?1 AND situacion <> '') WHERE solicitud = ?1").bind(padre).run();
        if ((accion || c.status === "incident" || c.status === "rejected") && !mal.includes(padre)) mal.push(padre); continue;
      }
      const cambia = await env.DB.prepare("UPDATE envios SET situacion = ?1, accion = ?2 WHERE solicitud = ?3 AND (situacion <> ?1 OR accion <> ?2) RETURNING solicitud").bind(s, accion, String(c.external_id)).first();
      if (cambia && (accion || c.status === "incident" || c.status === "rejected")) mal.push(cambia.solicitud);
    }
    if (!json.has_more) { cursor = ""; break; }
    cursor = json.next_cursor;
    if (!cursor) throw new Error("cambios: falta el cursor");
  }
  if (cursor) throw new Error("cambios: demasiadas páginas");
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES ('crm:sincronizado', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(JSON.stringify({ dia: hoy, desde: ahora })).run();
  if (mal.length) await alerta(mal);
}

export const envioDe = (env, id) => env.DB.prepare("SELECT * FROM envios WHERE solicitud = ?").bind(id).first();
const TEXTO = { pendiente: "Esperando al CRM", enviando: "Enviando al CRM", enviado: "Enviado al CRM", rechazado: "Rechazado por el CRM", revisar: "Revisar envío al CRM" };
export const textoEnvio = e => e.situacion ? `CRM: ${e.situacion}` : TEXTO[e.estado];

export const estadoParte = p => [textoEnvio(p), p.accion || ["rechazado", "revisar"].includes(p.estado) ? "ro" : p.estado === "enviado" ? "ve" : "gr"];

export function panelEnvio(e, botones = true) {
  if (!e) return "";
  const b = (accion, texto, c = "") => `<form method="post" action="/panel/${esc(e.solicitud)}/${accion}"><button class="${c}">${texto}</button></form>`;
  const mal = e.estado === "rechazado" || e.estado === "revisar";
  return `<h2>Envío al CRM</h2><p${mal || e.accion ? ' class="av"' : ""}><b>${TEXTO[e.estado]}.</b> ${esc(e.motivo)}${e.accion ? " El CRM pide corregir algo." : ""}</p><dl>${e.situacion ? `<dt>Cómo va</dt><dd>${esc(e.situacion)}</dd>` : ""}<dt>Identificador</dt><dd>${esc(e.solicitud)}</dd><dt>Último envío</dt><dd>${fecha(e.tocado)}</dd><dt>Intentos</dt><dd>${e.intentos}</dd></dl>${mal && botones ? b("crm-repetir", "Enviar otra vez") + b("crm-dentro", "Ya lo he metido yo", "g") : ""}`;
}

export async function accionEnvio(env, id, accion) {
  if (accion === "crm-dentro") { await env.DB.prepare("UPDATE envios_partes SET estado = 'enviado', motivo = 'Marcado a mano.', tocado = ? WHERE solicitud = ? AND estado IN ('rechazado', 'revisar')").bind(Date.now(), id).run(); return env.DB.prepare("UPDATE envios SET estado = 'enviado', motivo = 'Marcado a mano.', tocado = ? WHERE solicitud = ? AND estado IN ('rechazado', 'revisar')").bind(Date.now(), id).run(); }
  await env.DB.prepare("UPDATE envios_partes SET estado = 'pendiente', intentos = 0, motivo = '', tocado = ? WHERE solicitud = ? AND estado IN ('rechazado', 'revisar')").bind(Date.now(), id).run();
  await env.DB.prepare("UPDATE envios SET estado = 'pendiente', intentos = 0, motivo = '', tocado = ? WHERE solicitud = ? AND estado IN ('rechazado', 'revisar')").bind(Date.now(), id).run();
  return envia(env, id);
}
