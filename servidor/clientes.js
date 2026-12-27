// Seguimiento de clientes de hogar: quién ha pedido avisos, qué tarifa tiene y a quién le sale mejor una oferta nueva.
// Nada se envía solo. El servidor prepara los avisos y la persona los revisa y los manda desde el panel.
import { anual, anualFactura, consumoValido, slug } from "./calculo.js";
import { esc, fecha, pagina } from "./pagina.js";

const DIA = 864e5;
export const REGLAS = { ahorroMinimo: 30, porcentajeMinimo: 5, diasEntreAvisos: 30, diasAntesDePermanencia: 30 };
const TEXTOS = { // Cambiar la versión si cambia el texto que acompaña a la casilla
  contrato: "Quiero que YoSíAhorro me avise por correo o WhatsApp cuando haya una tarifa de luz o gas que mejore la mía. Puedo darme de baja cuando quiera.",
  llamada: "Quiero que YoSíAhorro me avise por WhatsApp cuando haya una tarifa de luz o gas que mejore la mía. Puedo darme de baja cuando quiera.",
};
const VERSION = "2026-12-27", ESTADO = { interesado: "Interesado", contratado: "Contratado", descartado: "Sin avisos" };
const euros = n => Math.round(n).toLocaleString("es-ES", { useGrouping: "always" }) + " €";
const hoyES = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
const diaES = d => d ? d.split("-").reverse().join("/") : "";
const nombreDe = o => `${o.compania}, ${o.tarifa}`;
export const seguimiento = env => env.SEGUIMIENTO === "si" && Number(env.MESES_SEGUIMIENTO) > 0;
const tarifas = async (env, origen) => (await env.ASSETS.fetch(`${origen}/tarifas.json`)).json();
const lee = c => c && { ...c, consumo: JSON.parse(c.consumo || "null"), tarifa: JSON.parse(c.tarifa || "null"), consentimiento: JSON.parse(c.consentimiento) };
const vigentes = (t, k, hoy) => (t[k] || []).filter(o => !o.hasta || o.hasta >= hoy);
function sumaMeses(dia, n) { const [a, m, d] = dia.split("-").map(Number), fin = new Date(Date.UTC(a, m + n, 0)).getUTCDate(); return new Date(Date.UTC(a, m - 1 + n, Math.min(d, fin))).toISOString().slice(0, 10); }

// ---------- Entrada desde los formularios ----------
export function validaAvisos(e) {
  if (e.avisos !== true) return null;
  const k = e.energia === "gas" ? "gas" : "luz";
  return { energia: k, consumo: consumoValido(k, e.consumo), oferta: typeof e.ofertaId === "string" && /^[a-z0-9-]{1,120}$/.test(e.ofertaId) ? e.ofertaId : "" };
}

