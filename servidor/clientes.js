// Seguimiento de clientes de hogar: quién ha pedido avisos, qué tarifa tiene y a quién le sale mejor una oferta nueva.
// El servidor prepara los correos cuando cambian los precios. Salen cuando la persona da su visto bueno en el panel.
import { cabe, anual, anualFactura, consumoValido, slug } from "./calculo.js";
import { diaES, envia, euros, hoyES, mensaje, nombreDe, puedeEnviar, recogeBajas, sumaMeses } from "./correo.js";
import { botones, etResultado, marcaSolicitud } from "./analisis.js";
import { DIAS_COMPARATIVA } from "./estudio.js";
import { cajaPase, deQuien, filtroDe, opcionesDe, suyo } from "./equipo.js";
import { cabecera, contiene, filtros, hoja, palabras, pie, uno, vuelta } from "./lista.js";
import { cifras, esc, et, fecha, fila as filaDe, llama, pagina, vacio } from "./pagina.js";

const DIA = 864e5;
export const REGLAS = { ahorroMinimo: 30, diasEntreAvisos: 30, diasAntesDePermanencia: 30 };
const POR_TANDA = 12; // El plan gratuito de Cloudflare limita las consultas por ejecución. El resto sale en la hora siguiente.
// Cambiar la versión si cambia el texto que acompaña a la casilla
const TEXTO = "Quiero que YoSíAhorro me escriba por correo solo si encuentra una tarifa de luz o gas que mejore la mía. Como mucho, un aviso al mes. Puedo darme de baja cuando quiera.";
const VERSION = "2026-12-27", ESTADO = { interesado: "Interesado", contratado: "Contratado", descartado: "Sin avisos" };
export const seguimiento = env => env.SEGUIMIENTO === "si" && Number(env.MESES_SEGUIMIENTO) > 0;
const tarifas = async (env, origen) => (await env.ASSETS.fetch(`${origen}/tarifas.json`)).json();
const lee = c => c && { ...c, consumo: JSON.parse(c.consumo || "null"), tarifa: JSON.parse(c.tarifa || "null"), consentimiento: JSON.parse(c.consentimiento) };
const vigentes = (t, k, hoy) => (t[k] || []).filter(o => !o.hasta || o.hasta >= hoy);

// ---------- Entrada desde los formularios ----------
export function validaAvisos(e) {
  if (e.avisos !== true) return null;
  const k = e.energia === "gas" ? "gas" : "luz";
  return { energia: k, consumo: consumoValido(k, e.consumo) };
}

