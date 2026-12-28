// Seguimiento de clientes de hogar: quién ha pedido avisos, qué tarifa tiene y a quién le sale mejor una oferta nueva.
// El servidor prepara los correos cuando cambian los precios. Salen cuando la persona da su visto bueno en el panel.
import { cabe, anual, anualFactura, consumoValido, slug } from "./calculo.js";
import { diaES, envia, euros, hoyES, mensaje, nombreDe, puedeEnviar, recogeBajas, sumaMeses } from "./correo.js";
import { marcaSolicitud } from "./analisis.js";
import { cajaPase, deQuien, filtroDe, opcionesDe, suyo } from "./equipo.js";
import { cabecera, contiene, hoja, palabras, pie, uno } from "./lista.js";
import { esc, fecha, pagina } from "./pagina.js";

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
  if (ya) await env.DB.prepare("UPDATE clientes SET nombre = CASE ?1 WHEN '' THEN nombre ELSE ?1 END, correo = CASE ?2 WHEN '' THEN correo ELSE ?2 END, consumo = coalesce(?3, consumo), tarifa = CASE estado WHEN 'contratado' THEN tarifa ELSE coalesce(?4, tarifa) END, estado = CASE estado WHEN 'descartado' THEN 'interesado' ELSE estado END, consentimiento = ?5 WHERE id = ?6").bind(c[1], c[2], c[5], c[6], c[7], ya.id).run();
  else await env.DB.prepare("INSERT INTO clientes (id, estado, creado, token, modo, nombre, correo, telefono, energia, consumo, tarifa, consentimiento) VALUES (?, 'interesado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), Date.now(), crypto.randomUUID().replaceAll("-", ""), ...c).run();
}

// Las ofertas que ya existían cuando eligió: no son novedad para esa persona y no se le avisa de ellas
const vistas = (t, k) => vigentes(t, k, hoyES()).map(o => JSON.stringify(precio(o)));
const borraClientes = (env, ids) => env.DB.batch(["DELETE FROM avisos WHERE cliente IN (SELECT value FROM json_each(?))", "DELETE FROM pases WHERE ref IN (SELECT value FROM json_each(?))", "DELETE FROM clientes WHERE id IN (SELECT value FROM json_each(?))"].map(q => env.DB.prepare(q).bind(JSON.stringify(ids))));
const borraCliente = (env, id) => borraClientes(env, [id]);
export const bajasDeBrevo = env => recogeBajas(env, ids => borraClientes(env, ids)).catch(e => console.error("bajas de Brevo", e.message));
// El plazo cuenta desde el último contrato o, si no contrató, desde que pidió los avisos
export async function caducan(env, ahora = Date.now()) {
  const tope = sumaMeses(hoyES(ahora), -(Number(env.MESES_SEGUIMIENTO) || 2));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM clientes WHERE max(coalesce(contratada, ''), date(json_extract(consentimiento, '$.cuando') / 1000, 'unixepoch')) < ?").bind(tope),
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
  const c = /^[a-f0-9]{32}$/.test(token) && await env.DB.prepare("SELECT id FROM clientes WHERE token = ?").bind(token).first();
  if (!c) return sale("Ya no estás en la lista", "<p>No te enviaremos más avisos.</p><p><a href='/'>Ir a YoSíAhorro</a></p>");
  // Solo se da de baja al pulsar: algunos correos abren los enlaces solos para revisarlos
  if (req.method !== "POST") return sale("¿Dejamos de avisarte?", `<p>Borraremos tus datos de la lista y no recibirás más avisos de tarifas.</p><form method="post"><button>Sí, darme de baja</button></form>`);
  await borraCliente(env, c.id);
  return sale("Listo, no te avisaremos más", "<p>Hemos borrado tus datos de la lista de avisos.</p>");
}