export async function entra(env, origen, s) {
  const d = JSON.parse(s.datos), a = d.avisos;
  if (!a) return;
  const t = await tarifas(env, origen), o = a.oferta && (t[a.energia] || []).find(x => slug(x) === a.oferta);
  const c = [s.modo, d.nombre || "", d.correo || "", d.telefono, a.energia, a.consumo && JSON.stringify(a.consumo), o ? JSON.stringify(o) : null, JSON.stringify({ cuando: Date.now(), texto: TEXTOS[s.tipo], version: VERSION, solicitud: s.id, vistas: vistas(t, a.energia) })];
  // Si ya estaba, se actualizan sus datos; no se pisa la tarifa de quien ya ha contratado
  const ya = await env.DB.prepare("SELECT id, estado FROM clientes WHERE telefono = ? AND energia = ? AND modo = ?").bind(d.telefono, a.energia, s.modo).first();
  if (ya) await env.DB.prepare("UPDATE clientes SET nombre = CASE ?1 WHEN '' THEN nombre ELSE ?1 END, correo = CASE ?2 WHEN '' THEN correo ELSE ?2 END, consumo = coalesce(?3, consumo), tarifa = CASE estado WHEN 'contratado' THEN tarifa ELSE coalesce(?4, tarifa) END, estado = CASE estado WHEN 'descartado' THEN 'interesado' ELSE estado END, consentimiento = ?5 WHERE id = ?6").bind(c[1], c[2], c[5], c[6], c[7], ya.id).run();
  else await env.DB.prepare("INSERT INTO clientes (id, estado, creado, token, modo, nombre, correo, telefono, energia, consumo, tarifa, consentimiento) VALUES (?, 'interesado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), Date.now(), crypto.randomUUID().replaceAll("-", ""), ...c).run();
}

// Las ofertas que ya existían cuando eligió: no son novedad para esa persona y no se le avisa de ellas
const vistas = (t, k) => vigentes(t, k, hoyES()).map(o => JSON.stringify(precio(o)));
const borraCliente = (env, id) => env.DB.batch([env.DB.prepare("DELETE FROM avisos WHERE cliente = ?").bind(id), env.DB.prepare("DELETE FROM clientes WHERE id = ?").bind(id)]);
export async function caducan(env, ahora = Date.now()) {
  const tope = ahora - (Number(env.MESES_SEGUIMIENTO) || 2) * 30.44 * DIA;
  const { results } = await env.DB.prepare("SELECT id FROM clientes WHERE json_extract(consentimiento, '$.cuando') < ? LIMIT 200").bind(tope).all();
  for (const { id } of results) await borraCliente(env, id);
}

// ---------- Cálculo de avisos ----------
// Con qué se compara: la tarifa contratada o solicitada y, si no hay, lo que paga en su factura
const pagaAhora = c => c.tarifa ? anual(c.energia, c.consumo, c.tarifa) : anualFactura(c.consumo);

export function mejora(c, t, hoy = hoyES()) {
  if (!c.consumo) return { motivo: "Falta su consumo" };
  if (c.estado === "descartado") return { motivo: "No quiere avisos" };
  if (c.estado === "contratado" && c.permanencia && c.permanencia > new Date(Date.parse(hoy) + REGLAS.diasAntesDePermanencia * DIA).toISOString().slice(0, 10)) return { motivo: `Con permanencia hasta el ${diaES(c.permanencia)}` };
  const antes = pagaAhora(c);
  if (!antes) return { motivo: "Falta su tarifa o el total de su factura" };
  const ya = c.consentimiento.vistas || [];
  const [mejor] = vigentes(t, c.energia, hoy).filter(o => (c.energia === "luz" || o.peaje === c.consumo.peaje) && !ya.includes(JSON.stringify(precio(o)))).map(o => ({ oferta: o, despues: anual(c.energia, c.consumo, o) })).sort((a, b) => a.despues - b.despues);
  if (!mejor) return { motivo: "Sin ofertas nuevas desde que eligió" };
  const ahorro = antes - mejor.despues;
  if (ahorro < REGLAS.ahorroMinimo || ahorro / antes * 100 < REGLAS.porcentajeMinimo) return { motivo: "Ya tiene un buen precio", antes };
  return { ...mejor, antes };
}

// Se ejecuta cuando cambia tarifas.json, o al pulsar el botón del panel
export async function preparaAvisos(env, origen, fuerza = false) {
  const t = await tarifas(env, origen), huella = JSON.stringify([t.luz, t.gas]), previa = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'precios'").first(), hoy = hoyES();
  if (t.ejemplo || (!fuerza && previa?.valor === huella)) return null;
  const [cs, enviados] = (await env.DB.batch([env.DB.prepare("SELECT * FROM clientes WHERE estado <> 'descartado'"), env.DB.prepare("SELECT cliente, oferta FROM avisos WHERE estado <> 'preparado'")])).map(r => r.results);
  const vistos = new Set(enviados.map(a => a.cliente + JSON.stringify(precio(JSON.parse(a.oferta))))), nuevos = [];
  for (const c of cs.map(lee)) {
    if (c.avisado && Date.now() - c.avisado < REGLAS.diasEntreAvisos * DIA) continue;
    const m = mejora(c, t, hoy);
    if (m.oferta && !vistos.has(c.id + JSON.stringify(precio(m.oferta)))) nuevos.push([crypto.randomUUID(), c.id, Date.now(), JSON.stringify(m.oferta), m.antes, m.despues]);
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM avisos WHERE estado = 'preparado'"),
    ...nuevos.map(n => env.DB.prepare("INSERT INTO avisos (id, cliente, creado, estado, oferta, antes, despues) VALUES (?, ?, ?, 'preparado', ?, ?, ?)").bind(...n)),
    env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES ('precios', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(huella),
  ]);
  if (nuevos.length && !fuerza && env.AVISO_DESDE) await env.CORREO.send({ from: env.AVISO_DESDE, to: env.AVISO_PARA, subject: `Hay ${nuevos.length} ${nuevos.length === 1 ? "cliente que puede" : "clientes que pueden"} ahorrar con los precios nuevos`, text: `Los avisos están preparados y no se ha enviado ninguno. Revísalos aquí:\n${env.WEB}/panel/avisos\n` }).catch(e => console.error("correo de avisos", e.message));
  return nuevos.length;
}
const precio = o => [slug(o), o.potencia, o.fijo, o.consumo]; // la misma oferta al mismo precio no se avisa dos veces

// ---------- Mensaje ----------
function enlace(env, c, a) {
  const o = a.oferta, d = c.consumo, factor = d.dias / 365, n = x => Math.round(x * 100), k = c.energia;
  const v = k === "luz" ? [d.p1, d.p2, d.c1, d.c2, d.c3, d.dias, a.antes * factor, d.uno ? 1 : 0] : [d.fijo, d.kwh, d.dias, a.antes * factor, Number(d.peaje.slice(3))];
  return `${env.WEB}/oferta/${k}-${Math.round(a.antes)}-${Math.round(a.despues)}-${Math.round(a.antes - a.despues)}-${slug(o)}#ver-${k}-${v.map(n).join("-")}-t${n(a.despues * factor)}-${slug(o)}`;
}
export function mensaje(env, c, a) {
  const o = a.oferta, actual = c.estado === "contratado" ? "con tu tarifa actual" : c.tarifa ? `con ${nombreDe(c.tarifa)}, la que miraste` : "ahora";
  return { asunto: `YoSíAhorro: ${euros(a.antes - a.despues)} menos al año en ${c.energia}`,
    texto: `Hola${c.nombre ? `, ${c.nombre}` : ""}. Soy de YoSíAhorro. Me pediste que te avisara cuando hubiera una tarifa de ${c.energia} que mejorase la tuya.\n\n${nombreDe(o)}: unos ${euros(a.despues)} al año, en vez de ${euros(a.antes)} ${actual}. Son ${euros(a.antes - a.despues)} menos al año.\n\nPrecio fijo ${o.duracion} meses. ${o.permanencia ? `Permanencia de ${o.permanencia} meses` : "Sin permanencia"}. Es una estimación con el consumo que nos diste.\n\nMíralo aquí: ${enlace(env, c, a)}\n\nSi te interesa, contesta a este mensaje.\n\nPara no recibir más avisos: ${env.WEB}/baja/${c.token}` };
}
// Con clientes de prueba, nada puede llegar a otra persona
const destino = (env, c) => c.modo === "real" && env.ENVIO_CLIENTES === "si" ? c.correo : env.AVISO_PARA;
async function manda(env, c, a, para) {
  const m = mensaje(env, c, a), u = `${env.WEB}/baja/${c.token}`;
  await env.CORREO.send({ from: { email: env.AVISO_DESDE, name: "YoSíAhorro" }, to: para, replyTo: env.AVISO_PARA, subject: para === c.correo && c.modo === "real" ? m.asunto : `[Prueba] ${m.asunto}`, text: m.texto, headers: { "List-Unsubscribe": `<${u}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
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
const quienEs = c => c.nombre || c.correo || c.telefono;

export async function panelClientes(req, env, url, p) {
  if (!p.length) {
    const t = await tarifas(env, url.origin), cs = (await env.DB.prepare("SELECT * FROM clientes ORDER BY estado = 'descartado', creado DESC LIMIT 500").all()).results.map(lee);
    const filas = cs.map(c => { const m = mejora(c, t); return `<li class="${c.estado === "descartado" ? "hecha" : ""}"><a class="f" href="/panel/clientes/${c.id}"><b>${ESTADO[c.estado]}</b><span>${esc(quienEs(c))}<br>${c.tarifa ? esc(nombreDe(c.tarifa)) : "Sin tarifa apuntada"}</span><span>${m.oferta ? `<b>${euros(m.antes - m.despues)} menos al año</b>` : esc(m.motivo)}${c.modo === "prueba" ? "<br>Prueba" : ""}</span></a></li>`; }).join("");
    return pagina("Clientes", `<h1>Clientes</h1>${seguimiento(env) ? "" : `<p class="av">El seguimiento está en pruebas. La web todavía no enseña la casilla de avisos, así que aquí no entra nadie.</p>`}${filas ? `<ul>${filas}</ul>` : "<p>Todavía no hay ninguno. Entrarán los hogares que marquen la casilla de avisos.</p>"}${env.MODO === "prueba" ? `<form method="post" action="/panel/clientes/ejemplos"><button>Crear 4 clientes inventados</button></form>` : ""}`);
  }
  if (p[0] === "ejemplos" && req.method === "POST" && env.MODO === "prueba") { await ejemplos(env, url.origin); return vuelve("/panel/clientes"); }
  const c = lee(await env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(p[0]).first());
  if (!c) return pagina("No existe", "<h1>Este cliente ya no está en la lista</h1><p><a href='/panel/clientes'>Volver</a></p>", 404);
  const t = await tarifas(env, url.origin);
  if (req.method === "POST") {
    const f = await req.formData();
    if (p[1] === "borrar") { await borraCliente(env, c.id); return vuelve("/panel/clientes"); }
    if (p[1] === "contratado") {
      const o = f.get("tarifa") === "igual" ? c.tarifa : (t[c.energia] || []).find(x => slug(x) === f.get("tarifa")), dia = String(f.get("dia"));
      if (!o || !/^\d{4}-\d\d-\d\d$/.test(dia)) return pagina("Faltan datos", `<h1>Elige la tarifa y el día del contrato</h1><p><a href="/panel/clientes/${c.id}">Volver</a></p>`, 400);
      await env.DB.prepare("UPDATE clientes SET estado = 'contratado', tarifa = ?, contratada = ?, permanencia = ?, consentimiento = ? WHERE id = ?").bind(JSON.stringify(o), dia, o.permanencia ? sumaMeses(dia, Number(o.permanencia)) : null, JSON.stringify({ ...c.consentimiento, vistas: vistas(t, c.energia) }), c.id).run();
    }
    if (p[1] === "estado") await env.DB.prepare("UPDATE clientes SET estado = ? WHERE id = ?").bind(c.estado === "descartado" ? (c.contratada ? "contratado" : "interesado") : "descartado", c.id).run();
    if (p[1] === "consumo") {
      const x = consumoValido(c.energia, { ...Object.fromEntries(CAMPOS[c.energia].map(([k]) => [k, f.get(k) === "" ? 0 : n2(f.get(k))])), uno: f.get("uno") === "si", peaje: f.get("peaje") });
      if (!x) return pagina("Revisa los datos", `<h1>Revisa el consumo</h1><p>Falta algún dato o está fuera de lo normal.</p><p><a href="/panel/clientes/${c.id}">Volver</a></p>`, 400);
      await env.DB.prepare("UPDATE clientes SET consumo = ? WHERE id = ?").bind(JSON.stringify(x), c.id).run();
    }
    if (p[1]) await env.DB.prepare("DELETE FROM avisos WHERE cliente = ? AND estado = 'preparado'").bind(c.id).run(); // se calculó con los datos de antes
    return vuelve(`/panel/clientes/${c.id}`);
  }
  if (p[1] === "borrar") return pagina("Borrar", `<h1>¿Borrar a este cliente?</h1><p>Se borran sus datos de seguimiento y sus avisos. No se puede deshacer.</p><form method="post"><button class="b">Sí, borrar</button></form>`);
  const m = mejora(c, t), fila = (a, b) => b ? `<dt>${a}</dt><dd>${b}</dd>` : "", { results: av } = await env.DB.prepare("SELECT * FROM avisos WHERE cliente = ? AND estado = 'enviado' ORDER BY creado DESC").bind(c.id).all();
  return pagina(quienEs(c), `<h1>${esc(quienEs(c))}</h1>${c.modo === "prueba" ? '<p class="av">Cliente de prueba.</p>' : ""}
<p class="${m.oferta ? "ah" : ""}">${m.oferta ? `${euros(m.antes - m.despues)} menos al año` : esc(m.motivo)}</p>${m.oferta ? `<p>Con ${esc(nombreDe(m.oferta))}: ${euros(m.despues)} al año en vez de ${euros(m.antes)}.</p>` : ""}
<dl>${fila("Estado", ESTADO[c.estado])}${fila(c.estado === "contratado" ? "Contrató" : "Le interesó", c.tarifa && esc(nombreDe(c.tarifa)))}${fila("Desde", diaES(c.contratada))}${fila("Permanencia hasta", diaES(c.permanencia))}${fila("Correo", esc(c.correo))}${fila("Teléfono", esc(c.telefono))}${fila("Pidió avisos", `${fecha(c.consentimiento.cuando)}<br><span class="s">«${esc(c.consentimiento.texto)}»</span>`)}${fila("Avisos enviados", av.map(a => `${fecha(a.creado)}: ${esc(nombreDe(JSON.parse(a.oferta)))}`).join("<br>"))}</dl>
<h2>¿Ha contratado?</h2><form class="campos" method="post" action="/panel/clientes/${c.id}/contratado"><label>Tarifa<select name="tarifa" required><option value="">Elige</option>${c.tarifa ? `<option value="igual">${esc(nombreDe(c.tarifa))}, con los precios que vio</option>` : ""}${vigentes(t, c.energia, hoyES()).map(o => `<option value="${slug(o)}">${esc(nombreDe(o))}, con los precios de hoy</option>`).join("")}</select></label><label>Día del contrato<input type="date" name="dia" value="${c.contratada || hoyES()}" required></label><button>Guardar contrato</button></form>
<h2>Su consumo</h2><form class="campos" method="post" action="/panel/clientes/${c.id}/consumo">${CAMPOS[c.energia].map(([k, tx]) => `<label>${tx}<input name="${k}" inputmode="decimal" value="${c.consumo ? String(c.consumo[k]).replace(".", ",") : ""}"></label>`).join("")}${c.energia === "luz" ? `<label>Reparto<select name="uno"><option value="no">Por periodos</option><option value="si"${c.consumo?.uno ? " selected" : ""}>Todo en P1</option></select></label>` : `<label>Peaje<select name="peaje">${[1, 2, 3].map(i => `<option${c.consumo?.peaje === "RL." + i ? " selected" : ""}>RL.${i}</option>`).join("")}</select></label>`}<button>Guardar consumo</button></form>
<form method="post" action="/panel/clientes/${c.id}/estado"><button>${c.estado === "descartado" ? "Volver a avisarle" : "No avisarle más"}</button></form><form action="/panel/clientes/${c.id}/borrar"><button class="b">Borrar</button></form>`);
}

// ---------- Panel: avisos ----------
export async function panelAvisos(req, env, url, p) {
  if (p[0] === "calcular" && req.method === "POST") { await preparaAvisos(env, url.origin, true); return vuelve("/panel/avisos"); }
  if (p.length === 2 && req.method === "POST") {
    const a = await env.DB.prepare("SELECT * FROM avisos WHERE id = ? AND estado = 'preparado'").bind(p[0]).first();
    const c = a && lee(await env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(a.cliente).first());
    if (!c) return pagina("No existe", "<h1>Este aviso ya no está pendiente</h1><p><a href='/panel/avisos'>Volver</a></p>", 404);
    a.oferta = JSON.parse(a.oferta);
    const enviado = () => env.DB.batch([env.DB.prepare("UPDATE avisos SET estado = 'enviado', creado = ? WHERE id = ?").bind(Date.now(), a.id), env.DB.prepare("UPDATE clientes SET avisado = ? WHERE id = ?").bind(Date.now(), c.id)]);
    if (p[1] === "enviado") await enviado();
    if (p[1] === "descartar") await env.DB.prepare("UPDATE avisos SET estado = 'descartado' WHERE id = ?").bind(a.id).run();
    if (p[1] === "correo" || p[1] === "probar") {
      const para = p[1] === "probar" ? env.AVISO_PARA : destino(env, c);
      try { await manda(env, c, a, para); } catch (e) { console.error("aviso a cliente", e.code || e.message); return pagina("No enviado", `<h1>No se ha podido enviar</h1><p>El aviso sigue pendiente. Puedes mandarlo desde tu correo.</p><p><a href="/panel/avisos">Volver</a></p>`, 502); }
      if (p[1] === "correo") await enviado();
      else return pagina("Enviado", `<h1>Te lo hemos mandado a ti</h1><p>Míralo en ${esc(env.AVISO_PARA)}. El cliente no ha recibido nada y el aviso sigue pendiente.</p><p><a href="/panel/avisos">Volver</a></p>`);
    }
    return vuelve("/panel/avisos");
  }
  const { results } = await env.DB.prepare("SELECT a.id aid, a.oferta aoferta, a.antes, a.despues, c.* FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE a.estado = 'preparado' ORDER BY a.antes - a.despues DESC LIMIT 200").all();
  const uno = r => {
    const c = lee(r), a = { id: r.aid, oferta: JSON.parse(r.aoferta), antes: r.antes, despues: r.despues }, m = mensaje(env, c, a), q = encodeURIComponent, real = c.modo === "real", boton = (que, tx, cl = "") => `<form method="post" action="/panel/avisos/${a.id}/${que}"><button class="${cl}">${tx}</button></form>`;
    const movil = /^[67]/.test(c.telefono);
    return `<section class="aviso"><span class="ah">${euros(a.antes - a.despues)} menos al año</span><p><a href="/panel/clientes/${c.id}"><b>${esc(quienEs(c))}</b></a>: de ${c.tarifa ? esc(nombreDe(c.tarifa)) : "su tarifa actual"} a ${esc(nombreDe(a.oferta))}.</p><details><summary>Ver el mensaje</summary><pre>${esc(m.texto)}</pre></details>
${movil || !real ? `<a class="bt p" target="_blank" rel="noopener noreferrer" href="https://wa.me/${real ? "34" + c.telefono : ""}?text=${q(m.texto)}">Abrir en WhatsApp</a>` : ""}${c.correo ? real && env.ENVIO_CLIENTES === "si" ? boton("correo", "Enviar por correo") : `<a class="bt" href="mailto:${q(real ? c.correo : env.AVISO_PARA)}?subject=${q(m.asunto)}&body=${q(m.texto)}">Abrir en mi correo</a>` : ""}
<br>${boton("enviado", "Ya se lo he enviado")}${boton("probar", "Mandármelo a mí")}${boton("descartar", "Descartar", "b")}</section>`;
  };
  return pagina("Avisos", `<h1>Avisos por enviar</h1><p>Se preparan solos cuando cambian los precios. No se envía ninguno sin que tú lo mandes.</p>${results.map(uno).join("") || "<p><b>No hay ninguno pendiente.</b></p>"}
<form method="post" action="/panel/avisos/calcular"><button>Volver a calcular con los precios de hoy</button></form>
<p class="s" style="margin-top:22px">Solo sale quien ahorra al menos ${REGLAS.ahorroMinimo} € al año y un ${REGLAS.porcentajeMinimo} %, no ha recibido un aviso en ${REGLAS.diasEntreAvisos} días y no tiene permanencia, o le queda menos de un mes.</p>`);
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
    env.DB.prepare("INSERT INTO clientes (id, modo, creado, estado, nombre, correo, telefono, energia, consumo, tarifa, contratada, permanencia, consentimiento, token) VALUES (?, 'prueba', ?, ?, ?, ?, '', 'luz', ?, ?, ?, ?, ?, ?)").bind(`ejemplo-${i + 1}`, Date.now(), estado, nombre, env.AVISO_PARA, JSON.stringify(consumo), tarifa && JSON.stringify(tarifa), dia, perm, JSON.stringify({ cuando: Date.now(), texto: TEXTOS.contrato, version: VERSION, solicitud: "inventada" }), crypto.randomUUID().replaceAll("-", "")))]);
}
