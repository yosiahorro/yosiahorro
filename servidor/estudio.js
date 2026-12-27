// Estudio personalizado, solo en el panel. Los datos del cliente no llegan aquí: el cálculo y el PDF se hacen en el navegador.
// Solo se guardan, en la tabla ajustes, el logotipo de cada compañía y las ofertas escritas a mano (precios y condiciones).
const MAX = 400000, CLAVE = /^[a-z0-9-]{1,80}$/;
const cab = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" };
const json = (o, status = 200) => Response.json(o, { status, headers: cab });

async function logos(req, env, p) {
  if (p.length === 1 && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT clave, valor FROM ajustes WHERE clave LIKE 'logo:%'").all();
    return json(Object.fromEntries(results.map(r => [r.clave.slice(5), r.valor])));
  }
  if (p.length !== 2 || !CLAVE.test(p[1])) return json({ error: "Compañía no válida." }, 400);
  if (req.method === "DELETE") { await env.DB.prepare("DELETE FROM ajustes WHERE clave = ?").bind(`logo:${p[1]}`).run(); return json({ ok: true }); }
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  if (!(Number(req.headers.get("content-length")) <= MAX)) return json({ error: "El logotipo pesa demasiado." }, 413);
  const v = await req.text();
  if (v.length > MAX || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(v)) return json({ error: "El logotipo no es válido." }, 415);
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(`logo:${p[1]}`, v).run();
  return json({ ok: true });
}

const TIPOS = ["hogar-luz", "hogar-gas", "negocio-luz2", "negocio-luz3", "negocio-gas"];
const texto = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max, numero = (v, max) => typeof v === "number" && v >= 0 && v <= max, lista = (v, ns) => Array.isArray(v) && ns.includes(v.length) && v.every(x => numero(x, 2));
function ofertaValida(o) {
  if (!o || !TIPOS.includes(o.tipo) || !texto(o.compania, 40) || !texto(o.tarifa, 50) || !texto(o.factura, 40) || !numero(o.duracion, 60) || !numero(o.permanencia, 60) || !/^\d{4}-\d\d-\d\d$/.test(o.guardada)) return null;
  const base = { tipo: o.tipo, compania: o.compania.trim(), tarifa: o.tarifa.trim(), factura: o.factura, duracion: o.duracion, permanencia: o.permanencia, guardada: o.guardada };
  if (o.tipo.endsWith("gas")) return numero(o.fijo, 5000) && numero(o.consumo, 2) ? { ...base, fijo: o.fijo, consumo: o.consumo } : null;
  const tres = o.tipo === "negocio-luz3"; return lista(o.potencia, [tres ? 6 : 2]) && lista(o.consumo, tres ? [6] : [1, 3]) ? { ...base, potencia: o.potencia, consumo: o.consumo } : null;
}
async function ofertas(req, env, p) {
  if (p.length === 1 && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT clave, valor FROM ajustes WHERE clave LIKE 'oferta:%'").all();
    return json(results.map(r => ({ ...JSON.parse(r.valor), id: r.clave.slice(7) })));
  }
  if (p.length !== 2 || !/^[a-z0-9-]{1,130}$/.test(p[1])) return json({ error: "Oferta no válida." }, 400);
  if (req.method === "DELETE") { await env.DB.prepare("DELETE FROM ajustes WHERE clave = ?").bind(`oferta:${p[1]}`).run(); return json({ ok: true }); }
  if (req.method !== "PUT") return json({ error: "No permitido." }, 405);
  if (!(Number(req.headers.get("content-length")) <= 4000)) return json({ error: "Oferta no válida." }, 413);
  const o = ofertaValida(await req.json().catch(() => null)); if (!o) return json({ error: "Revisa los datos de la oferta." }, 400);
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(`oferta:${p[1]}`, JSON.stringify(o)).run();
  return json({ ok: true });
}

export async function estudio(req, env, url, p) {
  // panel() ya comprueba el origen en los POST; aquí también cuentan PUT y DELETE
  if (req.method !== "GET" && req.headers.get("origin") !== url.origin) return json({ error: "No permitido." }, 403);
  if (p[0] === "logos") return logos(req, env, p);
  if (p[0] === "ofertas") return ofertas(req, env, p);
  if (p.length > 1 || req.method !== "GET") return json({ error: "No existe." }, 404);
  const r = await env.ASSETS.fetch(`${url.origin}/panel/${p[0]}`), h = new Headers(r.headers);
  for (const k in cab) h.set(k, cab[k]);
  return new Response(r.body, { status: r.status, headers: h });
}