export async function entra(env, origen, s) {
  const d = JSON.parse(s.datos), a = d.avisos;
  if (!a) return;
  // La tarifa es la copia que se guardó con la solicitud
  const t = await tarifas(env, origen), o = d.tarifa?.ambito === "hogar" && d.tarifa.energia === a.energia ? d.tarifa.datos : null;
  const c = [s.modo, d.nombre || "", d.correo || "", d.telefono, a.energia, a.consumo && JSON.stringify(a.consumo), o ? JSON.stringify(o) : null, JSON.stringify({ cuando: Date.now(), texto: TEXTO, version: VERSION, solicitud: s.id, vistas: vistas(t, a.energia) })];
  // Si ya estaba, se actualizan sus datos; no se pisa la tarifa de quien ya ha contratado
  const ya = await env.DB.prepare("SELECT id, estado FROM clientes WHERE telefono = ? AND energia = ? AND modo = ?").bind(d.telefono, a.energia, s.modo).first();
  if (ya) await env.DB.prepare("UPDATE clientes SET nombre = CASE ?1 WHEN '' THEN nombre ELSE ?1 END, correo = CASE ?2 WHEN '' THEN correo ELSE ?2 END, consumo = coalesce(?3, consumo), tarifa = CASE estado WHEN 'contratado' THEN tarifa ELSE coalesce(?4, tarifa) END, estado = CASE estado WHEN 'descartado' THEN CASE WHEN contratada IS NULL THEN 'interesado' ELSE 'contratado' END ELSE estado END, consentimiento = ?5 WHERE id = ?6").bind(c[1], c[2], c[5], c[6], c[7], ya.id).run();
  else await env.DB.prepare("INSERT INTO clientes (id, estado, creado, token, modo, nombre, correo, telefono, energia, consumo, tarifa, consentimiento) VALUES (?, 'interesado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), Date.now(), crypto.randomUUID().replaceAll("-", ""), ...c).run();
}

// ---------- Conservar a los contratados ----------
// APAGADO mientras CONSERVA_MESES no sea un número mayor que cero: el plazo lo tiene que decir el bufete y antes hay que contarlo en la página de privacidad.
// Encendido, cuando se borra la solicitud o el estudio de alguien que contrató, queda su ficha con lo mínimo: nombre, contacto, tarifa, día del contrato y permanencia.
// Nunca DNI, IBAN, CUPS, dirección, firma, factura ni consumo. Es solo para saber quién es cliente: no lleva permiso para avisos y no se le escribe
export const conserva = env => Math.max(0, Math.trunc(Number(env.CONSERVA_MESES)) || 0);
const conPermiso = c => !!c.consentimiento.texto; // sin texto aceptado, es una ficha guardada solo por su contrato
const SIN_PERMISO = "json_object('cuando', json_extract(consentimiento, '$.cuando'), 'base', 'contrato', 'ambito', 'hogar')";

async function guardaContrato(env, { id, solicitud = id, canal, modo, nombre, correo, telefono, energia, ambito, tarifa, dia }) {
  const permanencia = Number(tarifa?.permanencia) > 0 ? sumaMeses(dia, Number(tarifa.permanencia)) : null, t = tarifa ? JSON.stringify(tarifa) : null;
  // Si ya tiene ficha de avisos, se apunta ahí su contrato
  const { meta } = await env.DB.prepare("UPDATE clientes SET permanencia = CASE WHEN contratada IS NULL THEN ?1 ELSE permanencia END, contratada = coalesce(contratada, ?2), tarifa = coalesce(tarifa, ?3), estado = CASE estado WHEN 'descartado' THEN estado ELSE 'contratado' END WHERE json_extract(consentimiento, '$.solicitud') = ?4 AND (canal IS ?5 OR ?5 IS NULL)").bind(permanencia, dia, t, solicitud, canal).run();
  if (!meta.changes) await env.DB.prepare("INSERT INTO clientes (id, modo, creado, estado, nombre, correo, telefono, energia, tarifa, contratada, permanencia, consentimiento, token, canal) VALUES (?, ?, ?, 'descartado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")
    .bind(id, modo, Date.now(), nombre, correo, telefono, energia === "gas" ? "gas" : "luz", t, dia, permanencia, JSON.stringify({ cuando: Date.now(), base: "contrato", ambito }), crypto.randomUUID().replaceAll("-", ""), canal).run();
}
// Justo antes de que se borre sola una solicitud. Si la borra una persona a mano, no se guarda nada
export async function conservaSolicitud(env, id) {
  if (!conserva(env)) return;
  const s = await env.DB.prepare("SELECT s.*, r.energia, r.ambito, r.cerrado FROM solicitudes s JOIN resultados r ON r.ref = s.id WHERE s.id = ? AND r.resultado = 'contratado'").bind(id).first(); if (!s) return;
  const d = JSON.parse(s.datos); await guardaContrato(env, { ...s, nombre: d.nombre || d.titular?.nombre || "", correo: d.correo || "", telefono: d.telefono || "", tarifa: d.tarifa?.datos || null, dia: s.cerrado || hoyES() });
}
// Lo mismo con los estudios que están a punto de borrarse. Del estudio solo hay nombre y tarifa
export async function conservaEstudios(env, antesDe) {
  if (!conserva(env)) return;
  const { results } = await env.DB.prepare("SELECT c.id, c.canal, c.datos, r.energia, r.ambito, r.cerrado, s.id sol, (SELECT resultado FROM resultados WHERE ref = s.id) acabo, (SELECT 1 FROM clientes k WHERE k.id = json_extract(c.datos, '$.campos.solicitud') AND (k.canal IS c.canal OR c.canal IS NULL)) ya FROM comparativas c JOIN resultados r ON r.ref = c.id LEFT JOIN solicitudes s ON s.id = json_extract(c.datos, '$.campos.solicitud') AND (s.canal IS c.canal OR c.canal IS NULL) WHERE c.creada < ? AND r.resultado = 'contratado'").bind(antesDe).all();
  for (const e of results) {
    if (e.acabo === "contratado" || e.ya) continue; // ya sale por su solicitud: se guardará a su tiempo o ya está guardada
    const { nombre, campos: f } = JSON.parse(e.datos), n = v => Number(String(v || "").replace(",", ".")) || 0;
    await guardaContrato(env, { ...e, solicitud: f.solicitud || e.id, modo: "real", nombre, correo: "", telefono: "", tarifa: f.tarifa || f.compania ? { compania: f.compania || "", tarifa: f.tarifa || "", duracion: n(f.duracion), permanencia: n(f.permanencia) } : null, dia: e.cerrado || hoyES() });
  }
}
// Quien deja los avisos pero tiene contrato pierde el permiso y el consumo, y sigue como cliente
async function quitaAvisos(env, ids) {
  if (conserva(env)) {
    const l = JSON.stringify(ids);
    await env.DB.batch([env.DB.prepare("DELETE FROM avisos WHERE cliente IN (SELECT id FROM clientes WHERE contratada IS NOT NULL AND id IN (SELECT value FROM json_each(?)))").bind(l),
      env.DB.prepare(`UPDATE clientes SET estado = 'descartado', consumo = NULL, token = lower(hex(randomblob(16))), consentimiento = ${SIN_PERMISO} WHERE contratada IS NOT NULL AND id IN (SELECT value FROM json_each(?))`).bind(l)]);
    ids = (await env.DB.prepare("SELECT id FROM clientes WHERE contratada IS NULL AND id IN (SELECT value FROM json_each(?))").bind(l).all()).results.map(c => c.id);
  }
  if (ids.length) await borraClientes(env, ids);
}

// Las ofertas que ya existían cuando eligió: no son novedad para esa persona y no se le avisa de ellas
const vistas = (t, k) => vigentes(t, k, hoyES()).map(o => JSON.stringify(precio(o)));
const borraClientes = (env, ids) => env.DB.batch(["DELETE FROM avisos WHERE cliente IN (SELECT value FROM json_each(?))", "DELETE FROM pases WHERE ref IN (SELECT value FROM json_each(?))", "DELETE FROM clientes WHERE id IN (SELECT value FROM json_each(?))"].map(q => env.DB.prepare(q).bind(JSON.stringify(ids))));
const borraCliente = (env, id) => borraClientes(env, [id]);
export const bajasDeBrevo = env => recogeBajas(env, ids => quitaAvisos(env, ids)).catch(e => console.error("bajas de Brevo", e.message));
// El plazo cuenta desde el último contrato o, si no contrató, desde que pidió los avisos
export async function caducan(env, ahora = Date.now()) {
  const tope = sumaMeses(hoyES(ahora), -(Number(env.MESES_SEGUIMIENTO) || 2));
  const meses = conserva(env), topeC = meses ? sumaMeses(hoyES(ahora), -meses) : "";
  if (meses) {
    // Se acaba el plazo de los avisos, pero no el de su contrato
    const { results } = await env.DB.prepare("SELECT id FROM clientes WHERE contratada >= ?1 AND json_extract(consentimiento, '$.texto') IS NOT NULL AND max(contratada, date(json_extract(consentimiento, '$.cuando') / 1000, 'unixepoch')) < ?2 LIMIT 200").bind(topeC, tope).all();
    if (results.length) await quitaAvisos(env, results.map(c => c.id));
  }
  await env.DB.batch([
    ...meses ? [env.DB.prepare("DELETE FROM clientes WHERE json_extract(consentimiento, '$.texto') IS NULL AND contratada < ?").bind(topeC)] : [],
    env.DB.prepare("DELETE FROM clientes WHERE (? = '' OR json_extract(consentimiento, '$.texto') IS NOT NULL) AND max(coalesce(contratada, ''), date(json_extract(consentimiento, '$.cuando') / 1000, 'unixepoch')) < ?").bind(topeC, tope),
    env.DB.prepare("DELETE FROM avisos WHERE cliente NOT IN (SELECT id FROM clientes)"),
    env.DB.prepare("DELETE FROM pases WHERE ref NOT IN (SELECT id FROM clientes) AND ref NOT IN (SELECT id FROM solicitudes)"),
  ]);
}

// ---------- Cálculo de avisos ----------
// Con qué se compara: la tarifa contratada o solicitada y, si no hay, lo que paga en su factura
const pagaAhora = c => c.tarifa ? anual(c.energia, c.consumo, c.tarifa) : anualFactura(c.consumo);
// Si su tarifa es variable, la copia de su ficha tiene los precios de otro mes: valen los de ahora
const alDia = (c, t) => c.tarifa?.variable ? { ...c, tarifa: (t[c.energia] || []).find(o => o.variable && slug(o) === slug(c.tarifa) && o.peaje === c.tarifa.peaje) } : c;

export function mejora(c, t, hoy = hoyES()) {
  if (!c.consumo) return { motivo: "Falta su consumo" };
  if (c.estado === "descartado") return { motivo: "No quiere avisos" };
  if (!c.correo) return { motivo: "Falta su correo" };
  if (c.estado === "contratado" && c.permanencia && c.permanencia > new Date(Date.parse(hoy) + REGLAS.diasAntesDePermanencia * DIA).toISOString().slice(0, 10)) return { motivo: `Con permanencia hasta el ${diaES(c.permanencia)}` };
  const suya = alDia(c, t);
  if (c.tarifa && !suya.tarifa) return { motivo: "Su tarifa es variable y no tenemos el precio de este mes" };
  const antes = pagaAhora(suya);
  if (!antes) return { motivo: "Falta su tarifa o el total de su factura" };
  const ya = c.consentimiento.vistas || [];
  const [mejor] = vigentes(t, c.energia, hoy).filter(o => (c.energia === "luz" || o.peaje === c.consumo.peaje) && cabe(c.energia, c.consumo, o) && !ya.includes(JSON.stringify(precio(o)))).map(o => ({ oferta: o, despues: anual(c.energia, c.consumo, o) })).sort((a, b) => a.despues - b.despues);
  if (!mejor) return { motivo: "Sin ofertas nuevas desde que eligió" };
  const ahorro = antes - mejor.despues;
  if (ahorro < REGLAS.ahorroMinimo) return { motivo: "Ya tiene un buen precio", antes };
  return { ...mejor, antes };
}

// Se ejecuta cuando cambia tarifas.json, o al pulsar el botón del panel
export async function preparaAvisos(env, origen, fuerza = false) {
  const t = await tarifas(env, origen), huella = JSON.stringify([t.luz, t.gas]), previa = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'precios'").first(), hoy = hoyES();
  if (t.ejemplo || (!fuerza && previa?.valor === huella)) return null;
  const [cs, previos] = (await env.DB.batch([env.DB.prepare("SELECT * FROM clientes WHERE estado <> 'descartado'"), env.DB.prepare("SELECT cliente, oferta, estado FROM avisos WHERE estado <> 'preparado'")])).map(r => r.results);
  // Con precios nuevos, lo aprobado con los viejos ya no vale
  const caen = previa?.valor === huella ? ["preparado"] : ["preparado", "aprobado"], quedan = previos.filter(a => !caen.includes(a.estado));
  const vistos = new Set(quedan.map(a => a.cliente + JSON.stringify(precio(JSON.parse(a.oferta))))), saliendo = new Set(quedan.filter(a => ["aprobado", "enviando"].includes(a.estado)).map(a => a.cliente));
  // Un aviso al mes por persona, aunque tenga luz y gas: se queda el de más ahorro
  const persona = c => c.modo === "prueba" ? c.id : c.correo.toLowerCase(), clientes = cs.map(lee), hace = Date.now() - REGLAS.diasEntreAvisos * DIA;
  const ocupados = new Set(clientes.filter(c => c.avisado > hace || saliendo.has(c.id)).map(persona)), mejores = new Map();
  for (const c of clientes) {
    if (ocupados.has(persona(c))) continue;
    const m = mejora(c, t, hoy), otro = mejores.get(persona(c));
    if (m.oferta && !vistos.has(c.id + JSON.stringify(precio(m.oferta))) && !(otro && otro.antes - otro.despues >= m.antes - m.despues)) mejores.set(persona(c), { ...m, c });
  }
  const nuevos = [...mejores.values()].sort((a, b) => b.antes - b.despues - a.antes + a.despues);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM avisos WHERE estado IN (SELECT value FROM json_each(?))").bind(JSON.stringify(caen)),
    env.DB.prepare("INSERT INTO avisos (id, cliente, creado, estado, oferta, antes, despues) SELECT value ->> 0, value ->> 1, ?, 'preparado', value ->> 2, value ->> 3, value ->> 4 FROM json_each(?)").bind(Date.now(), JSON.stringify(nuevos.map(n => [crypto.randomUUID(), n.c.id, JSON.stringify(n.oferta), n.antes, n.despues]))),
    env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES ('precios', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(huella),
  ]);
  if (nuevos.length && !fuerza && env.AVISO_DESDE) await resume(env, nuevos).catch(e => console.error("resumen de avisos", e.message));
  return nuevos.length;
}
// Resumen para quien lleva la web, con un correo de muestra sin los datos del cliente
async function resume(env, l) {
  const n = l.length, media = l.reduce((s, x) => s + x.antes - x.despues, 0) / n, m = mensaje(env, { ...l[0].c, nombre: "", token: "ejemplo" }, l[0]);
  await env.CORREO.send({ from: env.AVISO_DESDE, to: env.AVISO_PARA, subject: `${n} ${n === 1 ? "cliente puede" : "clientes pueden"} ahorrar con los precios nuevos`,
    text: `Con los precios nuevos, ${n} ${n === 1 ? "cliente puede" : "clientes pueden"} ahorrar${n === 1 ? "" : " de media"} ${euros(media)} al año.\n\nTodavía no ha salido ningún correo. Revísalos y da el visto bueno aquí:\n${env.WEB}/panel/avisos\n\nEste es uno de los correos:\n\nAsunto: ${m.asunto}\n\n${m.texto}\n` });
}
const precio = o => [slug(o), o.potencia, o.fijo, o.consumo]; // la misma oferta al mismo precio no se avisa dos veces

