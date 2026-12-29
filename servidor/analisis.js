// Análisis de la web y de los estudios. Se guardan contadores por día y en qué acaba cada solicitud, sin datos de personas.
import { hoyES, sumaMeses } from "./correo.js";
import { deQuien, filtroDe, opcionesDe, repartoDe, suyo } from "./equipo.js";
import { DIAS_COMPARATIVA, DIAS_CONTRATADO } from "./estudio.js";
import { cabecera, contiene, filtros, hoja, palabras, pie, uno, vuelta } from "./lista.js";
import { cifras, esc, et, fila as filaDe, pagina, vacio } from "./pagina.js";

const MESES_GUARDADOS = 25, MINIMO = 30; // con menos casos no se enseña un porcentaje: cada persona lo movería demasiado
export const ORIGENES = { directa: "Directa o sin identificar", buscador: "Buscadores", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", whatsapp: "WhatsApp", youtube: "YouTube", linkedin: "LinkedIn", x: "X", ia: "Asistentes de IA", correo: "Correo", qr: "Código QR", compartida: "Oferta compartida", otra: "Otras webs", dentro: "Desde otra página tuya", tuya: "Tu propio dispositivo", panel: "Tu panel" };
const DEL_VISITANTE = Object.keys(ORIGENES).filter(k => k !== "tuya" && k !== "panel");
const PASOS = { contrato: ["empieza", "oferta", "empresa", "dni", "factura", "contacto", "iban", "firma", "aceptar"], llamada: ["empieza", "oferta", "nombre", "telefono", "postal", "correo", "aceptar"], estudio: ["empieza", "nombre", "telefono", "postal", "factura", "aceptar"] };
const CAMPOS = ["empieza", "potencia", "fijo", "consumo", "dias", "total", "otros", "compara"];
const NOMBRE_PASO = { empieza: "Empiezan", oferta: "Oferta", empresa: "Datos de la empresa", dni: "DNI", factura: "Factura", contacto: "Correo y móvil", iban: "Cuenta bancaria", firma: "Firma", aceptar: "Aceptar condiciones", nombre: "Nombre", telefono: "Teléfono", postal: "Código postal", correo: "Correo", potencia: "Potencia", fijo: "Coste fijo", consumo: "Consumo", dias: "Días", total: "Total de la factura", otros: "Otros importes", compara: "Comparan" };
const FORMULARIO = { comparar: "Comparador", contrato: "Pedir contrato", llamada: "Pedir llamada", estudio: "Pedir estudio de negocio" };
const nada = d => d === "";
const EVENTOS = {
  visita: d => /^(inicio|mercado)$/.test(d), pagina: d => /^(inicio|mercado)$/.test(d), empieza: nada, compara: nada, interes: nada, ejemplo: nada,
  resultado: d => /^(ahorra|no-ahorra)$/.test(d), campo: d => CAMPOS.includes(d), comparte: d => /^(whatsapp|enlace|imagen)$/.test(d),
  paso: d => { const [f, p, x] = d.split(":"); return x === undefined && Object.hasOwn(PASOS, f) && PASOS[f].includes(p); },
  error: d => { const [f, p, x] = d.split(":"); return x === undefined && (f === "comparar" ? CAMPOS.includes(p) : Object.hasOwn(PASOS, f) && PASOS[f].includes(p)); },
  pulsa: (d, nombres) => { const [, , n] = /^(contrato|llamada|estudio|compartir|comparar):(.+)$/.exec(d) || []; return nombres.has(n); },
};

// ---------- Medida de la web ----------
const GALLETA = "ys-panel";
// Los navegadores desde los que se abre el panel no cuentan como visitas. Solo se marca a quien ya ha entrado en el panel.
export const marcaNavegador = r => { r.headers.append("set-cookie", `${GALLETA}=1; Path=/api; Max-Age=31536000; Secure; HttpOnly; SameSite=Strict`); return r; };
const esDelPanel = req => new RegExp(`(^|;\\s*)${GALLETA}=1`).test(req.headers.get("cookie") || "");
const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternalhit|curl|wget|python/i;

const nombresDe = t => new Set([...t.luz || [], ...t.gas || [], ...Object.values(t.negocio || {}).flat(), ...t.destacadasNegocio || []].map(o => `${o?.compania}, ${o?.tarifa}`));
export async function mide(req, env, origen) {
  const vacia = new Response(null, { status: 204, headers: { "cache-control": "no-store" } }), ua = req.headers.get("user-agent") || "";
  if (esDelPanel(req) || !ua || ROBOT.test(ua)) return vacia;
  // La dirección IP solo se usa aquí, para frenar abusos. No se guarda
  if (env.LIMITE_MEDIR && !(await env.LIMITE_MEDIR.limit({ key: req.headers.get("cf-connecting-ip") || "sin-ip" })).success) return vacia;
  if (!(Number(req.headers.get("content-length")) <= 8000)) return vacia;
  const c = await req.json().catch(() => null); if (!c || !DEL_VISITANTE.includes(c.origen) || !Array.isArray(c.e) || c.e.length > 40) return vacia;
  const nombres = c.e.some(x => x?.[0] === "pulsa") ? nombresDe(await (await env.ASSETS.fetch(`${origen}/tarifas.json`)).json()) : new Set();
  const buenos = c.e.filter(x => Array.isArray(x) && x.length === 4 && x.every(v => typeof v === "string" && v.length <= 120) && Object.hasOwn(EVENTOS, x[0]) && ["", "hogar", "negocio"].includes(x[1]) && ["", "luz", "luz3", "gas"].includes(x[2]) && EVENTOS[x[0]](x[3], nombres));
  const unicos = [...new Set(buenos.map(x => JSON.stringify(x)))]; if (!unicos.length) return vacia;
  await env.DB.prepare(`INSERT INTO medidas (modo, dia, evento, ambito, energia, detalle, origen, dispositivo, n)
    SELECT ?1, ?2, value ->> 0, value ->> 1, value ->> 2, value ->> 3, ?3, ?4, 1 FROM json_each(?5) WHERE true
    ON CONFLICT DO UPDATE SET n = n + 1`).bind(env.MODO, hoyES(), c.origen, /mobi|android|iphone/i.test(ua) ? "movil" : "ordenador", `[${unicos}]`).run();
  return vacia;
}
// Lo que acompaña a una solicitud: de dónde vino y si había comparado. Nada más
export function viaDe(req, e) {
  const v = e?.via || {};
  return { origen: esDelPanel(req) ? "tuya" : DEL_VISITANTE.includes(v.origen) ? v.origen : "directa", comparo: v.comparo === true, ambito: ["hogar", "negocio"].includes(v.ambito) ? v.ambito : "" };
}

// ---------- En qué acaba cada solicitud y cada estudio ----------
const INSERTA = "INSERT INTO resultados (id, ref, clase, modo, dia, ambito, energia, compania, oferta, origen, comparo, ahorro, grupo, canal, contratos) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)";
export async function anotaSolicitud(env, s) {
  const d = JSON.parse(s.datos), v = d.via || {}, id = crypto.randomUUID(), l = d.suministros, unas = l && new Set(l.map(x => x.tarifa.datos.compania));
  const t = l ? { ambito: l.some(x => x.tarifa.ambito === "negocio") ? "negocio" : "hogar", energia: "varios", datos: { compania: unas.size > 1 ? "Varias compañías" : [...unas][0], tarifa: `${l.length} suministros` } } : d.tarifa;
  await env.DB.prepare(`${INSERTA} ON CONFLICT DO NOTHING`).bind(id, s.id, s.tipo, s.modo, hoyES(s.creada), s.tipo === "negocio" ? "negocio" : t?.ambito || v.ambito || "hogar", t ? t.peaje === "3.0TD" ? "luz3" : t.energia : "", t?.datos.compania || "", t ? `${t.datos.compania}, ${t.datos.tarifa}` : "", v.origen || "directa", v.comparo ? 1 : 0, null, id, s.canal ?? null, l?.length || 1).run();
}
const DE_EJEMPLO = /\bde ejemplo$/i;
export async function anotaEstudio(env, ref, c, canal = null) {
  if (DE_EJEMPLO.test(c.nombre)) return;
  const f = c.campos, ambito = f.s === "negocio" ? "negocio" : "hogar", energia = c.suministros ? "varios" : f.k === "gas" ? "gas" : ambito === "negocio" && f.peaje !== "2" ? `luz${f.peaje === "6" ? 6 : 3}` : "luz";
  const compania = (f.compania || "").trim().slice(0, 40), oferta = [compania, (f.tarifa || "").trim().slice(0, 50)].filter(Boolean).join(", "), ahorro = Math.round(c.anual / 10) * 10;
  // Varios estudios al mismo cliente cuentan como un cliente, salvo que sean de otro suministro. El nombre se mira en la copia de 7 días y no pasa a la estadística
  const ya = await env.DB.prepare("SELECT r.grupo FROM comparativas c JOIN resultados r ON r.ref = c.id WHERE c.id <> ?1 AND r.resultado IN ('pendiente', 'firma') AND r.ambito = ?2 AND r.energia = ?3 AND json_extract(c.datos, '$.nombre') = ?4 COLLATE NOCASE AND c.canal IS ?5 AND coalesce(json_extract(c.datos, '$.campos.suministro'), '') = ?6 LIMIT 1").bind(ref, ambito, energia, c.nombre, canal, f.suministro || "").first();
  const id = crypto.randomUUID(), grupo = ya?.grupo || id;
  await env.DB.batch([
    // La misma oferta repetida para el mismo cliente es una corrección: vale la última
    env.DB.prepare("DELETE FROM resultados WHERE grupo = ? AND oferta = ? AND resultado = 'pendiente' AND ref <> ?").bind(grupo, oferta, ref),
    env.DB.prepare(`${INSERTA} ON CONFLICT (ref) DO UPDATE SET ambito = excluded.ambito, energia = excluded.energia, compania = excluded.compania, oferta = excluded.oferta, ahorro = excluded.ahorro, contratos = excluded.contratos`).bind(id, ref, "estudio", "real", hoyES(), ambito, energia, compania, oferta, "panel", 0, ahorro, grupo, canal, c.suministros?.filter(s => s.entra).length || 1),
  ]);
}
// Al borrar los datos de una persona, la estadística se queda sin nada que la una a ella
export const suelta = (env, ref) => env.DB.prepare("UPDATE resultados SET ref = NULL WHERE ref = ?").bind(ref);
// Un estudio que se borra a mano sin marcar era una prueba o un error: tampoco cuenta
export const quitaEstudio = (env, ref) => env.DB.batch([env.DB.prepare("DELETE FROM resultados WHERE ref = ? AND resultado = 'pendiente'").bind(ref), suelta(env, ref)]);
export const caducaAnalisis = (env, ahora = Date.now()) => {
  const tope = sumaMeses(hoyES(ahora), -MESES_GUARDADOS);
  return env.DB.batch([
    env.DB.prepare("UPDATE resultados SET ref = NULL WHERE clase = 'estudio' AND ref IS NOT NULL AND ref NOT IN (SELECT id FROM comparativas)"),
    env.DB.prepare("UPDATE resultados SET ref = NULL WHERE clase <> 'estudio' AND ref IS NOT NULL AND ref NOT IN (SELECT id FROM solicitudes)"),
    env.DB.prepare("DELETE FROM medidas WHERE dia < ?").bind(tope), env.DB.prepare("DELETE FROM resultados WHERE dia < ?").bind(tope),
  ]);
};
// Enviado a firma sigue abierto: ya es cliente en el panel, pero todavía no cuenta como contrato
export const RESULTADO = { pendiente: "Sin marcar", firma: "Enviado a firma", contratado: "Contratado", perdido: "Perdido", excluido: "No cuenta" };
async function marca(env, r, valor, conEstudio = true) {
  // Al marcar un contrato pedido desde un estudio se marca el estudio, que es quien lleva el ahorro, y él marca este
  const est = conEstudio && r.ref && await env.DB.prepare("SELECT x.id, x.ref, x.grupo FROM solicitudes s JOIN resultados x ON x.id = json_extract(s.datos, '$.estudio') WHERE s.id = ?").bind(r.ref).first();
  if (est) await marca(env, est, valor);
  const cerrado = valor === "pendiente" ? null : hoyES();
  const reparto = valor === "contratado" ? JSON.stringify(await repartoDe(env, (await env.DB.prepare("SELECT canal FROM resultados WHERE id = ?").bind(r.id).first())?.canal)) : null;
  // Un estudio hecho desde una solicitud la lleva detrás: al enviarlo a firma o contratarlo, y al deshacerlo
  // Un contrato pedido desde un estudio sabe siempre cuál es, aunque la copia del estudio ya se haya borrado
  const sol = await env.DB.prepare("SELECT s.id, x.resultado, (SELECT resultado FROM resultados WHERE id = ?2) antes FROM solicitudes s JOIN resultados x ON x.ref = s.id WHERE json_extract(s.datos, '$.estudio') = ?2 AND x.resultado <> 'excluido' OR s.id = (SELECT json_extract(c.datos, '$.campos.solicitud') FROM comparativas c WHERE c.id = ?1 AND (s.canal IS c.canal OR c.canal IS NULL)) ORDER BY s.creada DESC LIMIT 1").bind(r.ref || "", r.id).first();
  const cliente = v => v === "firma" || v === "contratado";
  if (sol && (cliente(valor) ? ["pendiente", "firma"].includes(sol.resultado) : cliente(sol.antes) && sol.resultado === sol.antes)) await marcaSolicitud(env, sol.id, valor, false);
  // El contrato de los dos es uno solo: cuenta el del estudio
  if (sol) await env.DB.prepare("UPDATE resultados SET doble = ? WHERE ref = ?").bind(valor === "contratado" ? 1 : 0, sol.id).run();
  await env.DB.batch([
    // Si un cliente tenía varios estudios, contratar uno cierra los demás, y solo uno puede estar en firma
    valor === "firma" ? env.DB.prepare("UPDATE resultados SET resultado = CASE id WHEN ?1 THEN 'firma' ELSE 'pendiente' END, cerrado = CASE id WHEN ?1 THEN ?2 END WHERE grupo = ?3").bind(r.id, cerrado, r.grupo)
      : valor === "contratado" ? env.DB.prepare("UPDATE resultados SET resultado = CASE id WHEN ?1 THEN 'contratado' ELSE 'perdido' END, cerrado = ?2 WHERE grupo = ?3").bind(r.id, cerrado, r.grupo)
      : env.DB.prepare("UPDATE resultados SET resultado = ?1, cerrado = ?2 WHERE grupo = ?3").bind(valor, cerrado, r.grupo),
    env.DB.prepare("UPDATE solicitudes SET estado = ? WHERE id = ? AND estado <> 'incompleta'").bind(valor === "pendiente" ? "nueva" : "hecha", r.ref || ""),
    // Con el contrato queda el reparto de la comisión que había ese día. Si se deshace, se borra
    env.DB.prepare("UPDATE resultados SET reparto = CASE resultado WHEN 'contratado' THEN coalesce(reparto, ?) END WHERE grupo = ?").bind(reparto, r.grupo),
  ]);
}
export async function marcaSolicitud(env, ref, valor, conEstudio = true) {
  const r = ref && await env.DB.prepare("SELECT id, ref, grupo FROM resultados WHERE ref = ?").bind(ref).first();
  if (r) await marca(env, r, valor, conEstudio);
}
// Al terminar un contrato pedido desde un estudio, el estudio pasa a llevarlo. La solicitud de la que salió ya está atendida: cuenta el contrato
export async function enlazaEstudio(env, s) {
  const { copia } = JSON.parse(s.datos), hoy = hoyES(), antes = (await env.DB.prepare("SELECT json_extract(datos, '$.campos.solicitud') id FROM comparativas WHERE id = ?").bind(copia).first())?.id;
  await anotaSolicitud(env, s);
  await env.DB.batch([
    ...antes && antes !== s.id ? [env.DB.prepare("UPDATE resultados SET resultado = 'excluido', cerrado = ? WHERE ref = ? AND EXISTS (SELECT 1 FROM solicitudes WHERE id = ? AND canal IS ?)").bind(hoy, antes, antes, s.canal), env.DB.prepare("UPDATE solicitudes SET estado = 'hecha' WHERE id = ? AND estado = 'nueva' AND canal IS ?").bind(antes, s.canal)] : [],
    env.DB.prepare("UPDATE comparativas SET datos = json_set(datos, '$.campos.solicitud', ?) WHERE id = ?").bind(s.id, copia),
  ]);
}
export const resultadoDe = (env, ref) => env.DB.prepare("SELECT id, resultado FROM resultados WHERE ref = ?").bind(ref).first();
const LETRA = { firma: "am", contratado: "ve", perdido: "gr", excluido: "gr", pendiente: "gr" };
export const etResultado = r => et(RESULTADO[r], LETRA[r]);
// vuelve: "solicitud", o "marcar" y "clientes" con los filtros de la lista detrás de una interrogación
export const botones = (r, vuelve, corto = false) => {
  const b = (v, t, c = "") => `<button name="r" value="${v}" class="${c}">${t}</button>`;
  return `<form method="post" action="/panel/analisis/marcar" class="mar"><input type="hidden" name="id" value="${esc(r.id)}"><input type="hidden" name="vuelve" value="${esc(vuelve)}">${r.resultado === "pendiente" ? b("firma", corto ? "A firma" : "Enviado a firma", "g") + b("contratado", "Contratado") + b("perdido", "Perdido", "g") + b("excluido", "No cuenta", "g") : r.resultado === "firma" ? (corto ? "" : etResultado("firma")) + b("contratado", corto ? "Contratado" : "Ya ha contratado") + b("perdido", "Perdido", "g") + (corto ? "" : b("pendiente", "Deshacer", "g")) : (corto ? "" : etResultado(r.resultado)) + b("pendiente", "Deshacer", "g")}</form>`;
};

const ENERGIA = { luz: "Luz", luz3: "Luz 3.0TD", luz6: "Luz 6.1TD", gas: "Gas", varios: "Varios suministros" }, CLASE = { contrato: "Pidió contrato", llamada: "Pidió llamada", negocio: "Pidió estudio en la web", estudio: "Estudio del panel" };
const dia = d => d.split("-").reverse().join("/"), nf = (n, d = 0) => n.toLocaleString("es-ES", { maximumFractionDigits: d, useGrouping: "always" }), num = (n, uno, varios) => `${nf(n)} ${n === 1 ? uno : varios}`;

async function paginaMarcar(req, env, url, y) {
  if (req.method === "POST") {
    const f = await req.formData(), r = await env.DB.prepare(`SELECT id, ref, grupo FROM resultados WHERE id = ? AND ${suyo(y, "canal")}`).bind(String(f.get("id")), y.v).first(), v = String(f.get("r"));
    if (!r || !Object.hasOwn(RESULTADO, v)) return pagina("No existe", "<h1>Ya no está en la lista</h1><p><a href='/panel/analisis/marcar'>Volver</a></p>", 404);
    await marca(env, r, v);
    const [ir, filtro] = String(f.get("vuelve")).split("?");
    return new Response(null, { status: 303, headers: { location: ir === "solicitud" && r.ref ? `/panel/${r.ref}` : vuelta(ir === "clientes" ? "/panel/clientes" : "/panel/analisis/marcar", filtro) } });
  }
  const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "r.canal"), f = { ver: uno(v("ver"), ["firma", "cerrados"]), q: v("q").trim().slice(0, 100), clase: uno(v("clase"), Object.keys(CLASE)), de: de.de };
  const estado = "CASE r.resultado WHEN 'pendiente' THEN '' WHEN 'firma' THEN 'firma' ELSE 'cerrados' END", donde = `FROM resultados r LEFT JOIN comparativas c ON r.clase = 'estudio' AND c.id = r.ref LEFT JOIN solicitudes s ON r.clase <> 'estudio' AND s.id = r.ref
    WHERE (r.resultado IN ('pendiente', 'firma') OR r.cerrado >= ?) AND ${suyo(y, "r.canal")} AND ${de.sql} AND ? IN ('', r.clase) AND ${contiene("lower(r.oferta) || ' ' || coalesce(c.busca, s.busca, '')")}`, datos = [sumaMeses(hoyES(), -1), y.v, de.v, f.clase, palabras(f.q)];
  const n = { "": 0, firma: 0, cerrados: 0, ...Object.fromEntries((await env.DB.prepare(`SELECT ${estado} e, count(*) n ${donde} GROUP BY 1`).bind(...datos).all()).results.map(r => [r.e, r.n])) }, h = hoja(n[f.ver], v("p"));
  const { results: l } = await env.DB.prepare(`SELECT r.*, json_extract(c.datos, '$.nombre') AS cliente, coalesce(json_extract(s.datos, '$.nombre'), json_extract(s.datos, '$.titular.nombre'), json_extract(s.datos, '$.correo')) AS persona ${donde} AND ${estado} = ? ORDER BY coalesce(r.cerrado, r.dia) DESC, r.dia DESC, r.id LIMIT ? OFFSET ?`).bind(...datos, f.ver, h.por, h.salta).all();
  const aqui = `marcar?${filtros({ ...f, p: h.p > 1 ? h.p : "" })}`, gente = opcionesDe(y), filtra = f.q || f.clase || f.de;
  const fila = r => { const quien = r.cliente || r.persona, u = r.ref ? r.clase === "estudio" ? `/panel/estudio#abre=${r.ref}` : `/panel/${r.ref}` : ""; return filaDe({ c: u ? "" : "sin", u, nombre: quien ? esc(quien) : "Datos ya borrados", sub: `${CLASE[r.clase]} el ${dia(r.dia)}${deQuien(y, r.canal) ? `. ${esc(deQuien(y, r.canal))}` : ""}`, medio: `${esc(r.oferta) || "Sin oferta elegida"}${r.ahorro ? `<small>Unos ${nf(r.ahorro)} € menos al año</small>` : ""}`,
    lado: `${et(r.energia === "gas" ? "Gas" : ENERGIA[r.energia] || "Sin decir", r.energia === "gas" ? "gas" : r.energia && "luz")} ${r.ambito === "negocio" ? et("Negocio") : ""} ${r.modo === "prueba" ? et("Prueba", "gr") : ""} ${f.ver === "cerrados" ? etResultado(r.resultado) : ""}`, bs: botones(r, aqui, true) }); };
  return pagina("Marcar contratos", `<style>.fx{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,150px) 412px}.fx.sin>div:first-child>a{color:#4a6458;pointer-events:none}@media(max-width:1000px){.fx{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.fx .bs{grid-column:1/-1}}@media(max-width:560px){.fx{grid-template-columns:minmax(0,1fr)}}</style>${y.jefe ? `<a class="vo" href="/panel/analisis">‹ Análisis</a>` : ""}<h1>¿En qué acabó cada uno?</h1><p class="s" style="max-width:75ch;margin:-8px 0 20px">Si un cliente tenía varios estudios, basta con marcar el bueno. «No cuenta» es para pruebas y repetidos.</p>
${cabecera("/panel/analisis/marcar", f, "Nombre, teléfono, tarifa…", ["ver", [["", "Sin marcar", n[""]], ["firma", "Enviados a firma", n.firma], ["cerrados", "Cerrados este último mes", n.cerrados]]], [["clase", "De dónde viene", [["", "Todos"], ...Object.entries(CLASE)]], ...gente.length ? [["de", "De quién", gente]] : []])}
${l.length ? `<ul class="fs">${l.map(fila).join("")}</ul>${pie("/panel/analisis/marcar", f, h, n[f.ver])}` : filtra ? vacio("Ninguno coincide", "Prueba con otra palabra o quita algún filtro.") : vacio(f.ver ? "Todavía no hay ninguno" : "Está todo marcado")}
<p class="s" style="margin-top:28px;max-width:80ch">El nombre desaparece cuando se borran sus datos: a los ${DIAS_COMPARATIVA} días en los estudios (${DIAS_CONTRATADO} si contrató) y a los ${Number(env.DIAS)} en las solicitudes. Después lo puedes seguir marcando por la fecha, la oferta y el ahorro.</p>`);
}

