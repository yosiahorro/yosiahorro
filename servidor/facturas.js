// Facturas del titular, solo en el panel. Los datos de quien factura y de sus clientes están en D1, nunca en el repositorio.
// Al emitir se da el número siguiente y se guarda una copia de todo. Si hay un error y aún no se ha enviado, se corrige la misma y queda la versión anterior; si ya se envió, sale una rectificativa.
// Enviar manda el PDF por correo y apunta el envío.
import { centimos, cuentas, dibuja, enPdf, IRPF, numeroDe, serieDe } from "../web/panel/factura.js";
import { enviaFactura, puedeFacturar } from "./correo.js";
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
const CORREO = /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[a-z]{2,}$/i;
const correoDe = (v, que, op) => { const c = txt(v, 200, que, op); if (c && !CORREO.test(c)) throw new Dato(`Revisa ${que}.`); return c; };
export function emisorValido(e) {
  const r = { ...persona(e, "tuyo"), correo: txt(e?.correo, 200, "tu correo", { obliga: false }), iban: txt(e?.iban, 40, "tu IBAN").toUpperCase().replace(/ /g, "") };
  if (!ibanValido(r.iban)) throw new Dato("Tu IBAN no es correcto.");
  return r;
}

const lee = async (env, clave) => { const f = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(clave).first(); return f ? JSON.parse(f.valor) : null; };
const pon = (env, clave, v) => env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(clave, JSON.stringify(v)).run();
const publica = f => { const d = JSON.parse(f.datos); return { id: f.id, serie: f.serie, numero: numeroDe(f.serie, f.numero), fecha: f.fecha, rectifica: f.rectifica, datos: d }; };

// Un envío que lleva dos minutos sin terminar se quedó a medias: no se sabe si salió
const COLGADO = 120000, colgado = (estado, cuando) => estado === "enviando" && cuando < Date.now() - COLGADO;
const archivoDe = f => `Factura ${numeroDe(f.serie, f.numero)} ${JSON.parse(f.datos).cliente.nombre}`.normalize("NFD").replace(/[^\w .-]/g, "").slice(0, 80).replace(/[ .]+$/, "");

async function todo(env) {
  const [a, f, b, v, s] = await env.DB.batch([
    env.DB.prepare("SELECT clave, valor FROM ajustes WHERE clave LIKE 'factura:%'"),
    env.DB.prepare("SELECT id, serie, numero, fecha, rectifica, datos FROM facturas ORDER BY creada DESC"),
    env.DB.prepare("SELECT id, guardado, datos FROM facturas_borradores ORDER BY guardado DESC"),
    env.DB.prepare("SELECT factura, version, hasta, motivo FROM facturas_versiones ORDER BY version"),
    env.DB.prepare("SELECT factura, cuando, estado, para FROM facturas_envios ORDER BY cuando")]);
  const por = l => { const m = new Map(); for (const x of l) m.has(x.factura) ? m.get(x.factura).push(x) : m.set(x.factura, [x]); return id => m.get(id) || []; }, ver = por(v.results), envs = por(s.results);
  const aj = Object.fromEntries(a.results.map(x => [x.clave, JSON.parse(x.valor)])), emisor = aj["factura:emisor"] || null;
  return { hoy: hoy(), emisor, clientes: Object.entries(aj).filter(([k]) => k.startsWith("factura:cliente:")).map(([k, v]) => ({ ...v, id: k.slice(16) })).sort((x, y) => x.nombre.localeCompare(y.nombre, "es")),
    facturas: f.results.map(x => ({ ...publica(x), versiones: ver(x.id).map(({ version, hasta, motivo }) => ({ version, hasta, motivo })), envios: envs(x.id).map(({ cuando, estado, para }) => ({ cuando, para, estado: colgado(estado, cuando) ? "dudosa" : estado })) })), borradores: b.results.map(x => ({ id: x.id, guardado: x.guardado, datos: JSON.parse(x.datos) })),
    ultimos: f.results.reduce((o, x) => ({ ...o, [x.serie]: Math.max(o[x.serie] || 0, x.numero) }), { "": (emisor?.inicial || 1) - 1 }) };
}