// ---------- Envío, siempre después del visto bueno ----------
export async function enviaAprobados(env) {
  const { results: l } = await env.DB.prepare("UPDATE avisos SET estado = 'enviando', creado = ?1 WHERE id IN (SELECT id FROM avisos WHERE estado = 'aprobado' ORDER BY creado LIMIT ?2) RETURNING *").bind(Date.now(), POR_TANDA).all();
  if (!l.length) return 0;
  const cs = new Map((await env.DB.prepare("SELECT * FROM clientes WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(l.map(a => a.cliente))).all()).results.map(c => [c.id, lee(c)]));
  const fin = { enviado: [], fallo: [], aprobado: [], descartado: [] };
  let parar = false;
  for (const a of l) {
    const c = cs.get(a.cliente), oferta = JSON.parse(a.oferta);
    if (parar) { fin.aprobado.push(a); continue; }
    if (!c || c.estado === "descartado" || (oferta.hasta && oferta.hasta < hoyES())) { fin.descartado.push(a); continue; }
    try { await envia(env, c, { ...a, oferta }); fin.enviado.push(a); }
    catch (e) { console.error("aviso a cliente", a.id, e.code || e.message); parar = !!e.espera; fin[parar ? "aprobado" : "fallo"].push(a); }
  }
  const lista = x => JSON.stringify(x);
  await env.DB.batch([
    ...Object.entries(fin).filter(([, x]) => x.length).map(([estado, x]) => env.DB.prepare("UPDATE avisos SET estado = ? WHERE id IN (SELECT value FROM json_each(?))").bind(estado, lista(x.map(a => a.id)))),
    env.DB.prepare("UPDATE clientes SET avisado = ? WHERE id IN (SELECT value FROM json_each(?))").bind(Date.now(), lista(fin.enviado.map(a => a.cliente))),
  ]);
  return fin.enviado.length;
}

// ---------- Baja ----------
export async function baja(req, env, url) {
  const token = url.pathname.slice(6), sale = (t, x, s = 200) => new Response(`<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${t}</title><link rel="stylesheet" href="/letras/letras.css"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1fe082;color:#052a1b;font:18px/1.5 Figtree,sans-serif}main{max-width:460px;padding:24px}h1{font:700 38px/1.1 Gabarito,sans-serif;margin:0 0 12px}button{font:700 17px Figtree,sans-serif;min-height:50px;padding:10px 22px;border:0;border-radius:10px;background:#06402a;color:#fff;margin-top:20px}a{color:inherit}</style><main><h1>${t}</h1>${x}</main></html>`, { status: s, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", "content-security-policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } });
  const c = /^[a-f0-9]{32}$/.test(token) && await env.DB.prepare("SELECT id, contratada FROM clientes WHERE token = ? AND json_extract(consentimiento, '$.texto') IS NOT NULL").bind(token).first();
  if (!c) return sale("Ya no estás en la lista", "<p>No te enviaremos más avisos.</p><p><a href='/'>Ir a YoSíAhorro</a></p>");
  // Solo se da de baja al pulsar: algunos correos abren los enlaces solos para revisarlos
  const sigue = c.contratada && conserva(env);
  if (req.method !== "POST" && sigue) return sale("¿Dejamos de avisarte?", `<p>No recibirás más avisos de tarifas. Como contrataste con nosotros, guardaremos solo tu nombre, tu contacto y los datos básicos de tu contrato.</p><form method="post"><button>Sí, darme de baja</button></form>`);
  if (req.method !== "POST") return sale("¿Dejamos de avisarte?", `<p>Borraremos tus datos de la lista y no recibirás más avisos de tarifas.</p><form method="post"><button>Sí, darme de baja</button></form>`);
  await quitaAvisos(env, [c.id]);
  if (sigue) return sale("Listo, no te avisaremos más", "<p>Ya no estás en la lista de avisos.</p>");
  return sale("Listo, no te avisaremos más", "<p>Hemos borrado tus datos de la lista de avisos.</p>");
}

// ---------- Panel: clientes ----------
const vuelve = u => new Response(null, { status: 303, headers: { location: u } });
const n2 = v => v === "" || v == null ? NaN : Number(String(v).trim().replace(",", "."));
const CAMPOS = { luz: [["p1", "Potencia P1 (kW)"], ["p2", "Potencia P2 (kW)"], ["c1", "Consumo P1 (kWh)"], ["c2", "Consumo P2 (kWh)"], ["c3", "Consumo P3 (kWh)"], ["dias", "Días de factura"], ["total", "Total factura (€)"]], gas: [["fijo", "P1 coste fijo (€)"], ["kwh", "Consumo P1 (kWh)"], ["dias", "Días de factura"], ["total", "Total factura (€)"]] };
// Cómo estaba la ficha al abrirla. Si al guardar ya no está igual, la ha cambiado otra persona
const version = c => { let h = 5381; for (const x of JSON.stringify([c.estado, c.consumo, c.tarifa, c.contratada, c.permanencia])) h = (h * 33 ^ x.codePointAt(0)) >>> 0; return h.toString(36); };
const quienEs = c => c.nombre || c.correo || c.telefono;

// Clientes son solo los que tienen un contrato enviado a firma o ya contratado, vengan de donde vengan: apuntados a los avisos, solicitudes o estudios.
// Quien solo pidió información está en Solicitudes y, si marcó la casilla, en Avisos > Apuntados. Cada persona sale una vez:
// la ficha de avisos manda sobre su solicitud, y la solicitud sobre el estudio que se hizo desde ella
const LISTA = `WITH firmes AS (SELECT * FROM resultados WHERE resultado IN ('firma', 'contratado') AND ref IS NOT NULL),
  fichas AS (SELECT *, json_extract(consentimiento, '$.solicitud') sol FROM clientes),
  l AS (
    SELECT 'cliente' de, c.id, NULL rid, c.canal, CASE f.resultado WHEN 'firma' THEN 'firma' ELSE 'contratado' END estado, CASE f.resultado WHEN 'firma' THEN f.cerrado ELSE coalesce(c.contratada, f.cerrado) END dia, c.nombre, c.telefono, c.correo, c.energia, coalesce(f.ambito, json_extract(c.consentimiento, '$.ambito'), 'hogar') ambito, c.tarifa, '' oferta, c.modo, c.busca, c.contratada, c.permanencia FROM fichas c LEFT JOIN firmes f ON f.ref = c.sol WHERE c.contratada IS NOT NULL OR c.estado = 'contratado' OR f.ref IS NOT NULL
    UNION ALL SELECT 'solicitud', s.id, f.id, s.canal, f.resultado, f.cerrado, coalesce(json_extract(s.datos, '$.nombre'), json_extract(s.datos, '$.titular.nombre'), ''), json_extract(s.datos, '$.telefono'), coalesce(json_extract(s.datos, '$.correo'), ''), f.energia, f.ambito, NULL, f.oferta, s.modo, s.busca, NULL, NULL FROM firmes f JOIN solicitudes s ON s.id = f.ref WHERE f.clase <> 'estudio' AND s.id NOT IN (SELECT sol FROM fichas WHERE sol IS NOT NULL)
    UNION ALL SELECT 'estudio', c.id, f.id, c.canal, f.resultado, f.cerrado, json_extract(c.datos, '$.nombre'), '', '', f.energia, f.ambito, NULL, f.oferta, 'real', c.busca, NULL, NULL FROM firmes f JOIN comparativas c ON c.id = f.ref WHERE f.clase = 'estudio' AND c.creada >= ?
      AND NOT EXISTS (SELECT 1 FROM firmes g JOIN solicitudes s ON s.id = g.ref WHERE g.ref = json_extract(c.datos, '$.campos.solicitud') AND (s.canal IS c.canal OR c.canal IS NULL)))`;
const deGas = "CASE energia WHEN 'gas' THEN 'gas' ELSE 'luz' END";

async function listaClientes(env, url, y) {
  const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "canal"), f = { ver: uno(v("ver"), ["firma", "contratado"]), q: v("q").trim().slice(0, 100), energia: uno(v("energia"), ["luz", "gas"]), para: uno(v("para"), ["hogar", "negocio"]), de: de.de }, viven = Date.now() - DIAS_COMPARATIVA * DIA, hoy = hoyES();
  const mio = `FROM l WHERE ${suyo(y, "canal")}`, pasa = `${de.sql} AND ? IN ('', ${deGas}) AND ? IN ('', ambito) AND ${contiene("busca")}`, datos = [de.v, f.energia, f.para, palabras(f.q)];
  // Sin nombre: se borraron los datos del estudio o de la solicitud y nadie ha dicho si al final firmó
  const [{ results: cs }, sin] = await Promise.all([env.DB.prepare(`${LISTA} SELECT estado, count(*) todos, coalesce(sum(dia >= ?), 0) mes, coalesce(sum(${pasa}), 0) n ${mio} GROUP BY 1`).bind(viven, `${hoy.slice(0, 8)}01`, ...datos, y.v).all(), env.DB.prepare(`SELECT count(*) n FROM resultados WHERE resultado = 'firma' AND ref IS NULL AND ${suyo(y, "canal")}`).bind(y.v).first()]);
  const x = e => cs.find(r => r.estado === e) || { todos: 0, mes: 0, n: 0 }, F = x("firma"), S = x("contratado"), n = { "": F.n + S.n, firma: F.n, contratado: S.n }, h = hoja(n[f.ver], v("p")), hay = F.todos + S.todos;
  const { results } = await env.DB.prepare(`${LISTA} SELECT * ${mio} AND ${pasa} AND ? IN ('', estado) ORDER BY estado = 'contratado', CASE estado WHEN 'firma' THEN dia END, dia DESC, nombre, id LIMIT ? OFFSET ?`).bind(viven, y.v, ...datos, f.ver, h.por, h.salta).all();
  const gente = opcionesDe(y), aqui = `clientes?${filtros({ ...f, p: h.p > 1 ? h.p : "" })}`, u = { cliente: "/panel/clientes/", solicitud: "/panel/", estudio: "/panel/estudio#abre=" };
  const filas = results.map(c => {
    const o = JSON.parse(c.tarifa || "null"), q = deQuien(y, c.canal), falta = c.de === "cliente" && c.estado === "contratado" && !c.contratada, dias = c.dia ? Math.round((Date.parse(hoy) - Date.parse(c.dia)) / DIA) : 0;
    return filaDe({ c: c.estado === "contratado" ? "ve" : "", u: u[c.de] + c.id, nombre: esc(quienEs(c)) || "Sin nombre", sub: [esc(c.telefono), q && `Lo lleva ${esc(q)}`].filter(Boolean).join(". "),
      medio: `${o ? esc(nombreDe(o)) : esc(c.oferta) || "Sin tarifa apuntada"}${c.permanencia >= hoy ? `<small>Permanencia hasta el ${diaES(c.permanencia)}</small>` : ""}${falta ? `<small><span class="ur">Falta apuntar su contrato</span></small>` : ""}`,
      lado: `${etResultado(c.estado)} ${et(c.energia === "gas" ? "Gas" : "Luz", c.energia === "gas" ? "gas" : "")} ${c.ambito === "negocio" ? et("Negocio") : ""} ${c.modo === "prueba" ? et("Prueba", "gr") : ""}<small>${!c.dia ? "" : c.estado === "contratado" ? `Desde el ${diaES(c.dia)}` : dias > 5 ? `<span class="ur">Lleva ${dias} días en firma</span>` : `Enviado el ${diaES(c.dia)}`}</small>`,
      bs: `${llama(c.telefono)}${c.estado !== "firma" ? "" : c.rid ? botones({ id: c.rid, resultado: "firma" }, aqui, true) : `<a class="bt" href="/panel/clientes/${c.id}#contrato">Apuntar contrato</a>`}` });
  }).join("");
  return pagina("Clientes", `<div class="cab"><h1>Clientes</h1><a class="bt" href="/panel/avisos/personas">Apuntados a los avisos</a></div>${hay ? cifras([[F.todos, "enviados a firma", "/panel/clientes?ver=firma"], [S.todos, S.todos === 1 ? "contratado" : "contratados", "/panel/clientes?ver=contratado"], [S.mes, "contratados este mes"]]) + cabecera("/panel/clientes", f, "Nombre, teléfono, compañía…", ["ver", [["", "Todos", n[""]], ["firma", "Enviados a firma", n.firma], ["contratado", "Contratados", n.contratado]]], [["energia", "Energía", [["", "Luz y gas"], ["luz", "Luz"], ["gas", "Gas"]]], ["para", "Para", [["", "Todos"], ["hogar", "Hogar"], ["negocio", "Negocio"]]], ...gente.length ? [["de", "De quién", gente]] : []]) : ""}${sin.n ? `<p class="av">${sin.n === 1 ? "Hay 1 enviado a firma" : `Hay ${sin.n} enviados a firma`} sin nombre, porque sus datos ya se borraron. <a href="/panel/analisis/marcar?ver=firma">Di en qué ${sin.n === 1 ? "acabó" : "acabaron"}</a></p>` : ""}
${filas ? `<ul class="fs">${filas}</ul>${pie("/panel/clientes", f, h, n[f.ver])}` : hay ? vacio("Ninguno coincide", "Prueba con otra palabra o quita algún filtro.") : vacio("Todavía no hay clientes", "Aparecen aquí al marcar una solicitud o un estudio como «Enviado a firma» o «Contratado».")}
<p class="s" style="margin-top:28px;max-width:80ch">Aquí solo están los enviados a firma y los contratados. ${conserva(env) ? `De los contratados se guarda lo básico ${conserva(env)} meses desde el contrato, sin documentos. Los enviados a firma dejan` : "Los que vienen de un estudio dejan"} de salir a los ${DIAS_COMPARATIVA} días${conserva(env) ? " si vienen de un estudio" : ""} y ${conserva(env) ? "a los" : "los de una solicitud a los"} ${Number(env.DIAS)}${conserva(env) ? " si vienen de una solicitud" : ""}, cuando se borran sus datos. ${conserva(env) ? "" : "Los apuntados a los avisos siguen más tiempo."}</p>`);
}

// Todos los que marcaron la casilla de avisos, sean clientes o solo preguntaran: a estos se les busca ahorro
const APUNTADO = { interesado: "Solo preguntaron", contratado: "Clientes", descartado: "Sin avisos" };
async function apuntados(env, url, y) {
  const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "canal"), f = { ver: uno(v("ver"), Object.keys(APUNTADO)), q: v("q").trim().slice(0, 100), energia: uno(v("energia"), ["luz", "gas"]), de: de.de };
  const donde = `FROM clientes WHERE json_extract(consentimiento, '$.texto') IS NOT NULL AND ${suyo(y, "canal")} AND ${de.sql} AND ? IN ('', energia) AND ${contiene("busca")}`, datos = [y.v, de.v, f.energia, palabras(f.q)];
  const n = { interesado: 0, contratado: 0, descartado: 0, ...Object.fromEntries((await env.DB.prepare(`SELECT estado, count(*) n ${donde} GROUP BY 1`).bind(...datos).all()).results.map(r => [r.estado, r.n])) }; n[""] = n.interesado + n.contratado + n.descartado;
  const h = hoja(n[f.ver], v("p")), t = await tarifas(env, url.origin), cs = (await env.DB.prepare(`SELECT * ${donde} AND ? IN ('', estado) ORDER BY estado = 'descartado', creado DESC, id LIMIT ? OFFSET ?`).bind(...datos, f.ver, h.por, h.salta).all()).results.map(lee), filtra = f.ver || f.q || f.energia || f.de, gente = opcionesDe(y);
  const filas = cs.map(c => { const m = mejora(c, t), q = deQuien(y, c.canal); return filaDe({ c: c.estado === "descartado" ? "gr" : "", u: `/panel/clientes/${c.id}`, nombre: esc(quienEs(c)), sub: [esc(c.correo) || "Sin correo", q && `Lo lleva ${esc(q)}`].filter(Boolean).join(". "), medio: c.tarifa ? esc(nombreDe(c.tarifa)) : "Sin tarifa apuntada",
    lado: `${et({ interesado: "Solo preguntó", contratado: "Cliente", descartado: "Sin avisos" }[c.estado], { contratado: "ve", descartado: "gr" }[c.estado])} ${et(c.energia === "gas" ? "Gas" : "Luz", c.energia)} ${c.modo === "prueba" ? et("Prueba", "gr") : ""}`, bs: m.oferta ? `<span><b class="ah" style="font-size:22px">${euros(m.antes - m.despues)}</b> menos al año</span>` : `<span class="s">${esc(m.motivo)}</span>` }); }).join("");
  return pagina("Apuntados a los avisos", `<h1>Avisos</h1>${partes("personas")}${seguimiento(env) ? "" : `<p class="av">El seguimiento está en pruebas. La web todavía no enseña la casilla de avisos, así que aquí no entra nadie.</p>`}<p class="s" style="max-width:75ch;margin:0 0 20px">Marcaron en la web la casilla de avisos. Les buscamos ahorro cada vez que cambian los precios, aunque solo preguntaran.</p>${n[""] || filtra ? cabecera("/panel/avisos/personas", f, "Nombre, teléfono, correo, compañía…", ["ver", [["", "Todos", n[""]], ...Object.entries(APUNTADO).map(([k, x]) => [k, x, n[k]])]], [["energia", "Energía", [["", "Luz y gas"], ["luz", "Luz"], ["gas", "Gas"]]], ...gente.length ? [["de", "De quién", gente]] : []]) : ""}
${filas ? `<ul class="fs">${filas}</ul>${pie("/panel/avisos/personas", f, h, n[f.ver])}` : filtra ? vacio("Ninguno coincide", "Prueba con otra palabra o quita algún filtro.") : vacio("Todavía no hay nadie", y.jefe ? "Entrarán los hogares que marquen la casilla de avisos." : "Aquí salen los hogares que te pasen y que hayan pedido avisos de tarifas.")}${y.jefe && env.MODO === "prueba" ? `<form method="post" action="/panel/clientes/ejemplos"><button class="g">Crear 4 personas inventadas</button></form>` : ""}`);
}
const partes = ya => `<div class="pes"><a href="/panel/avisos"${ya === "avisos" ? ' aria-current="page"' : ""}>Por revisar</a><a href="/panel/avisos/personas"${ya === "personas" ? ' aria-current="page"' : ""}>Apuntados</a></div>`;