// ---------- Cuentas ----------
// medidas: [{ evento, ambito, energia, detalle, origen, dispositivo, n }]. dias: [{ dia, evento, n }]. res: filas de resultados
export function resume({ medidas, res }, ambito = "") {
  const pasa = x => !ambito || !x.ambito || x.ambito === ambito;
  const cuenta = (evento, f = () => true) => medidas.reduce((s, x) => s + (x.evento === evento && pasa(x) && f(x) ? x.n : 0), 0);
  const filas = res.filter(r => r.resultado !== "excluido" && (!ambito || r.ambito === ambito)), web = filas.filter(r => r.clase !== "estudio" && r.origen !== "tuya"), estudios = filas.filter(r => r.clase === "estudio");
  return { cuenta, web, estudios, filas };
}
// Cada cliente cuenta una vez, aunque tenga varios estudios
export function conversion(filas) {
  const g = new Map(); for (const r of filas) { const a = g.get(r.grupo); g.set(r.grupo, ["contratado", "firma", "pendiente"].find(x => a === x || r.resultado === x) || "perdido"); }
  const v = [...g.values()]; return { total: v.length, si: v.filter(x => x === "contratado").length, firma: v.filter(x => x === "firma").length, pendientes: v.filter(x => x === "pendiente").length, contratos: filas.reduce((s, r) => s + (r.resultado === "contratado" ? r.contratos || 1 : 0), 0) }; // con varios suministros, un cliente son varios contratos
}
const pct = (a, b) => b >= MINIMO ? `${nf(a / b * 100, a / b < .1 ? 1 : 0)} %` : "";

