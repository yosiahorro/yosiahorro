// Estudio personalizado, solo en el panel. El cálculo y el PDF se hacen en el navegador.
// En la tabla ajustes se guardan los logotipos y las ofertas escritas a mano. En comparativas, los estudios hechos, durante 7 días.
import { anotaEstudio, quitaEstudio } from "./analisis.js";
import { deQuien, suyo } from "./equipo.js";
export const DIAS_COMPARATIVA = 7;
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

const PLAZO = DIAS_COMPARATIVA * 24 * 3600e3;
export const caducanComparativas = (env, ahora = Date.now()) => env.DB.prepare("DELETE FROM comparativas WHERE creada < ?").bind(ahora - PLAZO).run();

function comparativaValida(c) {
  if (!c || typeof c !== "object" || !texto(c.nombre, 60) || !texto(c.oferta, 100) || !numero(c.anual, 1e7) || !/^\d{4}-\d\d-\d\d$/.test(c.fecha) || !(c.hasta === null || /^\d{4}-\d\d-\d\d$/.test(c.hasta))) return null;
  const campos = Object.entries(c.campos || {}); if (!campos.length || campos.length > 80 || !campos.every(([k, v]) => /^[a-z0-9_]{1,20}$/.test(k) && typeof v === "string" && v.length <= 200)) return null;
  return { nombre: c.nombre, oferta: c.oferta, anual: c.anual, fecha: c.fecha, hasta: c.hasta, campos: Object.fromEntries(campos) };
}
async function comparativas(req, env, p, y) {
  if (p.length === 1 && req.method === "GET") {
    const { results } = await env.DB.prepare(`SELECT id, creada, canal, datos FROM comparativas WHERE creada >= ? AND ${suyo(y, "canal")} ORDER BY creada DESC LIMIT 500`).bind(Date.now() - PLAZO, y.v).all();
    return json(results.map(r => ({ ...JSON.parse(r.datos), id: r.id, creada: r.creada, de: deQuien(y, r.canal), caduca: r.creada + PLAZO })));
  }
  if (p.length !== 2 || !/^[0-9a-f-]{36}$/.test(p[1])) return json({ error: "Comparativa no válida." }, 400);
  const hay = await env.DB.prepare("SELECT canal FROM comparativas WHERE id = ?").bind(p[1]).first();
  if (hay && !y.jefe && !y.ids.includes(hay.canal)) return json({ error: "Comparativa no válida." }, 404);
  if (req.method === "DELETE") { if (!hay) return json({ ok: true }); await quitaEstudio(env, p[1]); await env.DB.prepare("DELETE FROM comparativas WHERE id = ?").bind(p[1]).run(); return json({ ok: true }); }
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  if (!(Number(req.headers.get("content-length")) <= 12000)) return json({ error: "Comparativa no válida." }, 413);
  const c = comparativaValida(await req.json().catch(() => null)); if (!c) return json({ error: "No se ha podido guardar la comparativa." }, 400);
  await env.DB.prepare("INSERT INTO comparativas (id, creada, datos, canal) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET datos = excluded.datos").bind(p[1], Date.now(), JSON.stringify(c), hay ? hay.canal : y.id).run();
  await anotaEstudio(env, p[1], c, hay ? hay.canal : y.id).catch(x => console.error("análisis", x.message));
  return json({ ok: true });
}

export async function estudio(req, env, url, p, y) {
  // panel() ya comprueba el origen en los POST; aquí también cuentan PUT y DELETE
  if (req.method !== "GET" && req.headers.get("origin") !== url.origin) return json({ error: "No permitido." }, 403);
  if (p[0] === "logos") return logos(req, env, p, y);
  if (p[0] === "ofertas") return ofertas(req, env, p, y);
  if (p[0] === "comparativas") return comparativas(req, env, p, y);
  // Todas las tarifas del Excel, también las de negocio, que no están en la web pública. Se cargan en D1 cada mes
  if (p[0] === "precios" && p.length === 1 && req.method === "GET") return json(JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'tarifas:panel'").first())?.valor || "{}"));
  if (p.length > 1 || req.method !== "GET") return json({ error: "No existe." }, 404);
  const r = await env.ASSETS.fetch(`${url.origin}/panel/${p[0]}`), h = new Headers(r.headers);
  for (const k in cab) h.set(k, cab[k]);
  return new Response(r.body, { status: r.status, headers: h });
}