export async function panelClientes(req, env, url, p, y) {
  if (!p.length) return listaClientes(env, url, y);
  if (p[0] === "ejemplos" && y.jefe && req.method === "POST" && env.MODO === "prueba") { await ejemplos(env, url.origin); return vuelve("/panel/avisos/personas"); }
  const c = lee(await env.DB.prepare(`SELECT * FROM clientes WHERE id = ? AND ${suyo(y, "canal")}`).bind(p[0], y.v).first());
  if (!c) return pagina("No existe", "<h1>Este cliente ya no está en la lista</h1><p><a href='/panel/avisos/personas'>Volver</a></p>", 404);
  if (p[1] === "borrar" && !y.jefe) return pagina("No permitido", "<h1>No permitido</h1>", 403);
  const t = await tarifas(env, url.origin);
  if (req.method === "POST") {
    const f = await req.formData();
    // Guardado solo por su contrato: no hay permiso para avisarle ni consumo que tocar. Se quita entero
    if (!conPermiso(c) && p[1] !== "borrar") return pagina("No permitido", "<h1>No permitido</h1>", 403);
    if (p[1] === "borrar" && !conPermiso(c)) { await borraCliente(env, c.id); return vuelve("/panel/clientes"); }
    if (p[1] === "borrar") { await borraCliente(env, c.id); return vuelve("/panel/avisos/personas"); }
    if (f.has("version") && f.get("version") !== version(c)) return pagina("Ha cambiado", `<h1>Otra persona acaba de cambiar esta ficha</h1><p>No hemos guardado lo tuyo para no borrar lo suyo. Mira cómo está ahora y, si hace falta, repítelo.</p><p><a href="/panel/clientes/${c.id}">Ver la ficha</a></p>`, 409);
    if (p[1] === "contratado") {
      const o = f.get("tarifa") === "igual" ? c.tarifa : (t[c.energia] || []).find(x => slug(x) === f.get("tarifa")), dia = String(f.get("dia"));
      if (!o || !/^\d{4}-\d\d-\d\d$/.test(dia) || Number.isNaN(Date.parse(dia)) || dia > sumaMeses(hoyES(), 3)) return pagina("Faltan datos", `<h1>Revisa la tarifa y el día del contrato</h1><p><a href="/panel/clientes/${c.id}">Volver</a></p>`, 400);
      await env.DB.prepare("UPDATE clientes SET estado = CASE estado WHEN 'descartado' THEN estado ELSE 'contratado' END, tarifa = ?, contratada = ?, permanencia = ?, consentimiento = ? WHERE id = ?").bind(JSON.stringify(o), dia, o.permanencia ? sumaMeses(dia, Number(o.permanencia)) : null, JSON.stringify({ ...c.consentimiento, vistas: vistas(t, c.energia) }), c.id).run();
      await marcaSolicitud(env, c.consentimiento.solicitud, "contratado");
    }
    if (p[1] === "firma") await marcaSolicitud(env, c.consentimiento.solicitud, "firma");
    // Se marcó por error, o al final no firmó: deja de salir en Clientes y sigue en los avisos
    if (p[1] === "sin-contrato") {
      await env.DB.prepare("UPDATE clientes SET estado = CASE estado WHEN 'contratado' THEN 'interesado' ELSE estado END, contratada = NULL, permanencia = NULL WHERE id = ?").bind(c.id).run();
      await marcaSolicitud(env, c.consentimiento.solicitud, "pendiente");
    }
    if (p[1] === "estado") await env.DB.prepare("UPDATE clientes SET estado = ? WHERE id = ?").bind(f.get("a") === "avisar" ? (c.contratada ? "contratado" : "interesado") : "descartado", c.id).run();
    if (p[1] === "consumo") {
      const x = consumoValido(c.energia, { ...Object.fromEntries(CAMPOS[c.energia].map(([k]) => [k, f.get(k) === "" ? 0 : n2(f.get(k))])), uno: f.get("uno") === "si", peaje: f.get("peaje") });
      if (!x) return pagina("Revisa los datos", `<h1>Revisa el consumo</h1><p>Falta algún dato o está fuera de lo normal.</p><p><a href="/panel/clientes/${c.id}">Volver</a></p>`, 400);
      await env.DB.prepare("UPDATE clientes SET consumo = ? WHERE id = ?").bind(JSON.stringify(x), c.id).run();
    }
    if (p[1]) await env.DB.prepare("DELETE FROM avisos WHERE cliente = ? AND estado IN ('preparado', 'aprobado')").bind(c.id).run(); // se calculó con los datos de antes
    return vuelve(`/panel/clientes/${c.id}`);
  }
  if (p[1] === "borrar") return pagina("Borrar", `<h1>¿Borrar a este cliente?</h1><p>Se borran sus datos de seguimiento y sus avisos. No se puede deshacer.</p><form method="post"><button class="b">Sí, borrar</button></form>`);
  const m = mejora(c, t), dato = (a, b) => b ? `<dt>${a}</dt><dd>${b}</dd>` : "", { results: av } = await env.DB.prepare("SELECT * FROM avisos WHERE cliente = ? AND estado = 'enviado' ORDER BY creado DESC").bind(c.id).all();
  if (!conPermiso(c)) return pagina(quienEs(c), `<a class="vo" href="/panel/clientes">‹ Clientes</a><h1>${esc(quienEs(c)) || "Sin nombre"}</h1><div class="tl">${etResultado("contratado")} ${et(c.energia === "gas" ? "Gas" : "Luz", c.energia)} ${c.consentimiento.ambito === "negocio" ? et("Negocio") : ""} ${c.modo === "prueba" ? et("Prueba", "gr") : ""}</div>
<div class="dc"><div><section class="cj"><h2>Su contrato</h2><dl>${dato("Tarifa", c.tarifa && esc(nombreDe(c.tarifa)))}${dato("Contrató", diaES(c.contratada))}${dato("Permanencia hasta", diaES(c.permanencia))}${dato("Correo", c.correo && `<a href="mailto:${esc(c.correo)}">${esc(c.correo)}</a>`)}${dato("Teléfono", c.telefono && `<a href="tel:${esc(c.telefono)}">${esc(c.telefono)}</a>`)}</dl><p class="s">Sus documentos y el resto de sus datos ya se borraron. No pidió avisos de ahorro, así que no se le escriben.</p></section></div>
<div>${await cajaPase(env, y, "cliente", c).then(x => x && `<section class="cj">${x}</section>`)}${y.jefe ? `<section class="cj"><h2>¿Ya no es cliente?</h2><form action="/panel/clientes/${c.id}/borrar"><button class="b">Borrar sus datos</button></form></section>` : ""}</div></div>`);
  const sol = c.consentimiento.solicitud && await env.DB.prepare(`SELECT s.id, r.resultado FROM solicitudes s JOIN resultados r ON r.ref = s.id WHERE s.id = ? AND ${suyo(y, "s.canal")}`).bind(c.consentimiento.solicitud, y.v).first(), firmado = !!c.contratada || c.estado === "contratado" || sol?.resultado === "contratado", firma = sol?.resultado === "firma", cliente = firmado || firma, ver = `<input type="hidden" name="version" value="${version(c)}">`;
  return pagina(quienEs(c), `<a class="vo" href="${cliente ? "/panel/clientes" : "/panel/avisos/personas"}">‹ ${cliente ? "Clientes" : "Apuntados a los avisos"}</a><h1>${esc(quienEs(c))}</h1><div class="tl">${cliente ? etResultado(firma ? "firma" : "contratado") : et("Solo preguntó")} ${et(c.energia === "gas" ? "Gas" : "Luz", c.energia)} ${c.estado === "descartado" ? et("Sin avisos", "gr") : ""} ${c.modo === "prueba" ? et("Prueba", "gr") : ""}</div>
<div class="dc"><div><section class="cj ve">${m.oferta ? `<div class="ah">${euros(m.antes - m.despues)} menos al año</div><p style="margin:10px 0 0">Con ${esc(nombreDe(m.oferta))}: ${euros(m.despues)} al año en vez de ${euros(m.antes)}.</p>` : `<b>${esc(m.motivo)}</b>`}</section>
<section class="cj"><h2>Sus datos</h2><dl>${dato(c.contratada ? "Contrató" : "Le interesó", c.tarifa && esc(nombreDe(c.tarifa)))}${dato("Desde", diaES(c.contratada))}${dato("Permanencia hasta", diaES(c.permanencia))}${dato("Correo", c.correo && `<a href="mailto:${esc(c.correo)}">${esc(c.correo)}</a>`)}${dato("Teléfono", c.telefono && `<a href="tel:${esc(c.telefono)}">${esc(c.telefono)}</a>`)}${dato("Pidió avisos", `${fecha(c.consentimiento.cuando)}<br><span class="s">«${esc(c.consentimiento.texto)}»</span>`)}${dato("Avisos enviados", av.map(a => `${fecha(a.creado)}: ${esc(nombreDe(JSON.parse(a.oferta)))}`).join("<br>"))}${dato("Solicitud", sol && `<a href="/panel/${sol.id}">Ver su solicitud</a>`)}</dl></section>
<section class="cj"><h2>Su consumo</h2><form class="campos an" method="post" action="/panel/clientes/${c.id}/consumo">${ver}${CAMPOS[c.energia].map(([k, tx]) => `<label>${tx}<input name="${k}" inputmode="decimal" value="${c.consumo ? String(c.consumo[k]).replace(".", ",") : ""}"></label>`).join("")}${c.energia === "luz" ? `<label>Reparto<select name="uno"><option value="no">Por periodos</option><option value="si"${c.consumo?.uno ? " selected" : ""}>Todo en P1</option></select></label>` : `<label>Peaje<select name="peaje">${[1, 2, 3].map(i => `<option${c.consumo?.peaje === "RL." + i ? " selected" : ""}>RL.${i}</option>`).join("")}</select></label>`}<button>Guardar consumo</button></form></section></div>
<div><section class="cj" id="contrato"><h2>${firmado ? "Su contrato" : "¿Ha contratado?"}</h2>${sol?.resultado === "pendiente" && !firmado ? `<form method="post" action="/panel/clientes/${c.id}/firma" style="margin:0 0 20px"><button class="g">Enviado a firma</button></form>` : ""}<form class="campos" method="post" action="/panel/clientes/${c.id}/contratado">${ver}<label>Tarifa<select name="tarifa" required><option value="">Elige</option>${c.tarifa ? `<option value="igual"${firmado && c.contratada ? " selected" : ""}>${esc(nombreDe(c.tarifa))}, con los precios que vio</option>` : ""}${vigentes(t, c.energia, hoyES()).map(o => `<option value="${slug(o)}">${esc(nombreDe(o))}, con los precios de hoy</option>`).join("")}</select></label><label>Día del contrato<input type="date" name="dia" value="${c.contratada || hoyES()}" required></label><button>${firmado && c.contratada ? "Cambiar contrato" : "Guardar contrato"}</button></form>${cliente ? `<form method="post" action="/panel/clientes/${c.id}/sin-contrato">${ver}<button class="g">Al final no ha contratado</button></form>` : ""}</section>
${await cajaPase(env, y, "cliente", c).then(x => x && `<section class="cj">${x}</section>`)}
<section class="cj"><h2>Avisos</h2><form method="post" action="/panel/clientes/${c.id}/estado"><button class="g" name="a" value="${c.estado === "descartado" ? "avisar" : "parar"}">${c.estado === "descartado" ? "Volver a avisarle" : "No avisarle más"}</button></form>${y.jefe ? `<form action="/panel/clientes/${c.id}/borrar"><button class="b">Borrar</button></form>` : ""}</section></div></div>`);
}