// ---------- Página ----------
const ESTILO = `<style>
form.fil{display:flex;flex-wrap:wrap;gap:10px;margin:0}main nav.fil{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}main nav.fil a{display:flex;align-items:center;padding:8px 14px;min-height:42px;border-radius:9px;background:#e3fbee;text-decoration:none;color:#052a1b}main nav.fil a[aria-current]{background:#06402a;color:#fff}
form.fil{align-items:end;margin:14px 0 0}form.fil label{flex:0 1 170px}.ap{margin-top:22px;border:1.5px solid #cfe0d7;border-radius:20px;padding:26px 28px;scroll-margin-top:12px}.ap>h2{margin:0 0 16px;font-size:25px}@media(max-width:620px){.ap{padding:20px 16px}}.ind{display:flex;flex-wrap:wrap;gap:6px 18px;margin:0 0 4px;font-size:15px}.ind a{color:#087a45;font-weight:600;padding:4px 0}.fl{display:flex;flex-wrap:wrap;gap:6px 26px;align-items:center;margin-bottom:18px}main .fl nav.fil{margin:0}.ap>h2+.s{margin-top:-12px}.tabla+.tabla{margin-top:28px}.ap>.s{margin:0 0 16px;max-width:68ch}.tabla{overflow-x:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:11px 14px 11px 0;border-top:1px solid #cfe0d7;vertical-align:top}thead th{border:0;font-size:14px;color:#4a6458;font-weight:600}td.n,th.n{text-align:right;padding-right:0;padding-left:14px}tbody th{font-weight:600}
.cv{display:block;font:700 26px/1.1 Gabarito,sans-serif}.cv+.s{display:block;margin-top:3px}.emb{display:grid;gap:12px;margin:0;padding:0}.emb li{display:grid;grid-template-columns:minmax(0,210px) minmax(0,1fr) 190px;gap:4px 16px;align-items:center}.emb .v{height:22px;border-radius:0 4px 4px 0;background:#0a9a57;min-width:2px;display:block}.emb .v.c{background:#06402a}.emb b{font-variant-numeric:tabular-nums}.emb .s{font-size:14px}
.dos{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:34px 48px}.dos h3{font:700 19px/1.2 Gabarito,sans-serif;margin:0 0 12px}.dos .emb li{grid-template-columns:minmax(0,130px) minmax(0,1fr) 92px}.col{display:flex;align-items:end;gap:2px;height:130px;border-bottom:1px solid #789186}.col>i{position:relative;flex:1 1 0;max-width:24px;min-width:2px;height:100%;display:flex;align-items:end}.col>i>i{display:block;width:100%;background:#0a9a57;border-radius:4px 4px 0 0}.col>i:hover>i{background:#06402a}.col>i:hover::after{content:attr(data-t);position:absolute;bottom:100%;left:50%;transform:translateX(-50%);background:#052a1b;color:#fff;font:600 13px/1.3 Figtree,sans-serif;padding:6px 9px;border-radius:7px;white-space:nowrap;z-index:2}.col>i:first-child:hover::after,.col>i:nth-child(-n+5):hover::after{left:0;transform:none}.col>i:nth-last-child(-n+5):hover::after{left:auto;right:0;transform:none}.eje{display:flex;justify-content:space-between;font-size:13px;color:#4a6458;margin-top:5px}
details{margin-top:14px}summary{cursor:pointer;font-weight:600;padding:8px 0}.falta{display:flex;flex-wrap:wrap;gap:10px 20px;align-items:center;justify-content:space-between;background:#ffe27a;border-radius:14px;padding:14px 18px;margin:0 0 20px}.falta .bt{margin:0;background:#052a1b;color:#fff}
@media(max-width:620px){.emb li,.dos .emb li{grid-template-columns:minmax(0,1fr) auto}.emb li .v0{grid-column:1/-1;grid-row:2}th,td{padding-right:8px}td.n,th.n{padding-left:8px}thead th{font-size:13px}.cv{font-size:22px}}</style>`;
const PERIODOS = { 7: "7 días", 30: "30 días", 90: "90 días", mes: "Este mes", todo: "Todo" }, ES_DIA = /^\d{4}-\d\d-\d\d$/;
const masDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
function periodo(q, hoy) {
  const a = q.get("desde"), b = q.get("hasta"), bien = x => ES_DIA.test(x || "") && !Number.isNaN(Date.parse(x));
  if (bien(a) && bien(b) && a <= b) return { p: "", desde: a, hasta: b < hoy ? b : hoy < a ? a : hoy };
  const p = Object.hasOwn(PERIODOS, q.get("p")) ? q.get("p") : "30";
  return { p, hasta: hoy, desde: p === "todo" ? sumaMeses(hoy, -MESES_GUARDADOS) : p === "mes" ? `${hoy.slice(0, 8)}01` : masDias(hoy, 1 - Number(p)) };
}