// Comprueba lo escrito y hace las cuentas otra vez: lo que calcule el navegador no cuenta
async function prepara(env, e) {
  const emisor = await lee(env, "factura:emisor"); if (!emisor?.nif) throw new Dato("Antes de emitir, guarda tus datos.");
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
    const r = e.rectifica, motivo = txt(r.motivo, 240, "qué has corregido");
    const o = ID.test(r.id) && await env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(r.id).first(); if (!o) throw new Dato("No encuentro la factura que quieres corregir.");
    const ya = await env.DB.prepare("SELECT serie, numero FROM facturas WHERE rectifica = ? AND id <> ?").bind(r.id, e.id || "").first(); if (ya) throw new Dato(`Esa factura ya está rectificada por la ${numeroDe(ya.serie, ya.numero)}. Edita esa.`, 409);
    const d = JSON.parse(o.datos); rectifica = o.id;
    datos.rectifica = { numero: numeroDe(o.serie, o.numero), fecha: o.fecha, motivo, base: d.base, cuotaIva: d.cuotaIva, cuotaIrpf: d.cuotaIrpf, total: d.total };
    if (datos.rectifica.fecha > e.fecha) throw new Dato("La rectificativa no puede ser anterior a la factura que corrige.");
  } else if (datos.base <= 0 && !e.permiteCero) throw new Dato("El total de una factura normal tiene que ser mayor que cero.");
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
    const { datos, rectifica } = await prepara(env, e), serie = serieDe(e.fecha, !!rectifica), emisor = await lee(env, "factura:emisor");
    const u = await env.DB.prepare("SELECT max(fecha) fecha FROM facturas WHERE serie = ?").bind(serie).first();
    if (u?.fecha > e.fecha) throw new Dato(`La fecha no puede ser anterior a la última factura, del ${u.fecha.split("-").reverse().join("/")}.`);
    // El número se calcula al guardar, en la misma orden, para que no haya huecos ni repetidos
    await env.DB.prepare("INSERT INTO facturas (id, serie, numero, fecha, creada, rectifica, datos) SELECT ?, ?, coalesce(max(numero) + 1, ?), ?, ?, ?, ? FROM facturas WHERE serie = ? ON CONFLICT (id) DO NOTHING")
      .bind(e.id, serie, serie ? 1 : emisor.inicial || 1, e.fecha, Date.now(), rectifica, JSON.stringify(datos), serie).run();
    f = await mia();
  }
  await env.DB.prepare("DELETE FROM facturas_borradores WHERE id = ?").bind(e.id).run();
  await pdfDe(env, f).catch(x => console.error("pdf de factura", x.message)); // si falla, se hace al abrirla
  return publica(f);
}

// Corrige una factura que todavía no se ha enviado: mismo número, y la versión anterior se queda guardada
async function corrige(env, e) {
  const lee = () => env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(e.id).first(), f = ID.test(e?.id) && await lee(); if (!f) throw new Dato("No encuentro esa factura.", 404);
  const ya = await env.DB.prepare("SELECT serie, numero FROM facturas WHERE rectifica = ?").bind(f.id).first(); if (ya) throw new Dato(`Esa factura ya está rectificada por la ${numeroDe(ya.serie, ya.numero)}. Edita esa.`, 409);
  await env.DB.prepare("UPDATE facturas_envios SET estado = 'dudosa' WHERE factura = ? AND estado = 'enviando' AND cuando < ?").bind(f.id, Date.now() - COLGADO).run();
  if (await env.DB.prepare("SELECT 1 FROM facturas_envios WHERE factura = ? AND estado IN ('enviada', 'enviando')").bind(f.id).first()) throw new Dato("Esa factura ya está enviada. Para cambiarla hace falta una rectificativa: vuelve a cargar la página y pulsa Editar.", 409);
  const antes = JSON.parse(f.datos), motivo = txt(e.motivo, 240, "qué has corregido");
  const { datos } = await prepara(env, { ...e, rectifica: null, permiteCero: !!f.rectifica }); if (antes.rectifica) datos.rectifica = antes.rectifica;
  if (serieDe(e.fecha, !!f.rectifica) !== f.serie) throw new Dato("La fecha tiene que ser del mismo año que la factura, porque el número es de ese año.");
  const v = await env.DB.prepare("SELECT (SELECT max(fecha) FROM facturas WHERE serie = ?1 AND numero < ?2) antes, (SELECT min(fecha) FROM facturas WHERE serie = ?1 AND numero > ?2) luego").bind(f.serie, f.numero).first(), dia = x => x.split("-").reverse().join("/");
  if (v.antes > e.fecha || antes.rectifica?.fecha > e.fecha) throw new Dato(`La fecha no puede ser anterior al ${dia(v.antes > (antes.rectifica?.fecha || "") ? v.antes : antes.rectifica.fecha)}.`);
  if (v.luego && v.luego < e.fecha) throw new Dato(`La fecha no puede ser posterior al ${dia(v.luego)}, que es la de la factura siguiente.`);
  if (JSON.stringify(datos) === f.datos && e.fecha === f.fecha) return publica(f); // sin cambios, o el navegador repite el envío
  await pdfDe(env, f); // la versión anterior se guarda con su PDF
  await env.DB.batch([
    env.DB.prepare("INSERT INTO facturas_versiones (factura, version, hasta, motivo, fecha, datos, pdf) SELECT id, (SELECT count(*) + 1 FROM facturas_versiones WHERE factura = facturas.id), ?, ?, fecha, datos, pdf FROM facturas WHERE id = ? AND datos = ?").bind(Date.now(), motivo, f.id, f.datos),
    env.DB.prepare("UPDATE facturas SET fecha = ?, datos = ?, pdf = NULL WHERE id = ?").bind(e.fecha, JSON.stringify(datos), f.id)]);
  const n = await lee(); await pdfDe(env, n).catch(x => console.error("pdf de factura", x.message));
  return publica(n);
}