// ---------- Panel: avisos ----------
const APAGADO = "El envío a clientes de verdad está apagado. Solo salen los de prueba, y llegan al correo de la web, no al cliente.";
export async function panelAvisos(req, env, url, p, y) {
  const real = puedeEnviar(env) ? 1 : 0, atras = "<p><a href='/panel/avisos'>Volver</a></p>";
  // Calcular rehace los avisos de todos, y las muestras van al correo de quien lleva la web
  if (!y.jefe && (p[0] === "calcular" || p[1] === "probar")) return pagina("No permitido", "<h1>No permitido</h1>", 403);
  const mios = `cliente IN (SELECT id FROM clientes WHERE ${suyo(y, "canal")})`;
  if (p[0] === "calcular" && req.method === "POST") { await preparaAvisos(env, url.origin, true); return vuelve("/panel/avisos"); }
  if (p[0] === "enviar" && req.method === "POST") {
    // Solo se aprueba lo que había cuando se abrió la página, no lo que se haya calculado después
    const hasta = Number((await req.formData()).get("hasta")) || 0;
    const { meta } = await env.DB.prepare(`UPDATE avisos SET estado = 'aprobado' WHERE estado = 'preparado' AND creado <= ? AND cliente IN (SELECT id FROM clientes WHERE estado <> 'descartado' AND (modo = 'prueba' OR ? = 1)) AND ${mios}`).bind(hasta, real, y.v).run();
    if (!meta.changes) return pagina("Avisos", `<h1>No hay nada que enviar</h1><p>Los avisos han cambiado desde que abriste la página.</p>${atras}`);
    await enviaAprobados(env);
    return vuelve("/panel/avisos");
  }
  if (p[0] === "enviar") {
    const r = await env.DB.prepare(`SELECT count(*) n, coalesce(max(a.creado), 0) hasta, avg(a.antes - a.despues) media, sum(c.modo = 'prueba') pruebas FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE a.estado = 'preparado' AND (c.modo = 'prueba' OR ? = 1) AND ${suyo(y, "c.canal")}`).bind(real, y.v).first();
    if (!r.n) return pagina("Avisos", `<h1>No hay nada que enviar</h1>${real ? "" : `<p>${APAGADO}</p>`}${atras}`);
    return pagina("Dar el visto bueno", `<h1>¿Enviamos ${r.n} ${r.n === 1 ? "correo" : "correos"}?</h1><p>El ahorro medio es de ${euros(r.media)} al año.${r.pruebas ? ` ${r.pruebas === r.n ? "Son de prueba" : `${r.pruebas} son de prueba`} y llegan ${y.jefe ? `a ti, a ${esc(env.AVISO_PARA)}` : "al correo de la web, no al cliente"}.` : ""}</p><p>Una vez enviados, no se pueden recuperar.</p><form method="post"><input type="hidden" name="hasta" value="${r.hasta}"><button>Sí, enviar</button></form><form action="/panel/avisos"><button class="b">Volver</button></form>`);
  }
  if (p[0] === "personas" && p.length === 1) return apuntados(env, url, y);
  if (p.length === 2 && req.method === "POST") {
    const lista = async () => vuelve(vuelta("/panel/avisos", (await req.formData().catch(() => null))?.get("vuelve")));
    if (p[1] === "reintentar") { await env.DB.prepare(`UPDATE avisos SET estado = 'aprobado' WHERE id = ? AND estado IN ('fallo', 'enviando') AND ${mios}`).bind(p[0], y.v).run(); await enviaAprobados(env); return lista(); }
    if (p[1] === "descartar") { await env.DB.prepare(`UPDATE avisos SET estado = 'descartado' WHERE id = ? AND estado <> 'enviado' AND ${mios}`).bind(p[0], y.v).run(); return lista(); }
    const a = p[1] === "probar" && await env.DB.prepare("SELECT * FROM avisos WHERE id = ?").bind(p[0]).first(), c = a && lee(await env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(a.cliente).first());
    if (!c) return pagina("No existe", `<h1>Este aviso ya no está pendiente</h1>${atras}`, 404);
    try { await envia(env, c, { ...a, oferta: JSON.parse(a.oferta) }, true); } catch (e) { console.error("muestra de aviso", e.code || e.message); return pagina("No enviado", `<h1>No se ha podido enviar</h1><p>Inténtalo dentro de unos minutos.</p>${atras}`, 502); }
    return pagina("Enviado", `<h1>Te lo hemos mandado a ti</h1><p>Míralo en ${esc(env.AVISO_PARA)}. El cliente no ha recibido nada y el aviso sigue pendiente.</p>${atras}`);
  }
  const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "c.canal"), f = { q: v("q").trim().slice(0, 100), energia: uno(v("energia"), ["luz", "gas"]), quien: uno(v("quien"), ["clientes", "resto"]), de: de.de }, base = `FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE ${suyo(y, "c.canal")}`;
  const donde = `${base} AND a.estado = 'preparado' AND ${de.sql} AND ? IN ('', c.energia) AND ? IN ('', CASE c.estado WHEN 'contratado' THEN 'clientes' ELSE 'resto' END) AND ${contiene("c.busca")}`, datos = [y.v, de.v, f.energia, f.quien, palabras(f.q)], campos = "a.id aid, a.estado aestado, a.oferta aoferta, a.antes, a.despues, c.*, (SELECT resultado FROM resultados r WHERE r.ref = json_extract(c.consentimiento, '$.solicitud')) acabo";
  const [t, { n }, { results: mal }] = await Promise.all([
    env.DB.prepare(`SELECT coalesce(sum(a.estado = 'preparado'), 0) listos, coalesce(sum(a.estado = 'preparado' AND (c.modo = 'prueba' OR ? = 1)), 0) salen, avg(CASE a.estado WHEN 'preparado' THEN a.antes - a.despues END) media, coalesce(sum(a.estado = 'aprobado'), 0) espera, coalesce(sum(a.estado = 'enviado' AND a.creado > ?), 0) enviados ${base}`).bind(real, Date.now() - 30 * DIA, y.v).first(),
    env.DB.prepare(`SELECT count(*) n ${donde}`).bind(...datos).first(),
    env.DB.prepare(`SELECT ${campos} ${base} AND (a.estado = 'fallo' OR (a.estado = 'enviando' AND a.creado < ?)) ORDER BY a.creado DESC LIMIT 50`).bind(y.v, Date.now() - 6e5).all()]);
  const h = hoja(n, v("p"), 18), { results } = await env.DB.prepare(`SELECT ${campos} ${donde} ORDER BY a.antes - a.despues DESC, a.id LIMIT ? OFFSET ?`).bind(...datos, h.por, h.salta).all(), aqui = esc(filtros({ ...f, p: h.p > 1 ? h.p : "" })), gente = opcionesDe(y), filtra = Object.values(f).some(Boolean);
  const tarjeta = r => {
    const c = lee(r), a = { oferta: JSON.parse(r.aoferta), antes: r.antes, despues: r.despues }, m = mensaje(env, c, a), q = deQuien(y, c.canal), boton = (que, tx, cl = "g") => `<form method="post" action="/panel/avisos/${r.aid}/${que}"><input type="hidden" name="vuelve" value="${aqui}"><button class="${cl}">${tx}</button></form>`;
    return `<li class="ta"><div class="tl">${et(c.energia === "gas" ? "Gas" : "Luz", c.energia)}${c.estado === "contratado" ? et("Cliente", "ve") : r.acabo === "firma" ? etResultado("firma") : et("Solo preguntó")}${c.modo === "prueba" ? et("Prueba", "gr") : ""}</div><h3><a href="/panel/clientes/${c.id}">${esc(quienEs(c))}</a></h3>${q ? `<p class="s">Lo lleva ${esc(q)}</p>` : ""}<div class="ah">${euros(a.antes - a.despues)} <small>menos al año</small></div>
<p class="s">De ${c.tarifa ? esc(nombreDe(c.tarifa)) : "lo que paga ahora"} a <b>${esc(nombreDe(a.oferta))}</b></p><details><summary>Ver el correo</summary><pre>${esc(m.asunto)}\n\n${esc(m.texto)}</pre></details>
<div class="bs">${r.aestado === "preparado" ? y.jefe ? boton("probar", "Mandarme una muestra") : "" : boton("reintentar", "Volver a intentarlo")}${boton("descartar", "No enviarlo", "b")}</div></li>`;
  };
  return pagina("Avisos", `<style>.tas{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:18px}.ta{display:flex;flex-direction:column;gap:10px;padding:18px;border:1.5px solid #cfe0d7;border-radius:20px;overflow-wrap:anywhere}.ta:hover{border-color:#1fe082;box-shadow:0 10px 26px #052a1b1c}.ta .tl,.ta p,.ta h3{margin:0}.ta h3{font-size:20px;line-height:1.2}.ta h3 a{color:inherit;text-decoration:none}.ta h3 a:hover{text-decoration:underline}.ta .ah small{font:500 15px Figtree,sans-serif;color:#4a6458}.ta summary{font-weight:600;cursor:pointer;padding:6px 0}.ta .bs{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto}.ta form{margin:0}.ta button{min-height:44px;padding:6px 13px;font-size:15px}.ta b{color:#052a1b}</style>
<div class="cab"><h1>Avisos</h1>${t.salen ? `<a class="bt p" href="/panel/avisos/enviar">Revisar y enviar ${t.salen === 1 ? "1 correo" : `${t.salen} correos`}</a>` : ""}</div>${partes("avisos")}${t.listos && !real ? `<p class="av">${APAGADO}</p>` : ""}
${t.listos || t.espera || t.enviados ? cifras([[t.listos, "por revisar"], ...t.media ? [[euros(t.media), "de ahorro medio al año"]] : [], ...t.espera ? [[t.espera, "aprobados, van saliendo solos"]] : [], [t.enviados, "enviados en 30 días"]]) : ""}
${mal.length ? `<h2>No han salido bien</h2><p>Comprueba si le ha llegado antes de repetirlo.</p><ul class="tas">${mal.map(tarjeta).join("")}</ul><h2>Por revisar</h2>` : ""}${t.listos ? cabecera("/panel/avisos", f, "Nombre, teléfono, compañía…", null, [["energia", "Energía", [["", "Luz y gas"], ["luz", "Luz"], ["gas", "Gas"]]], ["quien", "Quién", [["", "Todos"], ["clientes", "Clientes"], ["resto", "Solo preguntaron"]]], ...gente.length ? [["de", "De quién", gente]] : []]) : ""}${results.length ? `<ul class="tas">${results.map(tarjeta).join("")}</ul>${pie("/panel/avisos", f, h, n)}` : filtra && t.listos ? vacio("Ninguno coincide", "Prueba con otra palabra o quita algún filtro.") : vacio("No hay ninguno pendiente", "Los correos se preparan solos cuando cambian los precios.")}
${y.jefe ? `<form method="post" action="/panel/avisos/calcular"><button class="g">Volver a calcular con los precios de hoy</button></form>` : ""}
<p class="s" style="margin-top:22px;max-width:80ch">Nada sale sin tu visto bueno. Solo entra quien ahorra al menos ${REGLAS.ahorroMinimo} € al año, no ha recibido un aviso en ${REGLAS.diasEntreAvisos} días y no tiene permanencia, o le queda menos de un mes.</p>`);
}

