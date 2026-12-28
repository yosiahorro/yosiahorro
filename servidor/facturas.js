// Facturas del titular, solo en el panel. Los datos de quien factura y de sus clientes están en D1, nunca en el repositorio.
// Al emitir se da el número siguiente, se guarda una copia de todo y ya no se puede cambiar: se corrige con una rectificativa.
import { centimos, cuentas, dibuja, enPdf, IRPF, numeroDe } from "../web/panel/factura.js";
import { cupsValido } from "./crm.js";
import { cifValido, ibanValido, nifValido } from "./index.js";

const cab = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" };
const json = (o, status = 200) => Response.json(o, { status, headers: cab });
class Dato extends Error { constructor(texto, estado = 400) { super(texto); this.estado = estado; } }
const ID = /^[0-9a-f-]{36}$/, FECHA = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const hoy = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const fechaValida = f => typeof f === "string" && FECHA.test(f) && new Date(`${f}T00:00Z`).toISOString().slice(0, 10) === f;

function txt(v, max, que, { obliga = true, lineas = false } = {}) {
  const s = typeof v === "string" ? v.replace(lineas ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ").replace(/ +/g, " ").trim() : "";
  if (s.length > max || (obliga && !s)) throw new Dato(`Revisa ${que}.`);
  return s;
}
function persona(p, de) {
  const r = { nombre: txt(p?.nombre, 120, `el nombre ${de}`), nif: txt(p?.nif, 12, `el NIF ${de}`).toUpperCase().replace(/[ .-]/g, ""), direccion: txt(p?.direccion, 240, `la dirección ${de}`, { lineas: true }).split("\n").map(l => l.trim()).filter(Boolean).slice(0, 5).join("\n") };
  if (!nifValido(r.nif) && !cifValido(r.nif)) throw new Dato(`El NIF ${de} no es correcto.`);
  return r;
}
export function emisorValido(e) {
  const r = { ...persona(e, "tuyo"), correo: txt(e?.correo, 200, "tu correo", { obliga: false }), iban: txt(e?.iban, 40, "tu IBAN").toUpperCase().replace(/ /g, "") };
  if (!ibanValido(r.iban)) throw new Dato("Tu IBAN no es correcto.");
  for (const k of ["inicial", "inicialR"]) { r[k] = Number(e[k] ?? 1); if (!Number.isInteger(r[k]) || r[k] < 1 || r[k] > 99999) throw new Dato("Revisa el número de la próxima factura."); }
  return r;
}

const lee = async (env, clave) => { const f = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(clave).first(); return f ? JSON.parse(f.valor) : null; };
const pon = (env, clave, v) => env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(clave, JSON.stringify(v)).run();
const publica = f => { const d = JSON.parse(f.datos); return { id: f.id, serie: f.serie, numero: numeroDe(f.serie, f.numero), fecha: f.fecha, rectifica: f.rectifica, datos: d }; };

async function todo(env) {
  const [a, f, b] = await env.DB.batch([
    env.DB.prepare("SELECT clave, valor FROM ajustes WHERE clave LIKE 'factura:%'"),
    env.DB.prepare("SELECT id, serie, numero, fecha, rectifica, datos FROM facturas ORDER BY creada DESC"),
    env.DB.prepare("SELECT id, guardado, datos FROM facturas_borradores ORDER BY guardado DESC")]);
  const aj = Object.fromEntries(a.results.map(x => [x.clave, JSON.parse(x.valor)])), emisor = aj["factura:emisor"] || null;
  const sigue = serie => Math.max(...f.results.filter(x => x.serie === serie).map(x => x.numero)) + 1, hay = s => f.results.some(x => x.serie === s);
  return { hoy: hoy(), emisor, clientes: Object.entries(aj).filter(([k]) => k.startsWith("factura:cliente:")).map(([k, v]) => ({ ...v, id: k.slice(16) })).sort((x, y) => x.nombre.localeCompare(y.nombre, "es")),
    facturas: f.results.map(publica), borradores: b.results.map(x => ({ id: x.id, guardado: x.guardado, datos: JSON.parse(x.datos) })),
    empezada: { normal: hay(""), R: hay("R") }, siguiente: { normal: numeroDe("", hay("") ? sigue("") : emisor?.inicial || 1), R: numeroDe("R", hay("R") ? sigue("R") : emisor?.inicialR || 1) } };
}

// Comprueba lo escrito y hace las cuentas otra vez: lo que calcule el navegador no cuenta
async function prepara(env, e) {
  const emisor = await lee(env, "factura:emisor"); if (!emisor) throw new Dato("Antes de emitir, guarda tus datos.");
  const { nombre, nif, direccion, correo, iban } = emisor, cliente = persona(e?.cliente, "del cliente");
  if (!fechaValida(e.fecha)) throw new Dato("Revisa la fecha.");
  if (e.fecha > hoy()) throw new Dato("La fecha no puede ser posterior a hoy.");
  if (!IRPF.includes(e.irpf)) throw new Dato("Revisa la retención de IRPF.");
  if (!Array.isArray(e.lineas) || !e.lineas.length || e.lineas.length > 300) throw new Dato("Añade al menos una línea.");
  const lineas = e.lineas.map((l, i) => {
    const r = { texto: txt(l?.texto, 200, `la descripción de la línea ${i + 1}`), cups: txt(l.cups, 30, `el CUPS de la línea ${i + 1}`, { obliga: false }).toUpperCase().replace(/ /g, ""), importe: centimos(l.importe) };
    if (r.importe === null) throw new Dato(`Revisa el importe de la línea ${i + 1}.`);
    if (r.cups && !cupsValido(r.cups)) throw new Dato(`El CUPS de la línea ${i + 1} no es correcto. Cópialo otra vez de la factura del cliente.`);
    return r;
  });
  const datos = { emisor: { nombre, nif, direccion, correo, iban }, cliente, concepto: txt(e.concepto, 160, "el concepto"), lineas, irpf: e.irpf, ...cuentas(lineas, e.irpf) };
  let rectifica = null;
  if (e.rectifica) {
    const r = e.rectifica, motivo = txt(r.motivo, 240, "el motivo de la rectificación");
    if (r.id) {
      const o = ID.test(r.id) && await env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(r.id).first(); if (!o) throw new Dato("No encuentro la factura que quieres corregir.");
      const ya = await env.DB.prepare("SELECT serie, numero FROM facturas WHERE rectifica = ? AND id <> ?").bind(r.id, e.id || "").first(); if (ya) throw new Dato(`Esa factura ya está rectificada por la ${numeroDe(ya.serie, ya.numero)}. Rectifica esa.`, 409);
      const d = JSON.parse(o.datos); rectifica = o.id;
      datos.rectifica = { numero: numeroDe(o.serie, o.numero), fecha: o.fecha, motivo, base: d.base, cuotaIva: d.cuotaIva, cuotaIrpf: d.cuotaIrpf, total: d.total };
    } else {
      // Una factura hecha fuera del panel: sus importes se copian de ella
      const v = k => { const n = centimos(r[k]); if (n === null) throw new Dato("Revisa los importes de la factura que corriges."); return n; };
      if (!fechaValida(r.fecha)) throw new Dato("Revisa la fecha de la factura que corriges.");
      const x = { base: v("base"), cuotaIva: v("cuotaIva"), cuotaIrpf: Math.abs(v("cuotaIrpf")) };
      datos.rectifica = { numero: txt(r.numero, 30, "el número de la factura que corriges"), fecha: r.fecha, motivo, ...x, total: x.base + x.cuotaIva - x.cuotaIrpf };
    }
    if (datos.rectifica.fecha > e.fecha) throw new Dato("La rectificativa no puede ser anterior a la factura que corrige.");
  } else if (datos.base <= 0) throw new Dato("El total de una factura normal tiene que ser mayor que cero.");
  return { datos, rectifica };
}

async function pdfDe(env, f) {
  if (f.pdf) return f.pdf;
  const numero = numeroDe(f.serie, f.numero), pdf = btoa(enPdf(dibuja({ ...JSON.parse(f.datos), numero, fecha: f.fecha }), `Factura ${numero}`));
  await env.DB.prepare("UPDATE facturas SET pdf = ? WHERE id = ? AND pdf IS NULL").bind(pdf, f.id).run();
  return pdf;
}

async function emite(env, e) {
  if (!ID.test(e?.id)) throw new Dato("Factura no válida.");
  const mia = () => env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(e.id).first();
  let f = await mia(); // si el navegador repite el envío, se devuelve la que ya se hizo
  if (!f) {
    const { datos, rectifica } = await prepara(env, e), serie = datos.rectifica ? "R" : "", emisor = await lee(env, "factura:emisor");
    const u = await env.DB.prepare("SELECT max(fecha) fecha FROM facturas WHERE serie = ?").bind(serie).first();
    if (u?.fecha > e.fecha) throw new Dato(`La fecha no puede ser anterior a la última factura, del ${u.fecha.split("-").reverse().join("/")}.`);
    // El número se calcula al guardar, en la misma orden, para que no haya huecos ni repetidos
    await env.DB.prepare("INSERT INTO facturas (id, serie, numero, fecha, creada, rectifica, datos) SELECT ?, ?, coalesce(max(numero) + 1, ?), ?, ?, ?, ? FROM facturas WHERE serie = ? ON CONFLICT (id) DO NOTHING")
      .bind(e.id, serie, (serie ? emisor.inicialR : emisor.inicial) || 1, e.fecha, Date.now(), rectifica, JSON.stringify(datos), serie).run();
    f = await mia();
  }
  await env.DB.prepare("DELETE FROM facturas_borradores WHERE id = ?").bind(e.id).run();
  await pdfDe(env, f).catch(x => console.error("pdf de factura", x.message)); // si falla, se hace al abrirla
  return publica(f);
}

async function reparte(req, env, p) {
  const m = req.method, cuerpo = async () => { const t = await req.text(); if (t.length > 120000) throw new Dato("Son demasiados datos.", 413); try { return JSON.parse(t); } catch { throw new Dato("Datos no válidos."); } };
  if (p[0] === "datos" && m === "GET") return json(await todo(env));
  if (p[0] === "emitir" && m === "POST") return json(await emite(env, await cuerpo()));
  if (p[0] === "emisor" && m === "PUT") { await pon(env, "factura:emisor", emisorValido(await cuerpo())); return json({ ok: true }); }
  if (p[0] === "pdf" && m === "GET" && ID.test(p[1])) {
    const f = await env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(p[1]).first(); if (!f) throw new Dato("Esa factura no existe.", 404);
    const nombre = `Factura ${numeroDe(f.serie, f.numero)} ${JSON.parse(f.datos).cliente.nombre}`.normalize("NFD").replace(/[^\w .-]/g, "").slice(0, 80).trim();
    return new Response(Uint8Array.from(atob(await pdfDe(env, f)), c => c.charCodeAt(0)), { headers: { ...cab, "content-type": "application/pdf", "content-disposition": `attachment; filename="${nombre}.pdf"` } });
  }
  if (p[0] === "clientes" && ID.test(p[1])) {
    const clave = `factura:cliente:${p[1]}`;
    if (m === "PUT") { await pon(env, clave, persona(await cuerpo(), "del cliente")); return json({ ok: true }); }
    if (m === "DELETE") { await env.DB.prepare("DELETE FROM ajustes WHERE clave = ?").bind(clave).run(); return json({ ok: true }); }
  }
  if (p[0] === "borradores" && ID.test(p[1])) {
    if (m === "PUT") {
      const d = JSON.stringify(await cuerpo());
      if (await env.DB.prepare("SELECT 1 FROM facturas WHERE id = ?").bind(p[1]).first()) throw new Dato("Esa factura ya está emitida.", 409);
      await env.DB.prepare("INSERT INTO facturas_borradores (id, guardado, datos) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET guardado = excluded.guardado, datos = excluded.datos").bind(p[1], Date.now(), d).run(); return json({ ok: true });
    }
    if (m === "DELETE") { await env.DB.prepare("DELETE FROM facturas_borradores WHERE id = ?").bind(p[1]).run(); return json({ ok: true }); }
  }
  throw new Dato("No existe.", 404);
}

export async function facturas(req, env, url, p) {
  if (req.method !== "GET" && req.headers.get("origin") !== url.origin) return json({ error: "No permitido." }, 403);
  if (p[0] === "facturas" && p.length > 1) { try { return await reparte(req, env, p.slice(1)); } catch (x) { if (x instanceof Dato) return json({ error: x.message }, x.estado); console.error("facturas", x.message); return json({ error: "No se ha podido hacer. Inténtalo otra vez." }, 500); } }
  if (p.length > 1 || req.method !== "GET") return json({ error: "No existe." }, 404);
  const r = await env.ASSETS.fetch(`${url.origin}/panel/${p[0]}`), h = new Headers(r.headers);
  for (const k in cab) h.set(k, cab[k]);
  return new Response(r.body, { status: r.status, headers: h });
}