export async function lee(env, modo, { desde, hasta }) {
  const entre = "dia BETWEEN ?2 AND ?3";
  const [m, d, r] = await env.DB.batch([
    env.DB.prepare(`SELECT evento, ambito, energia, detalle, origen, dispositivo, sum(n) n FROM medidas WHERE modo = ?1 AND ${entre} GROUP BY 1, 2, 3, 4, 5, 6`).bind(modo, desde, hasta),
    env.DB.prepare(`SELECT dia, evento, ambito, sum(n) n FROM medidas WHERE modo = ?1 AND ${entre} AND evento IN ('visita', 'compara') GROUP BY 1, 2, 3`).bind(modo, desde, hasta),
    env.DB.prepare(`SELECT clase, dia, ambito, energia, compania, oferta, origen, comparo, ahorro, grupo, resultado, contratos FROM resultados WHERE (clase = 'estudio' OR modo = ?1) AND ${entre} ORDER BY dia DESC LIMIT 20000`).bind(modo, desde, hasta),
  ]);
  return { medidas: m.results, dias: d.results, res: r.results };
}

const barras = l => { const m = Math.max(1, ...l.map(x => x.n)); return `<ul class="emb">${l.map(x => `<li><span>${x.t}</span><span class="v0"><i class="v ${x.c || ""}" style="width:${x.n / m * 100}%"></i></span><span><b>${nf(x.n)}</b>${x.s ? ` <span class="s">${x.s}</span>` : ""}</span></li>`).join("")}</ul>`; };
const tabla = (cab, filas) => `<div class="tabla"><table><thead><tr>${cab.map((c, i) => `<th scope="col"${i ? ' class="n"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>${filas.map(f => `<tr>${f.map((c, i) => i ? `<td class="n">${typeof c === "number" ? nf(c) : c}</td>` : `<th scope="row">${c}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const PARTES = [["contrato", "Contratos"], ["camino", "El camino"], ["evolucion", "Evolución"], ["origen", "De dónde vienen"], ["abandonos", "Abandonos"], ["ofertas", "Ofertas"], ["estudios", "Estudios"]];
const seccion = (id, t, s, c) => `<section class="ap" id="${id}"><h2>${t}</h2>${s ? `<p class="s">${s}</p>` : ""}${c}</section>`, sin = t => `<p>${t}</p>`;

function evolucion(dias, { desde, hasta }, ambito) {
  const uso = dias.filter(x => x.evento === "visita" || !ambito || x.ambito === ambito); if (!uso.length) return sin("Todavía no hay visitas en estas fechas.");
  const primero = uso.reduce((a, x) => x.dia < a ? x.dia : a, hasta), ini = primero > desde && (Date.parse(hasta) - Date.parse(desde)) / 864e5 > 92 ? primero : desde, largo = Math.round((Date.parse(hasta) - Date.parse(ini)) / 864e5) + 1;
  const paso = largo <= 31 ? "dia" : largo <= 185 ? "semana" : "mes", tramos = [];
  if (paso === "mes") for (let d = `${ini.slice(0, 8)}01`; d <= hasta; d = sumaMeses(d, 1)) tramos.push([d, masDias(sumaMeses(d, 1), -1)]);
  else for (let d = ini, n = paso === "dia" ? 1 : 7; d <= hasta; d = masDias(d, n)) tramos.push([d, masDias(d, n - 1)]);
  const corto = d => `${d.slice(8)}/${d.slice(5, 7)}`, rot = ([a, b]) => paso === "dia" ? corto(a) : paso === "mes" ? `${a.slice(5, 7)}/${a.slice(0, 4)}` : `${corto(a)} a ${corto(b > hasta ? hasta : b)}`;
  const serie = e => tramos.map(([a, b]) => uso.reduce((s, x) => s + (x.evento === e && x.dia >= a && x.dia <= b ? x.n : 0), 0)), V = serie("visita"), C = serie("compara");
  const dib = (t, l) => { const m = Math.max(1, ...l); return `<div><h3>${t}: ${nf(l.reduce((a, b) => a + b, 0))}</h3><div class="col" role="img" aria-label="${t} por ${paso === "dia" ? "día" : paso}. Máximo ${nf(m)}.">${l.map((n, i) => `<i data-t="${rot(tramos[i])}: ${nf(n)}"><i style="height:${n / m * 100}%"></i></i>`).join("")}</div><div class="eje"><span>${rot(tramos[0])}</span><span>máximo ${nf(Math.max(...l))}</span><span>${rot(tramos.at(-1))}</span></div></div>`; };
  return `<div class="dos">${dib("Visitas", V)}${dib("Comparativas", C)}</div><details><summary>Ver en tabla</summary>${tabla([paso === "dia" ? "Día" : paso === "mes" ? "Mes" : "Semana", "Visitas", "Comparativas"], tramos.map((t, i) => [rot(t), V[i], C[i]]).reverse())}</details>`;
}

function cuerpo(datos, ambito, per) {
  const { cuenta, web, estudios } = resume(datos, ambito), H = resume(datos, "hogar"), N = resume(datos, "negocio");
  // Conversiones
  const celda = (filas, base) => { const c = conversion(filas), t = base ?? c.total, p = pct(c.si, t); if (!t) return `<span class="s">Sin datos</span>`; return `<span class="cv">${p || `${nf(c.si)} de ${nf(t)}`}</span><span class="s">${p ? `${nf(c.si)} de ${nf(t)}. ` : ""}${[c.firma && `${nf(c.firma)} en firma`, c.pendientes && `${nf(c.pendientes)} sin marcar`].filter(Boolean).join(", ") || (p ? "" : "Pocos datos para un %")}</span>`; };
  const de = (R, c) => R.web.filter(r => r.clase === c), comp = R => R.web.filter(r => r.comparo);
  const que = [["De comparar su factura a contrato", R => celda(comp(R), R.cuenta("compara"))], ["De enviar sus datos a contrato", R => celda(de(R, "contrato"))], ["De pedir una llamada a contrato", R => celda(de(R, "llamada"))], ["De pedir un estudio en la web a contrato", R => R === H ? `<span class="s">Solo negocios</span>` : celda(de(R, "negocio"))], ["De estudio del panel a contrato", R => celda(R.estudios)]];
  const conv = tabla(["", ...ambito !== "negocio" ? ["Hogar"] : [], ...ambito !== "hogar" ? ["Negocio"] : []], que.map(([t, f]) => [t, ...ambito !== "negocio" ? [f(H)] : [], ...ambito !== "hogar" ? [f(N)] : []]));
  // Embudo
  const env = comp({ web }), v = [["Visitas", cuenta("visita")], ["Empiezan a rellenar su factura", cuenta("empieza")], ["Comparan", cuenta("compara")], ["Pulsan una oferta", cuenta("interes")], ["Envían una solicitud", env.length], ["Contratan", conversion(env).si]];
  const emb = v[0][1] || v[2][1] ? barras(v.map(([t, n], i) => ({ t, n, c: i === 5 ? "c" : "", s: i && pct(n, v[i - 1][1]) ? `${pct(n, v[i - 1][1])} de los anteriores` : "" }))) : sin("Todavía no hay visitas en estas fechas.");
  const ah = cuenta("resultado", x => x.detalle === "ahorra"), no = cuenta("resultado", x => x.detalle === "no-ahorra"), directas = web.length - env.length;
  const notas = [ah + no ? `Comparativas con ahorro: ${nf(ah)}. Sin ahorro, porque ya tenían mejor precio: ${nf(no)}.` : "", directas ? `Además, ${num(directas, "solicitud llegó", "solicitudes llegaron")} sin comparar antes en esa visita.` : "", cuenta("ejemplo") ? `${num(cuenta("ejemplo"), "visita probó", "visitas probaron")} «Usar un ejemplo», que no cuenta como comparativa.` : ""].filter(Boolean);
  // Origen y dispositivo
  const suma = (e, f) => cuenta(e, f), ors = DEL_VISITANTE.map(o => { const w = web.filter(r => r.origen === o); return [ORIGENES[o], suma("visita", x => x.origen === o), suma("compara", x => x.origen === o), w.length, conversion(w).si]; }).filter(f => f.slice(1).some(Boolean)).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  const disp = ["movil", "ordenador"].map(d => [d === "movil" ? "Móvil o tableta" : "Ordenador", suma("visita", x => x.dispositivo === d), suma("compara", x => x.dispositivo === d), suma("comparte", x => x.dispositivo === d)]);
  // Abandonos
  const grupos = [["hogar", "luz", "Factura de luz, hogar"], ["hogar", "gas", "Factura de gas, hogar"], ["negocio", "luz", "Factura de luz 2.0TD, negocio"], ["negocio", "luz3", "Factura de luz 3.0TD, negocio"]].filter(([a]) => !ambito || a === ambito);
  const pasos = (l, n) => barras(l.map(p => ({ t: NOMBRE_PASO[p], n: n(p) })).filter(x => x.n)), ab = [];
  for (const [a, k, t] of grupos) { const n = p => cuenta("campo", x => x.ambito === a && x.energia === k && x.detalle === p); if (n("empieza")) ab.push(`<div><h3>${t}</h3>${pasos(CAMPOS, n)}</div>`); }
  if (!ambito) for (const [f, clase] of [["contrato", "contrato"], ["llamada", "llamada"], ["estudio", "negocio"]]) { const n = p => p === "env" ? web.filter(r => r.clase === clase).length : cuenta("paso", x => x.detalle === `${f}:${p}`); if (n("empieza")) ab.push(`<div><h3>${FORMULARIO[f]}</h3>${barras([...PASOS[f].map(p => ({ t: NOMBRE_PASO[p], n: n(p) })).filter(x => x.n), { t: "Lo envían", n: n("env"), c: "c" }])}</div>`); }
  const agrupa = (e, f = () => true) => { const m = new Map(); for (const x of datos.medidas) if (x.evento === e && (!ambito || !x.ambito || x.ambito === ambito) && f(x)) m.set(x.detalle, (m.get(x.detalle) || 0) + x.n); return [...m].sort((a, b) => b[1] - a[1]); };
  const errores = agrupa("error").slice(0, 8).map(([d, n]) => { const [f, p] = d.split(":"); return [`${FORMULARIO[f]}: ${(NOMBRE_PASO[p] || p).toLowerCase()}`, n]; });
  // Ofertas de la web
  const of = new Map(), pon = (n, k, x) => { if (!n) return; const o = of.get(n) || { comparar: 0, contrato: 0, llamada: 0, estudio: 0, compartir: 0, sol: 0, si: 0 }; o[k] += x; of.set(n, o); };
  for (const [d, n] of agrupa("pulsa")) { const i = d.indexOf(":"); pon(d.slice(i + 1), d.slice(0, i), n); }
  for (const r of web) { pon(r.oferta, "sol", 1); if (r.resultado === "contratado") pon(r.oferta, "si", 1); }
  const ofs = [...of].map(([n, o]) => [esc(n), o.comparar, o.contrato, o.llamada + o.estudio, o.compartir, o.sol, o.si]).sort((a, b) => b[5] - a[5] || b[2] + b[3] - a[2] - a[3]).slice(0, 30);
  // Estudios
  const ce = conversion(estudios), media = l => { const c = l.filter(r => r.ahorro > 0); return c.length ? `${nf(Math.round(c.reduce((s, r) => s + r.ahorro, 0) / c.length / 10) * 10)} €` : ""; };
  const por = k => { const m = new Map(); for (const r of estudios) { const n = r[k] || "Sin nombre"; m.set(n, [...m.get(n) || [], r]); } return [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 30).map(([n, l]) => [esc(n), l.length, media(l), l.filter(r => r.resultado === "contratado").length, l.filter(r => r.resultado === "firma").length, l.filter(r => r.resultado === "perdido").length, l.filter(r => r.resultado === "pendiente").length]); };
  const cabE = p => [p, "Estudios", "Ahorro medio al año", "Contratados", "En firma", "Perdidos", "Sin marcar"];
  const tipos = [["hogar", "Hogar"], ["negocio", "Negocio"]].filter(([a]) => !ambito || a === ambito).map(([a, t]) => { const l = estudios.filter(r => r.ambito === a), c = conversion(l); return [t, l.length, c.total, media(l), c.contratos]; }).filter(f => f[1]);
  const cw = conversion(web), arriba = cifras([[nf(cuenta("visita")), "visitas a la web"], [nf(cuenta("compara")), "facturas comparadas"], [nf(web.length), "solicitudes de la web"], [nf(cw.si), "contratos de la web"], [nf(ce.contratos), "contratos de estudios"], ...cw.firma + ce.firma ? [[nf(cw.firma + ce.firma), "en firma ahora"]] : []]);
  return `${arriba}<nav class="ind" aria-label="Partes de esta página">${PARTES.map(([i, t]) => `<a href="#${i}">${t}</a>`).join("")}</nav>
${seccion("contrato", "¿Cuántos acaban en contrato?", `Cuenta lo que tú marcas. Un cliente sin marcar todavía no suma como contrato. El porcentaje aparece a partir de ${MINIMO} casos.`, conv)}
${seccion("camino", "El camino en la web", ambito ? "Las visitas son de todos: no se sabe si son de hogar o de negocio hasta que empiezan a rellenar." : "", emb + (notas.length ? `<p class="s" style="margin-top:16px">${notas.join(" ")}</p>` : ""))}
${seccion("evolucion", "Evolución", "", evolucion(datos.dias, per, ambito))}
${seccion("origen", "De dónde vienen", "Para saber qué red funciona, pon en cada perfil el enlace con su nombre: yosiahorro.com/?de=instagram, ?de=whatsapp, ?de=tiktok, ?de=qr. Sin eso, muchas visitas salen como directas.", ors.length ? tabla(["Origen", "Visitas", "Comparan", "Solicitudes", "Contratos"], ors) + tabla(["Dispositivo", "Visitas", "Comparan", "Comparten"], disp) : sin("Todavía no hay visitas en estas fechas."))}
${seccion("abandonos", "Dónde abandonan", "Cuántas personas rellenan cada dato. Donde la barra cae de golpe es donde se van.", ab.length ? `<div class="dos">${ab.join("")}</div>${errores.length ? `<h3 style="margin-top:28px">Datos que más se rechazan al enviar</h3>${tabla(["Dato", "Veces"], errores)}` : ""}` : sin("Todavía no ha empezado nadie a rellenar."))}
${seccion("ofertas", "Qué ofertas interesan", "Los clics son de personas que han visto la oferta en la comparativa, en destacadas o en la oferta del mes.", (ofs.length ? tabla(["Oferta", "Comparar", "Contrato", "Llamada o estudio", "Compartir", "Solicitudes", "Contratos"], ofs) : sin("Todavía no se ha pulsado ninguna.")) + (cuenta("comparte") ? `<p class="s" style="margin-top:14px">Veces que se han compartido: ${agrupa("comparte").map(([d, n]) => `${nf(n)} por ${{ whatsapp: "WhatsApp", enlace: "enlace copiado", imagen: "imagen" }[d]}`).join(", ")}. ${num(cuenta("visita", x => x.origen === "compartida"), "visita llegó", "visitas llegaron")} por una oferta compartida.</p>` : ""))}
${seccion("estudios", "Estudios del panel", "Los que tú y tu equipo descargáis o compartís. Los de ejemplo no cuentan, ni los que borras a mano sin marcar.", estudios.length ? `<p>${num(estudios.length, "estudio", "estudios")} para ${num(ce.total, "cliente", "clientes")}, con un ahorro medio de ${media(estudios) || "0 €"} al año.</p>${tabla(["Para", "Estudios", "Clientes", "Ahorro medio al año", "Contratos"], tipos)}<h3 style="margin-top:28px">Por compañía</h3>${tabla(cabE("Compañía"), por("compania"))}<details><summary>Ver por tarifa</summary>${tabla(cabE("Tarifa"), por("oferta"))}</details>` : sin("Todavía no hay estudios en estas fechas."))}
<details class="ap"><summary>Qué cuenta y qué no se puede saber</summary><ul style="list-style:disc;padding-left:20px;max-width:70ch">
<li>No hay cookies de seguimiento ni se guarda quién es cada visita. Si alguien compara hoy y vuelve mañana, son dos visitas, y si pide el contrato mañana sin volver a comparar no suma en «de comparar a contrato». La conversión real es algo mayor.</li>
<li>Los contratos se cuentan en la fecha en que llegó la solicitud o se hizo el estudio, no en la que firmaron.</li>
<li>Un mismo cliente puede pedir algo en la web y tener además un estudio tuyo. Por eso los contratos de la web y los de estudios no se suman.</li>
<li>No cuentan los navegadores desde los que abres este panel, ni los robots conocidos. Quien bloquea estas mediciones tampoco aparece.</li>
<li>Una llamada sin oferta elegida ni comparativa cuenta como hogar.</li><li>Los contadores se guardan ${MESES_GUARDADOS} meses.</li></ul></details>`;
}

// Datos inventados para enseñar cómo se ve la página cuando haya movimiento
function ejemplo(hoy) {
  const medidas = [], dias = [], res = [], m = (evento, n, x = {}) => medidas.push({ evento, ambito: "", energia: "", detalle: "", origen: "directa", dispositivo: "movil", ...x, n });
  for (const [o, v, c] of [["instagram", 420, 96], ["buscador", 260, 88], ["directa", 180, 41], ["whatsapp", 95, 37], ["compartida", 62, 30]]) { m("visita", Math.round(v * .7), { origen: o, detalle: "inicio" }); m("visita", v - Math.round(v * .7), { origen: o, detalle: "inicio", dispositivo: "ordenador" }); m("compara", Math.round(c * .8), { origen: o, ambito: "hogar" }); m("compara", c - Math.round(c * .8), { origen: o, ambito: "negocio", dispositivo: "ordenador" }); }
  m("empieza", 402, { ambito: "hogar" }); m("empieza", 95, { ambito: "negocio" }); m("interes", 104, { ambito: "hogar" }); m("interes", 27, { ambito: "negocio" }); m("resultado", 214, { ambito: "hogar", detalle: "ahorra" }); m("resultado", 20, { ambito: "hogar", detalle: "no-ahorra" }); m("resultado", 51, { ambito: "negocio", detalle: "ahorra" }); m("resultado", 7, { ambito: "negocio", detalle: "no-ahorra" }); m("ejemplo", 73);
  for (const [a, k, l] of [["hogar", "luz", { empieza: 330, potencia: 301, consumo: 214, dias: 208, total: 203, compara: 194 }], ["hogar", "gas", { empieza: 72, fijo: 63, consumo: 55, dias: 52, total: 51, compara: 40 }], ["negocio", "luz3", { empieza: 61, potencia: 52, consumo: 40, dias: 38, total: 37, otros: 33, compara: 32 }]]) for (const p in l) m("campo", l[p], { ambito: a, energia: k, detalle: p });
  for (const [f, l] of [["contrato", { empieza: 81, dni: 57, factura: 51, contacto: 49, iban: 41, firma: 38, aceptar: 38 }], ["llamada", { empieza: 66, nombre: 62, telefono: 58, aceptar: 52 }]]) for (const p in l) m("paso", l[p], { detalle: `${f}:${p}` });
  m("error", 31, { detalle: "comparar:total" }); m("error", 12, { detalle: "contrato:iban" }); m("comparte", 38, { detalle: "whatsapp" }); m("comparte", 11, { detalle: "enlace" });
  ["Compañía A, Tarifa Uno", "Compañía B, Tarifa Dos", "Compañía C, Tarifa Tres"].forEach((o, i) => { const f = [1, .6, .3][i]; for (const [k, n] of [["contrato", 58], ["llamada", 34], ["compartir", 28], ["comparar", 40]]) m("pulsa", Math.round(n * f), { ambito: "hogar", detalle: `${k}:${o}` }); });
  const alta = (clase, ambito, n, si, no, ahorro) => { for (let i = 0; i < n; i++) { const c = "ABC"[i % 3]; res.push({ clase, dia: masDias(hoy, -(i % 28)), ambito, energia: "luz", compania: `Compañía ${c}`, oferta: `Compañía ${c}, Tarifa ${{ A: "Uno", B: "Dos", C: "Tres" }[c]}`, origen: clase === "estudio" ? "panel" : ["instagram", "buscador", "directa", "whatsapp", "compartida"][i % 5], comparo: i % 5 ? 1 : 0, ahorro: ahorro ? ahorro + (i % 7 - 3) * 10 : null, grupo: `${clase}${ambito}${i}`, resultado: i * 7 % n < si ? "contratado" : i * 7 % n < si + no ? "perdido" : i % 4 ? "pendiente" : "firma" }); } };
  alta("contrato", "hogar", 32, 20, 7); alta("contrato", "negocio", 5, 3, 1); alta("llamada", "hogar", 41, 13, 19); alta("llamada", "negocio", 9, 4, 2); alta("negocio", "negocio", 12, 5, 3); alta("estudio", "hogar", 31, 17, 9, 210); alta("estudio", "negocio", 24, 11, 6, 1240);
  for (let i = 0; i < 30; i++) { const b = [20, 31, 26, 38, 44, 29, 35][i % 7] + i % 4 * 3 - (i % 2 ? 4 : 0) + (i ? 0 : 5); dias.push({ dia: masDias(hoy, i - 29), evento: "visita", ambito: "", n: b }, { dia: masDias(hoy, i - 29), evento: "compara", ambito: i % 4 ? "hogar" : "negocio", n: Math.round(b * .287) }); }
  return { medidas, dias, res };
}

export async function panelAnalisis(req, env, url, p, y) {
  if (p[0] === "marcar" && p.length === 1) return paginaMarcar(req, env, url, y);
  if (!y.jefe) return pagina("No existe", "<h1>No existe</h1>", 404); // las cifras de toda la web, solo quien la lleva
  if (p.length || req.method !== "GET") return pagina("No existe", "<h1>No existe</h1><p><a href='/panel/analisis'>Volver</a></p>", 404);
  const q = url.searchParams, hoy = hoyES(), muestra = q.get("ejemplo") === "1", ambito = ["hogar", "negocio"].includes(q.get("a")) ? q.get("a") : "", per = muestra ? { p: "30", desde: masDias(hoy, -29), hasta: hoy } : periodo(q, hoy), modo = ["prueba", "real"].includes(q.get("m")) ? q.get("m") : env.MODO === "real" ? "real" : "prueba";
  const datos = muestra ? ejemplo(hoy) : await lee(env, modo, per), pend = muestra ? 0 : (await env.DB.prepare("SELECT count(DISTINCT grupo) n FROM resultados WHERE resultado = 'pendiente' AND (clase = 'estudio' OR modo = ?)").bind(modo).first()).n;
  const ir = x => { const s = new URLSearchParams(per.p ? { p: per.p } : { desde: per.desde, hasta: per.hasta }); if (ambito) s.set("a", ambito); if (muestra) s.set("ejemplo", "1"); if (q.get("m")) s.set("m", modo); for (const k in x) { if (k === "p") { s.delete("desde"); s.delete("hasta"); } x[k] ? s.set(k, x[k]) : s.delete(k); } return `/panel/analisis?${esc(s)}`; };
  const enlace = (x, t, ya) => `<a href="${ir(x)}"${ya ? ' aria-current="true"' : ""}>${t}</a>`;
  const arriba = `<div class="fl">${muestra ? "" : `<nav class="fil" aria-label="Fechas">${Object.entries(PERIODOS).map(([k, t]) => enlace({ p: k }, t, per.p === k)).join("")}</nav>`}<nav class="fil" aria-label="Para quién">${[["", "Hogar y negocio"], ["hogar", "Solo hogar"], ["negocio", "Solo negocio"]].map(([k, t]) => enlace({ a: k }, t, ambito === k)).join("")}</nav></div>${muestra ? "" : `<details${per.p ? "" : " open"} style="margin:-12px 0 18px"><summary>Elegir fechas</summary><form class="fil" action="/panel/analisis"><label>Desde<input type="date" name="desde" value="${per.desde}" required></label><label>Hasta<input type="date" name="hasta" value="${per.hasta}" required></label>${ambito ? `<input type="hidden" name="a" value="${ambito}">` : ""}${q.get("m") ? `<input type="hidden" name="m" value="${modo}">` : ""}<button>Ver</button></form></details>`}`;
  const aviso = muestra ? `<p class="av"><b>Datos inventados</b> para ver cómo quedará la página. <a href="/panel/analisis">Ver tus datos</a></p>` : modo === "prueba" ? `<p class="av">${env.MODO === "real" ? `Estás viendo la fase de prueba. <a href="/panel/analisis">Ver los datos reales</a>` : `La web está en fase de prueba. Al abrirla, estas cifras empiezan de cero, menos tus estudios. <a href="/panel/analisis?ejemplo=1">Ver un ejemplo con datos inventados</a>`}</p>` : "";
  return pagina("Análisis", `${ESTILO}<h1>Análisis</h1>${aviso}${arriba}${pend ? `<div class="falta"><span><b>${num(pend, "cliente", "clientes")} sin marcar.</b> Di en qué acabaron para que las conversiones salgan bien.</span><a class="bt" href="/panel/analisis/marcar">Marcar</a></div>` : ""}${cuerpo(datos, ambito, per)}`);
}