// Clientes inventados para probar. Sin teléfono, y con el correo de la persona que lleva la web.
async function ejemplos(env, origen) {
  const t = await tarifas(env, origen), hoy = hoyES(), cara = { compania: "Compañía de ejemplo", tarifa: "Antigua", duracion: 12, permanencia: 0, factura: "Electrónica", potencia: [.13, .13], consumo: [.19] }, base = { p1: 4.6, p2: 4.6, c1: 80, c2: 65, c3: 115, dias: 30, total: 94.6, uno: false };
  const l = [
    ["Ana Ejemplo", "interesado", base, null, null, null],
    ["Luis Ejemplo", "contratado", { ...base, c1: 120, c2: 90, c3: 160, total: 0 }, cara, sumaMeses(hoy, -13), null],
    ["Marta Ejemplo", "contratado", base, { ...cara, permanencia: 12 }, sumaMeses(hoy, -2), sumaMeses(hoy, 10)],
    ["Pedro Ejemplo", "contratado", base, [...vigentes(t, "luz", hoy)].sort((a, b) => anual("luz", base, a) - anual("luz", base, b))[0], sumaMeses(hoy, -1), null],
  ];
  await env.DB.batch([env.DB.prepare("DELETE FROM avisos WHERE cliente LIKE 'ejemplo-%'"), env.DB.prepare("DELETE FROM clientes WHERE id LIKE 'ejemplo-%'"), ...l.map(([nombre, estado, consumo, tarifa, dia, perm], i) =>
    env.DB.prepare("INSERT INTO clientes (id, modo, creado, estado, nombre, correo, telefono, energia, consumo, tarifa, contratada, permanencia, consentimiento, token) VALUES (?, 'prueba', ?, ?, ?, ?, '', 'luz', ?, ?, ?, ?, ?, ?)").bind(`ejemplo-${i + 1}`, Date.now(), estado, nombre, env.AVISO_PARA, JSON.stringify(consumo), tarifa ? JSON.stringify(tarifa) : null, dia, perm, JSON.stringify({ cuando: Date.now(), texto: TEXTO, version: VERSION, solicitud: "inventada" }), crypto.randomUUID().replaceAll("-", "")))]);
}