// Manda la factura por correo. "envio" lo pone el navegador en cada intento: si se repite, no sale otro correo
async function envia(env, e) {
  if (!ID.test(e?.envio)) throw new Dato("Envío no válido.");
  const para = correoDe(e.para, "el correo del destinatario"), asunto = txt(e.asunto, 200, "el asunto"), texto = txt(typeof e.texto === "string" ? e.texto.replace(/\r/g, "") : "", 5000, "el texto", { lineas: true });
  const lee = () => env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(e.id).first(); if (!ID.test(e.id) || !await lee()) throw new Dato("No encuentro esa factura.", 404);
  const ya = await env.DB.prepare("SELECT serie, numero FROM facturas WHERE rectifica = ?").bind(e.id).first(); if (ya) throw new Dato(`Esa factura ya está rectificada por la ${numeroDe(ya.serie, ya.numero)}. Envía esa.`, 409);
  if (!puedeFacturar(env)) throw new Dato("El envío de correos no está preparado.", 503);
  // Se apunta antes de mandarla: desde aquí nadie puede cambiar la factura mientras sale
  const nuevo = await env.DB.prepare("INSERT INTO facturas_envios (id, factura, cuando, estado, para, asunto, texto) VALUES (?, ?, ?, 'enviando', ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id").bind(e.envio, e.id, Date.now(), para, asunto, texto).first();
  if (!nuevo) {
    const s = await env.DB.prepare("SELECT estado, para FROM facturas_envios WHERE id = ?").bind(e.envio).first();
    if (s?.estado === "enviada") return { ok: true, para: s.para };
    throw new Dato("Ese correo ya se estaba enviando. Vuelve a cargar la página para ver si ha salido.", 409);
  }
  const marca = estado => env.DB.prepare("UPDATE facturas_envios SET estado = ? WHERE id = ?").bind(estado, e.envio).run(), quita = () => env.DB.prepare("DELETE FROM facturas_envios WHERE id = ?").bind(e.envio).run();
  let f, pdf; try { f = await lee(); pdf = await pdfDe(env, f); } catch (x) { await quita(); throw x; }
  try { await enviaFactura(env, { nombre: JSON.parse(f.datos).emisor.nombre, para, asunto, texto, pdf, archivo: `${archivoDe(f)}.pdf` }); }
  catch (x) {
    console.error("envío de factura", x.message);
    if (x.estado && x.estado < 500) { await quita(); throw new Dato(x.estado === 400 ? "El servicio de correo no ha aceptado el mensaje. Revisa la dirección. No se ha enviado." : "El servicio de correo no deja enviar ahora. No se ha enviado: inténtalo más tarde.", 502); }
    await marca("dudosa"); throw new Dato("El servicio de correo no ha contestado y no sabemos si ha salido. Mira si te ha llegado la copia antes de enviarla otra vez.", 502);
  }
  await marca("enviada");
  return { ok: true, para };
}

async function reparte(req, env, p) {
  const m = req.method, cuerpo = async () => { const t = await req.text(); if (t.length > 120000) throw new Dato("Son demasiados datos.", 413); try { return JSON.parse(t); } catch { throw new Dato("Datos no válidos."); } };
  if (p[0] === "datos" && m === "GET") return json(await todo(env));
  if (p[0] === "emitir" && m === "POST") return json(await emite(env, await cuerpo()));
  if (p[0] === "corregir" && m === "POST") return json(await corrige(env, await cuerpo()));
  if (p[0] === "enviar" && m === "POST") return json(await envia(env, await cuerpo()));
  if (p[0] === "emisor" && m === "PUT") { const antes = await lee(env, "factura:emisor"); await pon(env, "factura:emisor", { ...emisorValido(await cuerpo()), inicial: antes?.inicial || 1 }); return json({ ok: true }); }
  if (p[0] === "pdf" && m === "GET" && ID.test(p[1])) {
    const f = await env.DB.prepare("SELECT * FROM facturas WHERE id = ?").bind(p[1]).first(); if (!f) throw new Dato("Esa factura no existe.", 404);
    const v = p[2] && await env.DB.prepare("SELECT pdf FROM facturas_versiones WHERE factura = ? AND version = ?").bind(p[1], Number(p[2])).first(); if (p[2] && !v) throw new Dato("Esa versión no existe.", 404);
    const nombre = archivoDe(f) + (v ? ` version ${Number(p[2])}` : "");
    return new Response(Uint8Array.from(atob(v ? v.pdf : await pdfDe(env, f)), c => c.charCodeAt(0)), { headers: { ...cab, "content-type": "application/pdf", "content-disposition": `attachment; filename="${nombre}.pdf"` } });
  }
  if (p[0] === "clientes" && ID.test(p[1])) {
    const clave = `factura:cliente:${p[1]}`;
    if (m === "PUT") { const c = await cuerpo(); await pon(env, clave, { ...persona(c, "del cliente"), correo: correoDe(c?.correo, "el correo del cliente", { obliga: false }) }); return json({ ok: true }); }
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
