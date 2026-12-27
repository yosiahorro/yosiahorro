// Estudio personalizado, solo en el panel. Los datos del cliente no llegan aquí: el cálculo y el PDF se hacen en el navegador.
// Lo único que se guarda es el logotipo de cada compañía, en la tabla ajustes.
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

export async function estudio(req, env, url, p) {
  // panel() ya comprueba el origen en los POST; aquí también cuentan PUT y DELETE
  if (req.method !== "GET" && req.headers.get("origin") !== url.origin) return json({ error: "No permitido." }, 403);
  if (p[0] === "logos") return logos(req, env, p);
  if (p.length > 1 || req.method !== "GET") return json({ error: "No existe." }, 404);
  const r = await env.ASSETS.fetch(`${url.origin}/panel/${p[0]}`), h = new Headers(r.headers);
  for (const k in cab) h.set(k, cab[k]);
  return new Response(r.body, { status: r.status, headers: h });
}
