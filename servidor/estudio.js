// Estudio personalizado, solo en el panel. El cálculo y el PDF se hacen en el navegador.
// En la tabla ajustes se guardan los logotipos y las ofertas escritas a mano. En comparativas, los estudios hechos, durante 7 días, o 30 desde el contrato si el cliente contrata.
import { anotaEstudio, marcaSolicitud, quitaEstudio, RESULTADO, resultadoDe } from "./analisis.js";
import { deQuien, filtroDe, opcionesDe, orden, parteDe, suyo } from "./equipo.js";
import { conservaEstudios } from "./clientes.js";
import { hoyES } from "./correo.js";
import { contiene, hoja, palabras, uno } from "./lista.js";
export const DIAS_COMPARATIVA = 7, DIAS_CONTRATADO = 30;
const MAX = 400000, CLAVE = /^[a-z0-9-]{1,80}$/;
const cab = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" };
const json = (o, status = 200) => Response.json(o, { status, headers: cab });

async function logos(req, env, p, y) {
  if (p.length === 1 && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT clave, valor FROM ajustes WHERE clave LIKE 'logo:%'").all();
    return json(Object.fromEntries(results.map(r => [r.clave.slice(5), r.valor])));
  }
  if (!y.jefe) return json({ error: "Los logotipos los cambia quien lleva la web." }, 403); // son los mismos para todos
  if (p.length !== 2 || !CLAVE.test(p[1])) return json({ error: "Compañía no válida." }, 400);
  if (req.method === "DELETE") { await env.DB.prepare("DELETE FROM ajustes WHERE clave = ?").bind(`logo:${p[1]}`).run(); return json({ ok: true }); }
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  if (!(Number(req.headers.get("content-length")) <= MAX)) return json({ error: "El logotipo pesa demasiado." }, 413);
  const v = await req.text();
  if (v.length > MAX || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(v)) return json({ error: "El logotipo no es válido." }, 415);
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(`logo:${p[1]}`, v).run();
  return json({ ok: true });
}

const TIPOS = ["hogar-luz", "hogar-gas", "negocio-luz2", "negocio-luz3", "negocio-luz6", "negocio-gas"];
const texto = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max, numero = (v, max) => typeof v === "number" && v >= 0 && v <= max, lista = (v, ns) => Array.isArray(v) && ns.includes(v.length) && v.every(x => numero(x, 2));
function ofertaValida(o) {
  if (!o || !TIPOS.includes(o.tipo) || !texto(o.compania, 40) || !texto(o.tarifa, 50) || !texto(o.factura, 40) || !numero(o.duracion, 60) || !numero(o.permanencia, 60) || !/^\d{4}-\d\d-\d\d$/.test(o.guardada)) return null;
  const base = { tipo: o.tipo, compania: o.compania.trim(), tarifa: o.tarifa.trim(), factura: o.factura, duracion: o.duracion, permanencia: o.permanencia, guardada: o.guardada };
  if (o.tipo.endsWith("gas")) return numero(o.fijo, 5000) && numero(o.consumo, 2) && (o.peaje === undefined || /^RL\.[1-5]$/.test(o.peaje)) ? { ...base, ...o.peaje && { peaje: o.peaje }, fijo: o.fijo, consumo: o.consumo } : null;
  const seis = /luz[36]$/.test(o.tipo); return lista(o.potencia, [seis ? 6 : 2]) && lista(o.consumo, seis ? [6] : [1, 3]) ? { ...base, potencia: o.potencia, consumo: o.consumo } : null;
}
// Las de quien lleva la web las ven todos (oferta:<id>). Las de un canal, solo él (oferta@<canal>:<id>)
async function ofertas(req, env, p, y) {
  const pre = y.id ? `oferta@${y.id}:` : "oferta:";
  if (p.length === 1 && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT clave, valor FROM ajustes WHERE clave LIKE 'oferta:%' OR (? <> '' AND instr(clave, ?1) = 1) ORDER BY clave LIKE 'oferta:%' DESC").bind(y.id ? pre : "").all();
    // Con el mismo nombre, vale la propia
    return json([...new Map(results.map(r => { const id = r.clave.slice(r.clave.indexOf(":") + 1), mia = r.clave.startsWith(pre); return [id, { ...JSON.parse(r.valor), id, ...mia ? {} : { ajena: true } }]; })).values()]);
  }
  if (p.length !== 2 || !/^[a-z0-9-]{1,130}$/.test(p[1])) return json({ error: "Oferta no válida." }, 400);
  if (req.method === "DELETE") { await env.DB.prepare("DELETE FROM ajustes WHERE clave = ?").bind(`${pre}${p[1]}`).run(); return json({ ok: true }); }
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  if (!(Number(req.headers.get("content-length")) <= 4000)) return json({ error: "Oferta no válida." }, 413);
  const o = ofertaValida(await req.json().catch(() => null)); if (!o) return json({ error: "Revisa los datos de la oferta." }, 400);
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(`${pre}${p[1]}`, JSON.stringify(o)).run();
  return json({ ok: true });
}

const masDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const DIA = 24 * 3600e3, PLAZO = DIAS_COMPARATIVA * DIA;
// Condición de los estudios que siguen vivos: los de los últimos 7 días y los contratados, hasta 30 días desde que se marcaron. c: el nombre de la tabla en la consulta
export const vive = (c, ahora = Date.now()) => `(${c}.creada >= ${ahora - PLAZO} OR (${c}.creada >= ${ahora - PLAZO - DIAS_CONTRATADO * DIA} AND EXISTS (SELECT 1 FROM resultados v WHERE v.ref = ${c}.id AND v.resultado = 'contratado' AND v.cerrado > '${masDias(hoyES(ahora), -DIAS_CONTRATADO)}')))`;
const caduca = r => Math.max(r.creada + PLAZO, r.resultado === "contratado" && r.cerrado ? Date.parse(r.cerrado) + DIAS_CONTRATADO * DIA : 0);
export async function caducanComparativas(env, ahora = Date.now()) {
  await conservaEstudios(env, `NOT ${vive("c", ahora)}`);
  return env.DB.prepare(`DELETE FROM comparativas WHERE NOT ${vive("comparativas", ahora)}`).run();
}

export const MAX_SUMINISTROS = 50;
const escrito = l => l.length > 0 && l.length <= 80 && l.every(([k, v]) => /^[a-z0-9_]{1,20}$/.test(k) && typeof v === "string" && v.length <= 200);
function comparativaValida(c) {
  if (!c || typeof c !== "object" || !texto(c.nombre, 60) || !texto(c.oferta, 100) || !numero(c.anual, 1e7) || !/^\d{4}-\d\d-\d\d$/.test(c.fecha) || !(c.hasta === null || /^\d{4}-\d\d-\d\d$/.test(c.hasta))) return null;
  const campos = Object.entries(c.campos || {}); if (!escrito(campos)) return null;
  const r = { nombre: c.nombre, oferta: c.oferta, anual: c.anual, fecha: c.fecha, hasta: c.hasta, campos: Object.fromEntries(campos) };
  if (c.suministros === undefined) return r;
  // Varios suministros: lo escrito en cada uno. entra: los que ahorran y van en el estudio
  if (!Array.isArray(c.suministros) || !c.suministros.length || c.suministros.length > MAX_SUMINISTROS) return null;
  r.suministros = []; for (const s of c.suministros) { const e = Object.entries(s?.e || {}); if (!texto(s?.nombre, 40) || !numero(Math.abs(s.anual), 1e7) || !escrito(e)) return null; r.suministros.push({ nombre: s.nombre, ...s.propia === true ? { propia: true } : {}, ...s.fuera === true ? { fuera: true } : {}, entra: s.entra === true, anual: s.anual, e: Object.fromEntries(e) }); }
  r.energias = [...new Set(r.suministros.filter(s => s.entra).map(s => s.e.k === "gas" ? "gas" : "luz"))].join(" "); return r.energias ? r : null;
}
const ORDEN = { "": "c.creada DESC", ahorro: "json_extract(c.datos, '$.anual') DESC, c.creada DESC", borra: "c.creada", nombre: "c.busca" }, TARJETAS = 24;
// Una página de tarjetas, sin los datos de la factura: esos se piden al abrir cada estudio
async function listaComparativas(env, url, y) {
  const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "c.canal"), base = `FROM comparativas c LEFT JOIN resultados r ON r.ref = c.id WHERE ${vive("c")} AND ${suyo(y, "c.canal")}`;
  const donde = `${base} AND ${de.sql} AND instr(CASE json_extract(c.datos, '$.campos.k') WHEN 'gas' THEN 'gas' WHEN 'varios' THEN json_extract(c.datos, '$.energias') ELSE 'luz' END, ?) > 0 AND ? IN ('', CASE json_extract(c.datos, '$.campos.s') WHEN 'negocio' THEN 'negocio' ELSE 'hogar' END) AND ? IN ('', r.resultado) AND ${contiene("c.busca")}`;
  const datos = [y.v, de.v, uno(v("k"), ["luz", "gas"]), uno(v("s"), ["hogar", "negocio"]), uno(v("r"), Object.keys(RESULTADO)), palabras(v("q"))];
  const [t, { n }] = await Promise.all([env.DB.prepare(`SELECT count(*) n, avg(json_extract(c.datos, '$.anual')) media, count(DISTINCT CASE r.resultado WHEN 'contratado' THEN r.grupo END) contratados, count(DISTINCT CASE r.resultado WHEN 'firma' THEN r.grupo END) firma ${base}`).bind(y.v).first(), env.DB.prepare(`SELECT count(*) n ${donde}`).bind(...datos).first()]);
  const h = hoja(n, v("p"), TARJETAS), { results } = await env.DB.prepare(`SELECT c.id, c.creada, c.canal, json_remove(c.datos, '$.suministros') datos, (SELECT count(*) FROM json_each(c.datos, '$.suministros') j WHERE json_extract(j.value, '$.entra') = 1) suministros, r.resultado, r.cerrado, EXISTS (SELECT 1 FROM firmas f WHERE f.copia = c.id AND f.estado = 'enviado' AND f.caduca > ${Date.now()}) espera ${donde} ORDER BY ${Object.hasOwn(ORDEN, v("orden")) ? ORDEN[v("orden")] : ORDEN[""]}, c.id LIMIT ? OFFSET ?`).bind(...datos, h.por, h.salta).all();
  return json({ resumen: { n: t.n, media: t.media || 0, contratados: t.contratados, firma: t.firma }, gente: opcionesDe(y), n, p: h.p, paginas: h.paginas, lista: results.map(r => { const { campos: c, ...d } = JSON.parse(r.datos); return { ...d, id: r.id, compania: c.compania || "", tarifa: c.tarifa || "", k: c.k === "gas" ? "gas" : "luz", n: r.suministros, s: c.s === "negocio" ? "negocio" : "hogar", peaje: c.peaje || "", de: deQuien(y, r.canal), resultado: r.resultado, espera: !!r.espera, caduca: caduca(r) }; }) });
}
// Cómo va cada uno: sale de la estadística, que no lleva nombres de clientes y sigue ahí cuando se borran los estudios.
// Quien tiene gente a su cargo lleva sumado lo de su gente. Cada uno ve solo su rama
async function rendimiento(env, url, y) {
  const dias = Number(uno(url.searchParams.get("dias"), ["7", "30", "365"])) || 30;
  const { results } = await env.DB.prepare(`SELECT canal, count(*) estudios, count(DISTINCT grupo) clientes, count(DISTINCT CASE resultado WHEN 'contratado' THEN grupo END) contratados, count(DISTINCT CASE resultado WHEN 'firma' THEN grupo END) firma, count(DISTINCT CASE resultado WHEN 'pendiente' THEN grupo END) pendientes, coalesce(sum(ahorro), 0) ahorro FROM resultados WHERE clase = 'estudio' AND resultado <> 'excluido' AND dia > ? AND ${suyo(y, "canal")} GROUP BY canal`).bind(masDias(hoyES(), -dias), y.v).all();
  const suma = ids => results.filter(r => ids.includes(r.canal)).reduce((s, r) => { for (const k in s) s[k] += r[k]; return s; }, { estudios: 0, clientes: 0, contratados: 0, firma: 0, pendientes: 0, ahorro: 0 });
  const fila = (id, nombre, nivel, ids) => { const { ahorro, ...s } = suma(ids); return { id, nombre, nivel, conGente: ids.length > 1, ...s, media: s.estudios ? ahorro / s.estudios : 0 }; };
  const gente = orden(y, y.id).filter(x => x.m.estado !== "pedido");
  return json({ dias, total: fila("", "Todos", 0, [y.id, ...y.ids]), filas: gente.length ? [fila("yo", "Tú", 0, [y.id]), ...gente.map(({ m, nivel }) => fila(m.id, m.nombre, nivel, [m.id, ...y.bajo(m.id)]))] : [] });
}
// Con qué nombre y teléfono firma cada uno sus estudios, para tenerlo en cualquier aparato
async function firma(req, env, y) {
  const clave = `firma:${y.id || ""}`;
  if (req.method === "GET") return json(JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(clave).first())?.valor || "{}"));
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  const f = await req.json().catch(() => null);
  if (typeof f?.gestor !== "string" || typeof f.telefono !== "string" || f.gestor.length > 40 || f.telefono.length > 20) return json({ error: "Revisa tu nombre y tu teléfono." }, 400);
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(clave, JSON.stringify({ gestor: f.gestor, telefono: f.telefono })).run();
  return json({ ok: true });
}
async function comparativas(req, env, url, p, y) {
  if (p.length === 1 && req.method === "GET") return listaComparativas(env, url, y);
  if (!(p.length === 2 || (p.length === 3 && p[2] === "resultado" && req.method === "POST")) || !/^[0-9a-f-]{36}$/.test(p[1])) return json({ error: "Comparativa no válida." }, 400);
  const hay = await env.DB.prepare(`SELECT canal, creada, datos, ${vive("c")} vive FROM comparativas c WHERE id = ?`).bind(p[1]).first();
  if (hay && !y.jefe && !y.ids.includes(hay.canal)) return json({ error: "Comparativa no válida." }, 404);
  if (req.method === "GET" || p[2]) {
    if (!hay?.vive) return json({ error: "Este estudio ya no está. Puede que lo haya borrado otra persona." }, 404);
    if (req.method === "GET") return json({ ...JSON.parse(hay.datos), id: p[1], creada: hay.creada });
    const r = String((await req.json().catch(() => null))?.r);
    if (!Object.hasOwn(RESULTADO, r) || !await resultadoDe(env, p[1])) return json({ error: "Este estudio no se puede marcar." }, 400);
    await marcaSolicitud(env, p[1], r); return json({ ok: true });
  }
  if (req.method === "DELETE") { if (!hay) return json({ ok: true }); await quitaEstudio(env, p[1]); await env.DB.prepare("DELETE FROM comparativas WHERE id = ?").bind(p[1]).run(); return json({ ok: true }); }
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  if (!(Number(req.headers.get("content-length")) <= 200000)) return json({ error: "Comparativa no válida." }, 413); // 50 suministros caben de sobra
  const c = comparativaValida(await req.json().catch(() => null)); if (!c) return json({ error: "No se ha podido guardar la comparativa." }, 400);
  await env.DB.prepare("INSERT INTO comparativas (id, creada, datos, canal) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET datos = excluded.datos").bind(p[1], Date.now(), JSON.stringify(c), hay ? hay.canal : y.id).run();
  await anotaEstudio(env, p[1], c, hay ? hay.canal : y.id).catch(x => console.error("análisis", x.message));
  return json({ ok: true });
}