// ---------- Panel: clientes ----------
const vuelve = u => new Response(null, { status: 303, headers: { location: u } });
const n2 = v => v === "" || v == null ? NaN : Number(String(v).trim().replace(",", "."));
const CAMPOS = { luz: [["p1", "Potencia P1 (kW)"], ["p2", "Potencia P2 (kW)"], ["c1", "Consumo P1 (kWh)"], ["c2", "Consumo P2 (kWh)"], ["c3", "Consumo P3 (kWh)"], ["dias", "Días de factura"], ["total", "Total factura (€)"]], gas: [["fijo", "P1 coste fijo (€)"], ["kwh", "Consumo P1 (kWh)"], ["dias", "Días de factura"], ["total", "Total factura (€)"]] };
// Cómo estaba la ficha al abrirla. Si al guardar ya no está igual, la ha cambiado otra persona
const version = c => { let h = 5381; for (const x of JSON.stringify([c.estado, c.consumo, c.tarifa, c.contratada, c.permanencia])) h = (h * 33 ^ x.codePointAt(0)) >>> 0; return h.toString(36); };
const quienEs = c => c.nombre || c.correo || c.telefono;

export async function panelClientes(req, env, url, p, y) {
  if (!p.length) {
    const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "canal"), f = { ver: uno(v("ver"), Object.keys(ESTADO)), q: v("q").trim().slice(0, 100), energia: uno(v("energia"), ["luz", "gas"]), de: de.de };
    const donde = `FROM clientes WHERE ${suyo(y, "canal")} AND ${de.sql} AND ? IN ('', energia) AND ${contiene("busca")}`, datos = [y.v, de.v, f.energia, palabras(f.q)];
    const n = Object.fromEntries((await env.DB.prepare(`SELECT estado, count(*) n ${donde} GROUP BY 1`).bind(...datos).all()).results.map(r => [r.estado, r.n])); n[""] = Object.values(n).reduce((a, b) => a + b, 0);
    const h = hoja(n[f.ver] || 0, v("p")), t = await tarifas(env, url.origin), cs = (await env.DB.prepare(`SELECT * ${donde} AND ? IN ('', estado) ORDER BY estado = 'descartado', creado DESC, id LIMIT ? OFFSET ?`).bind(...datos, f.ver, h.por, h.salta).all()).results.map(lee), filtra = Object.values(f).some(Boolean), gente = opcionesDe(y);
    const filas = cs.map(c => { const m = mejora(c, t); return `<li class="${c.estado === "descartado" ? "hecha" : ""}"><a class="f" href="/panel/clientes/${c.id}"><b>${ESTADO[c.estado]}</b><span>${esc(quienEs(c))}${deQuien(y, c.canal) ? `, de ${esc(deQuien(y, c.canal))}` : ""}<br>${c.tarifa ? esc(nombreDe(c.tarifa)) : "Sin tarifa apuntada"}</span><span>${m.oferta ? `<b>${euros(m.antes - m.despues)} menos al año</b>` : esc(m.motivo)}${c.modo === "prueba" ? "<br>Prueba" : ""}</span></a></li>`; }).join("");
    return pagina("Clientes", `<h1>Clientes</h1>${seguimiento(env) ? "" : `<p class="av">El seguimiento está en pruebas. La web todavía no enseña la casilla de avisos, así que aquí no entra nadie.</p>`}${n[""] || filtra ? cabecera("/panel/clientes", f, "Nombre, teléfono, correo, compañía…", ["ver", [["", "Todos", n[""]], ["interesado", "Interesados", n.interesado || 0], ["contratado", "Contratados", n.contratado || 0], ["descartado", "Sin avisos", n.descartado || 0]]], [["energia", "Energía", [["", "Luz y gas"], ["luz", "Luz"], ["gas", "Gas"]]], ...gente.length ? [["de", "De quién", gente]] : []]) : ""}${filas ? `<ul>${filas}</ul>${pie("/panel/clientes", f, h, n[f.ver])}` : filtra ? "<p><b>Ningún cliente coincide.</b></p>" : `<p>Todavía no hay ninguno. ${y.jefe ? "Entrarán los hogares que marquen la casilla de avisos." : "Aquí salen los hogares que te pasen y que hayan pedido avisos de tarifas."}</p>`}${y.jefe && env.MODO === "prueba" ? `<form method="post" action="/panel/clientes/ejemplos"><button>Crear 4 clientes inventados</button></form>` : ""}`);
  }
  if (p[0] === "ejemplos" && y.jefe && req.method === "POST" && env.MODO === "prueba") { await ejemplos(env, url.origin); return vuelve("/panel/clientes"); }
  const c = lee(await env.DB.prepare(`SELECT * FROM clientes WHERE id = ? AND ${suyo(y, "canal")}`).bind(p[0], y.v).first());
  if (!c) return pagina("No existe", "<h1>Este cliente ya no está en la lista</h1><p><a href='/panel/clientes'>Volver</a></p>", 404);
  if (p[1] === "borrar" && !y.jefe) return pagina("No permitido", "<h1>No permitido</h1>", 403);
  const t = await tarifas(env, url.origin);
  if (req.method === "POST") {
    const f = await req.formData();
    if (p[1] === "borrar") { await borraCliente(env, c.id); return vuelve("/panel/clientes"); }
    if (f.has("version") && f.get("version") !== version(c)) return pagina("Ha cambiado", `<h1>Otra persona acaba de cambiar esta ficha</h1><p>No hemos guardado lo tuyo para no borrar lo suyo. Mira cómo está ahora y, si hace falta, repítelo.</p><p><a href="/panel/clientes/${c.id}">Ver la ficha</a></p>`, 409);
    if (p[1] === "contratado") {
      const o = f.get("tarifa") === "igual" ? c.tarifa : (t[c.energia] || []).find(x => slug(x) === f.get("tarifa")), dia = String(f.get("dia"));
      if (!o || !/^\d{4}-\d\d-\d\d$/.test(dia) || Number.isNaN(Date.parse(dia)) || dia > sumaMeses(hoyES(), 3)) return pagina("Faltan datos", `<h1>Revisa la tarifa y el día del contrato</h1><p><a href="/panel/clientes/${c.id}">Volver</a></p>`, 400);
      await env.DB.prepare("UPDATE clientes SET estado = 'contratado', tarifa = ?, contratada = ?, permanencia = ?, consentimiento = ? WHERE id = ?").bind(JSON.stringify(o), dia, o.permanencia ? sumaMeses(dia, Number(o.permanencia)) : null, JSON.stringify({ ...c.consentimiento, vistas: vistas(t, c.energia) }), c.id).run();
      await marcaSolicitud(env, c.consentimiento.solicitud, "contratado");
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
  const m = mejora(c, t), fila = (a, b) => b ? `<dt>${a}</dt><dd>${b}</dd>` : "", { results: av } = await env.DB.prepare("SELECT * FROM avisos WHERE cliente = ? AND estado = 'enviado' ORDER BY creado DESC").bind(c.id).all();
  return pagina(quienEs(c), `<h1>${esc(quienEs(c))}</h1>${c.modo === "prueba" ? '<p class="av">Cliente de prueba.</p>' : ""}
<p class="${m.oferta ? "ah" : ""}">${m.oferta ? `${euros(m.antes - m.despues)} menos al año` : esc(m.motivo)}</p>${m.oferta ? `<p>Con ${esc(nombreDe(m.oferta))}: ${euros(m.despues)} al año en vez de ${euros(m.antes)}.</p>` : ""}
<dl>${fila("Estado", ESTADO[c.estado])}${fila(c.estado === "contratado" ? "Contrató" : "Le interesó", c.tarifa && esc(nombreDe(c.tarifa)))}${fila("Desde", diaES(c.contratada))}${fila("Permanencia hasta", diaES(c.permanencia))}${fila("Correo", esc(c.correo))}${fila("Teléfono", esc(c.telefono))}${fila("Pidió avisos", `${fecha(c.consentimiento.cuando)}<br><span class="s">«${esc(c.consentimiento.texto)}»</span>`)}${fila("Avisos enviados", av.map(a => `${fecha(a.creado)}: ${esc(nombreDe(JSON.parse(a.oferta)))}`).join("<br>"))}</dl>${await cajaPase(env, y, "cliente", c)}
<h2>¿Ha contratado?</h2><form class="campos" method="post" action="/panel/clientes/${c.id}/contratado"><input type="hidden" name="version" value="${version(c)}"><label>Tarifa<select name="tarifa" required><option value="">Elige</option>${c.tarifa ? `<option value="igual">${esc(nombreDe(c.tarifa))}, con los precios que vio</option>` : ""}${vigentes(t, c.energia, hoyES()).map(o => `<option value="${slug(o)}">${esc(nombreDe(o))}, con los precios de hoy</option>`).join("")}</select></label><label>Día del contrato<input type="date" name="dia" value="${c.contratada || hoyES()}" required></label><button>Guardar contrato</button></form>
<h2>Su consumo</h2><form class="campos" method="post" action="/panel/clientes/${c.id}/consumo"><input type="hidden" name="version" value="${version(c)}">${CAMPOS[c.energia].map(([k, tx]) => `<label>${tx}<input name="${k}" inputmode="decimal" value="${c.consumo ? String(c.consumo[k]).replace(".", ",") : ""}"></label>`).join("")}${c.energia === "luz" ? `<label>Reparto<select name="uno"><option value="no">Por periodos</option><option value="si"${c.consumo?.uno ? " selected" : ""}>Todo en P1</option></select></label>` : `<label>Peaje<select name="peaje">${[1, 2, 3].map(i => `<option${c.consumo?.peaje === "RL." + i ? " selected" : ""}>RL.${i}</option>`).join("")}</select></label>`}<button>Guardar consumo</button></form>
<form method="post" action="/panel/clientes/${c.id}/estado"><button name="a" value="${c.estado === "descartado" ? "avisar" : "parar"}">${c.estado === "descartado" ? "Volver a avisarle" : "No avisarle más"}</button></form>${y.jefe ? `<form action="/panel/clientes/${c.id}/borrar"><button class="b">Borrar</button></form>` : ""}`);
}

// ---------- Panel: avisos ----------
const APAGADO = "El envío a clientes de verdad está apagado. Solo salen los de prueba, y llegan al correo de la web, no al cliente.";
export async function panelAvisos(req, env, url, p, y) {
  const real = puedeEnviar(env) ? 1 : 0, vuelta = "<p><a href='/panel/avisos'>Volver</a></p>";
  // Calcular rehace los avisos de todos, y las muestras van al correo de quien lleva la web
  if (!y.jefe && (p[0] === "calcular" || p[1] === "probar")) return pagina("No permitido", "<h1>No permitido</h1>", 403);
  const mios = `cliente IN (SELECT id FROM clientes WHERE ${suyo(y, "canal")})`;
  if (p[0] === "calcular" && req.method === "POST") { await preparaAvisos(env, url.origin, true); return vuelve("/panel/avisos"); }
  if (p[0] === "enviar" && req.method === "POST") {
    // Solo se aprueba lo que había cuando se abrió la página, no lo que se haya calculado después
    const hasta = Number((await req.formData()).get("hasta")) || 0;
    const { meta } = await env.DB.prepare(`UPDATE avisos SET estado = 'aprobado' WHERE estado = 'preparado' AND creado <= ? AND cliente IN (SELECT id FROM clientes WHERE estado <> 'descartado' AND (modo = 'prueba' OR ? = 1)) AND ${mios}`).bind(hasta, real, y.v).run();
    if (!meta.changes) return pagina("Avisos", `<h1>No hay nada que enviar</h1><p>Los avisos han cambiado desde que abriste la página.</p>${vuelta}`);
    await enviaAprobados(env);
    return vuelve("/panel/avisos");
  }
  if (p[0] === "enviar") {
    const r = await env.DB.prepare(`SELECT count(*) n, coalesce(max(a.creado), 0) hasta, avg(a.antes - a.despues) media, sum(c.modo = 'prueba') pruebas FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE a.estado = 'preparado' AND (c.modo = 'prueba' OR ? = 1) AND ${suyo(y, "c.canal")}`).bind(real, y.v).first();
    if (!r.n) return pagina("Avisos", `<h1>No hay nada que enviar</h1>${real ? "" : `<p>${APAGADO}</p>`}${vuelta}`);
    return pagina("Dar el visto bueno", `<h1>¿Enviamos ${r.n} ${r.n === 1 ? "correo" : "correos"}?</h1><p>El ahorro medio es de ${euros(r.media)} al año.${r.pruebas ? ` ${r.pruebas === r.n ? "Son de prueba" : `${r.pruebas} son de prueba`} y llegan ${y.jefe ? `a ti, a ${esc(env.AVISO_PARA)}` : "al correo de la web, no al cliente"}.` : ""}</p><p>Una vez enviados, no se pueden recuperar.</p><form method="post"><input type="hidden" name="hasta" value="${r.hasta}"><button>Sí, enviar</button></form><form action="/panel/avisos"><button class="b">Volver</button></form>`);
  }
  if (p.length === 2 && req.method === "POST") {
    if (p[1] === "reintentar") { await env.DB.prepare(`UPDATE avisos SET estado = 'aprobado' WHERE id = ? AND estado IN ('fallo', 'enviando') AND ${mios}`).bind(p[0], y.v).run(); await enviaAprobados(env); return vuelve("/panel/avisos"); }
    if (p[1] === "descartar") { await env.DB.prepare(`UPDATE avisos SET estado = 'descartado' WHERE id = ? AND estado <> 'enviado' AND ${mios}`).bind(p[0], y.v).run(); return vuelve("/panel/avisos"); }
    const a = p[1] === "probar" && await env.DB.prepare("SELECT * FROM avisos WHERE id = ?").bind(p[0]).first(), c = a && lee(await env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(a.cliente).first());
    if (!c) return pagina("No existe", `<h1>Este aviso ya no está pendiente</h1>${vuelta}`, 404);
    try { await envia(env, c, { ...a, oferta: JSON.parse(a.oferta) }, true); } catch (e) { console.error("muestra de aviso", e.code || e.message); return pagina("No enviado", `<h1>No se ha podido enviar</h1><p>Inténtalo dentro de unos minutos.</p>${vuelta}`, 502); }
    return pagina("Enviado", `<h1>Te lo hemos mandado a ti</h1><p>Míralo en ${esc(env.AVISO_PARA)}. El cliente no ha recibido nada y el aviso sigue pendiente.</p>${vuelta}`);
  }
  const { results } = await env.DB.prepare(`SELECT a.id aid, a.estado aestado, a.oferta aoferta, a.antes, a.despues, c.* FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE (a.estado IN ('preparado', 'aprobado', 'fallo') OR (a.estado = 'enviando' AND a.creado < ?)) AND ${suyo(y, "c.canal")} ORDER BY a.antes - a.despues DESC LIMIT 200`).bind(Date.now() - 6e5, y.v).all();
  const por = e => results.filter(r => e.includes(r.aestado)), listos = por(["preparado"]), espera = por(["aprobado"]), mal = por(["fallo", "enviando"]), salen = listos.filter(r => real || r.modo === "prueba").length;
  const uno = r => {
    const c = lee(r), a = { oferta: JSON.parse(r.aoferta), antes: r.antes, despues: r.despues }, m = mensaje(env, c, a), boton = (que, tx, cl = "g") => `<form method="post" action="/panel/avisos/${r.aid}/${que}"><button class="${cl}">${tx}</button></form>`;
    return `<section class="aviso"><span class="ah">${euros(a.antes - a.despues)} menos al año</span><p><a href="/panel/clientes/${c.id}"><b>${esc(quienEs(c))}</b></a>${deQuien(y, c.canal) ? ` (${esc(deQuien(y, c.canal))})` : ""}: de ${c.tarifa ? esc(nombreDe(c.tarifa)) : "su tarifa actual"} a ${esc(nombreDe(a.oferta))}.${c.modo === "prueba" ? " Es de prueba." : ""}</p><details><summary>Ver el correo</summary><pre>${esc(m.asunto)}\n\n${esc(m.texto)}</pre></details>
${r.aestado === "preparado" ? y.jefe ? boton("probar", "Mandarme una muestra") : "" : boton("reintentar", "Volver a intentarlo")}${boton("descartar", "No enviarlo", "b")}</section>`;
  };
  return pagina("Avisos", `<h1>Avisos por enviar</h1>${listos.length && !real ? `<p class="av">${APAGADO}</p>` : ""}<p>Los correos se preparan solos cuando cambian los precios y salen cuando das el visto bueno.</p>
${espera.length ? `<p><b>${espera.length} ya aprobados.</b> Van saliendo solos, unos cuantos cada hora.</p>` : ""}${salen ? `<a class="bt p" href="/panel/avisos/enviar">Revisar y enviar ${salen === 1 ? "1 correo" : `${salen} correos`}</a>` : ""}
${mal.length ? `<h2>No han salido bien</h2><p>Comprueba si le ha llegado antes de repetirlo.</p>${mal.map(uno).join("")}` : ""}${listos.map(uno).join("") || "<p><b>No hay ninguno pendiente.</b></p>"}
${y.jefe ? `<form method="post" action="/panel/avisos/calcular"><button class="g">Volver a calcular con los precios de hoy</button></form>` : ""}
<p class="s" style="margin-top:22px">Solo sale quien ahorra al menos ${REGLAS.ahorroMinimo} € al año, no ha recibido un aviso en ${REGLAS.diasEntreAvisos} días y no tiene permanencia, o le queda menos de un mes.</p>`);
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