// Comisiones de las tarifas del Excel: { lista: { "hogar-luz:tarifa": { fijo, mwh } } }, en € por contrato y en € por MWh al año.
// Cada uno recibe solo la suya, ya descontada. Nunca la entera, ni el porcentaje, ni la de quien tiene encima
async function comisiones(env, y) {
  const parte = parteDe(y); if (parte === null) return json({ lista: {} });
  const { lista = {} } = JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'comisiones:panel'").first())?.valor || "{}"), r = (v, d) => Number(((v || 0) * parte).toFixed(d));
  return json({ lista: Object.fromEntries(Object.entries(lista).map(([k, c]) => [k, { fijo: r(c.fijo, 2), mwh: r(c.mwh, 4) }])) });
}
export async function estudio(req, env, url, p, y) {
  // panel() ya comprueba el origen en los POST; aquí también cuentan PUT y DELETE
  if (req.method !== "GET" && req.headers.get("origin") !== url.origin) return json({ error: "No permitido." }, 403);
  if (p[0] === "logos") return logos(req, env, p, y);
  if (p[0] === "ofertas") return ofertas(req, env, p, y);
  if (p[0] === "comparativas") return comparativas(req, env, url, p, y);
  if (p[0] === "rendimiento" && p.length === 1 && req.method === "GET") return rendimiento(env, url, y);
  if (p[0] === "firma" && p.length === 1) return firma(req, env, y);
  if (p[0] === "comisiones") return p.length === 1 && req.method === "GET" ? comisiones(env, y) : json({ error: "No existe." }, 404);
  // Todas las tarifas del Excel, también las de negocio, que no están en la web pública. Se cargan en D1 cada mes
  if (p[0] === "precios" && p.length === 1 && req.method === "GET") return json(JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'tarifas:panel'").first())?.valor || "{}"));
  if (p.length > 1 || req.method !== "GET") return json({ error: "No existe." }, 404);
  const r = await env.ASSETS.fetch(`${url.origin}/panel/${p[0]}`), h = new Headers(r.headers);
  for (const k in cab) h.set(k, cab[k]);
  if (p[0] === "avisador.js") h.set("service-worker-allowed", "/panel");
  return new Response(r.body, { status: r.status, headers: h });
}
