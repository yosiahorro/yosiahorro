// Firmar a distancia: el comercial envía un enlace, y el cliente comprueba quién es, completa sus datos y firma en su aparato.
// Nada sale hacia la compañía ni hacia el CRM hasta que el cliente firma. Entonces sigue el mismo camino que cualquier contrato.
import { resultadoDe } from "./analisis.js";
import { enviaFirma } from "./correo.js";
import { cupsValido, idTarifa, ofertas, vaAlCrm } from "./crm.js";
import { deQuien, suyo } from "./equipo.js";
import { abierto, borra, cifValido, CORREO, contratoDe, contratoYa, deCasa, Fallo, huella, ibanValido, json, nifValido } from "./index.js";
import { cpValido } from "./lugar.js";
import { et, esc, fecha } from "./pagina.js";
import { fuentes, tarifaDeEstudio, tituloVarios } from "./tarifa.js";

const HORA = 3600e3, INTENTOS = 5, VECES = 5;
export const PLAZO = 72 * HORA; // como la duración de la oferta: 3 días
const cuerpo = async req => { if (!(Number(req.headers.get("content-length")) <= 550000)) throw new Fallo(413, "Solicitud demasiado grande."); const e = await req.json().catch(() => null); if (!e || typeof e !== "object") throw new Fallo(400, "Solicitud no válida."); return e; };
// Cómo está un enlace, mirando también el reloj y los intentos
export const estadoDe = (f, ahora = Date.now()) => f.estado !== "enviado" ? f.estado : f.caduca <= ahora ? "caducado" : f.intentos >= INTENTOS ? "bloqueado" : "enviado";
const ESTADO = { enviado: ["Esperando la firma", "am"], firmado: ["Firmado", "ve"], caducado: ["Caducado", "gr"], bloqueado: ["Bloqueado", "ro"], anulado: ["Anulado", "gr"] };

// ---------- En el panel ----------
// Lo que ya sabe el comercial. Solo son obligatorios el nombre, el correo y el móvil; el resto puede ponerlo el cliente
function previoDe(e, negocio) {
  const t = (k, max) => { const v = typeof e[k] === "string" ? e[k].replace(/[\u0000-\u001f\u007f]/g, " ").trim() : ""; if (v.length > max) throw new Fallo(400, `Revisa el dato: ${k}.`); return v; };
  const p = { tipo: negocio ? e.tipo === "sociedad" ? "sociedad" : "autonomo" : "", nombre: t("nombre", 120), nif: t("nif", 14), representante: t("representante", 120), firmanteNif: t("firmanteNif", 14), correo: t("correo", 200), telefono: t("telefono", 9), iban: t("iban", 24), cups: t("cups", 22), calle: t("calle", 150), numero: t("numero", 20), piso: t("piso", 20), cp: t("cp", 5), municipio: t("municipio", 80) };
  if (p.nombre.length < (p.tipo === "sociedad" ? 3 : 5)) throw new Fallo(400, "Escribe el nombre del cliente.");
  if (!CORREO.test(p.correo)) throw new Fallo(400, "Revisa el correo.");
  if (!/^[67]\d{8}$/.test(p.telefono)) throw new Fallo(400, "Revisa el móvil.");
  for (const [k, vale, n] of [["nif", p.tipo === "sociedad" ? cifValido : nifValido, p.tipo === "sociedad" ? "CIF" : "DNI"], ["firmanteNif", nifValido, "DNI del representante"], ["iban", ibanValido, "IBAN"], ["cups", cupsValido, "CUPS"], ["cp", cpValido, "código postal"]]) if (p[k] && !vale(p[k])) throw new Fallo(400, `Revisa el ${n}, o déjalo en blanco.`);
  return p;
}
// Con varios suministros, la oferta y lo que ya sabe de cada uno
async function suministrosDe(env, origen, e) {
  const l = e.suministros, di = e.datos?.direcciones; if (!Array.isArray(l) || !l.length || l.length > 50 || !Array.isArray(di) || di.length !== l.length) throw new Fallo(400, "Revisa los suministros.");
  const de = await fuentes(env, origen), sale = [];
  for (const [i, s] of l.entries()) {
    const tarifa = await tarifaDeEstudio(env, origen, s?.tarifa, s?.anual, undefined, de); if (!tarifa) throw new Fallo(409, "Los precios de alguna oferta acaban de cambiar. Recarga la página y vuelve a elegirla.");
    const nombre = String(s.nombre ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 40) || `Suministro ${i + 1}`; let d;
    try { d = direccionDe(di[i] || {}); } catch (x) { throw x instanceof Fallo ? new Fallo(400, `${nombre}: ${x.message[0].toLowerCase()}${x.message.slice(1)}`) : x; }
    sale.push({ nombre, tarifa, anual: tarifa.anual, potencia: s.potencia === "mas10" ? "mas10" : "hasta10", direccion: d });
  }
  return sale;
}
function direccionDe(e) {
  const p = {}; for (const [k, max] of [["cups", 22], ["calle", 150], ["numero", 20], ["piso", 20], ["cp", 5], ["municipio", 80]]) { p[k] = typeof e[k] === "string" ? e[k].replace(/[\u0000-\u001f\u007f]/g, " ").trim() : ""; if (p[k].length > max) throw new Fallo(400, `Revisa el dato: ${k}.`); }
  if (p.cups && !cupsValido(p.cups)) throw new Fallo(400, "Revisa el CUPS, o déjalo en blanco."); if (p.cp && !cpValido(p.cp)) throw new Fallo(400, "Revisa el código postal, o déjalo en blanco.");
  return p;
}
const paraPanel = f => f && { id: f.solicitud, estado: estadoDe(f), nombre: f.nombre, correo: f.correo, enviada: f.enviada, caduca: f.caduca, abierta: f.abierta, prueba: f.modo === "prueba" };
// Deja de valer y se borra lo que llevaba. La fila queda unos días para saber qué pasó
async function cierra(env, f, estado) {
  const { meta } = await env.DB.prepare("UPDATE firmas SET estado = ?, previo = '', token = '' WHERE solicitud = ? AND estado IN ('preparando', 'enviado')").bind(estado, f.solicitud).run();
  if (meta.changes) await borra(env, f.solicitud);
}
export async function enlaces(req, env, url, p, y) {
  if (!p.length && req.method === "GET") return json({ firma: paraPanel(await env.DB.prepare(`SELECT * FROM firmas WHERE copia = ? AND estado <> 'preparando' AND ${suyo(y, "canal")} ORDER BY creada DESC LIMIT 1`).bind(url.searchParams.get("estudio") || "", y.v).first()) });
  if (req.method !== "POST") throw new Fallo(404, "No existe.");
  if (!abierto(env)) throw new Fallo(503, "Los contratos están cerrados ahora mismo.");
  if (!p.length) {
    const e = await cuerpo(req), c = await env.DB.prepare(`SELECT id, canal, json_extract(datos, '$.campos.solicitud') sol FROM comparativas WHERE id = ? AND ${suyo(y, "canal")}`).bind(String(e.estudio), y.v).first();
    if (!c) throw new Fallo(404, "Este estudio ya no está. Vuelve a guardarlo.");
    const { ya, sigue } = await contratoYa(env, c); if (sigue) return json({ error: "Este cliente ya tiene un contrato pedido.", ir: `/panel/${ya.id}` }, 409);
    const varios = e.suministros ? await suministrosDe(env, url.origin, e) : null, tarifa = varios ? varios[0].tarifa : await tarifaDeEstudio(env, url.origin, e.tarifa, e.anual); if (!tarifa) throw new Fallo(409, "Los precios de esta oferta acaban de cambiar. Recarga la página y vuelve a elegirla.");
    const datos = previoDe(e.datos || {}, varios ? varios.some(s => s.tarifa.ambito === "negocio") : tarifa.ambito === "negocio"), id = crypto.randomUUID(), token = crypto.randomUUID() + crypto.randomUUID(), ahora = Date.now(); if (datos.tipo === "sociedad" && varios?.some(s => s.tarifa.ambito === "hogar")) throw new Fallo(400, deCasa());
    const previo = { datos, ...varios ? { suministros: varios } : { tarifa, anual: tarifa.anual, potencia: e.potencia === "mas10" ? "mas10" : "hasta10" }, estudio: (await resultadoDe(env, c.id))?.id, via: ya ? JSON.parse(ya.datos).via : { origen: "panel" }, tiene: [] };
    await env.DB.batch([env.DB.prepare("INSERT INTO solicitudes (id, tipo, modo, creada, token, datos, canal) VALUES (?, 'contrato', ?, ?, ?, '{}', ?)").bind(id, env.MODO, ahora, await huella(token), c.canal),
      env.DB.prepare("INSERT INTO firmas (solicitud, modo, canal, copia, nombre, correo, oferta, creada, caduca, previo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, env.MODO, c.canal, c.id, datos.nombre, datos.correo, varios ? tituloVarios(varios) : `${tarifa.datos.compania}, ${tarifa.datos.tarifa}`, ahora, ahora + PLAZO, JSON.stringify(previo))]);
    return json({ id, token }, 201); // para subir los documentos que ya tenga
  }
  const f = await env.DB.prepare(`SELECT * FROM firmas WHERE solicitud = ? AND ${suyo(y, "canal")}`).bind(p[0], y.v).first(), form = /form/.test(req.headers.get("content-type") || "");
  const fin = o => form ? new Response(null, { status: 303, headers: { location: "/panel/solicitudes#firmas" } }) : json(o);
  if (!f || p.length !== 2) throw new Fallo(404, "Este enlace ya no existe.");
  if (p[1] === "anular") { await cierra(env, f, "anulado"); return fin({ ok: true }); }
  if (p[1] !== "enviar") throw new Fallo(404, "No existe.");
  if (!["preparando", "enviado"].includes(f.estado) || f.caduca <= Date.now()) { if (form) return fin(); throw new Fallo(409, "Este enlace ya no vale. Envía uno nuevo."); }
  if (f.veces >= VECES) { if (form) return fin(); throw new Fallo(429, "Ya se lo has enviado 5 veces. Anúlalo y prepara otro si hace falta."); }
  // Cada envío lleva un enlace nuevo: el anterior deja de valer
  const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", ""), ahora = Date.now(), previo = JSON.parse(f.previo), firma = JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(`firma:${f.canal || ""}`).first())?.valor || "{}");
  if (f.estado === "preparando") previo.tiene = (await env.DB.prepare("SELECT DISTINCT campo FROM archivos WHERE solicitud = ? AND tipo <> ''").bind(f.solicitud).all()).results.map(r => r.campo);
  try { await enviaFirma(env, { ...f, caduca: ahora + PLAZO, enlace: `${env.WEB}/firma#${token}`, energia: previo.tarifa?.energia, suministros: previo.suministros?.map(s => s.tarifa.energia), de: firma.gestor || "", falta: previo.tiene }); }
  catch (x) { console.error("correo de firma", x.message); if (form) return fin(); throw new Fallo(502, "No ha salido el correo. Inténtalo dentro de unos minutos."); }
  await env.DB.prepare("UPDATE firmas SET estado = 'enviado', token = ?, enviada = ?, caduca = ?, intentos = 0, veces = veces + 1, previo = ? WHERE solicitud = ?").bind(await huella(token), ahora, ahora + PLAZO, JSON.stringify(previo), f.solicitud).run();
  // Un solo enlace vivo por estudio
  const { results } = await env.DB.prepare("SELECT solicitud FROM firmas WHERE copia = ? AND solicitud <> ? AND estado IN ('preparando', 'enviado')").bind(f.copia, f.solicitud).all(); for (const o of results) await cierra(env, o, "anulado");
  return fin({ ok: true, caduca: ahora + PLAZO, prueba: f.modo === "prueba" });
}
// Lista de encima de Solicitudes. Los firmados salen unos días, y además están abajo como una solicitud más
export async function listaFirmas(env, y) {
  const { results } = await env.DB.prepare(`SELECT * FROM firmas WHERE estado IN ('enviado', 'firmado', 'caducado') AND coalesce(firmada, caduca) > ? AND ${suyo(y, "canal")} ORDER BY estado = 'enviado' DESC, creada DESC LIMIT 30`).bind(Date.now() - PLAZO, y.v).all();
  if (!results.length) return "";
  const b = (f, a, t, c = "g") => `<form method="post" action="/panel/contratar/enlaces/${f.solicitud}/${a}"><button class="${c}">${t}</button></form>`;
  return `<section id="firmas" style="margin-bottom:28px"><h2 style="margin-top:0">Enviados para firmar</h2><ul class="fs">${results.map(f => { const e = estadoDe(f), q = deQuien(y, f.canal), nombre = esc(f.nombre);
    return `<li class="fx ${e === "firmado" ? "ve" : e === "caducado" ? "gr" : ""}"><div>${e === "firmado" ? `<a href="/panel/${f.solicitud}">${nombre}</a>` : `<b style="font:700 19px/1.25 Gabarito,sans-serif">${nombre}</b>`}<small>${esc(f.correo)}</small></div><div>${esc(f.oferta)}${q ? `<small>Lo lleva <b>${esc(q)}</b></small>` : ""}</div><div>${et(...ESTADO[e])} ${f.modo === "prueba" ? et("Prueba", "gr") : ""}<small>${e === "firmado" ? `El ${fecha(f.firmada)}` : e === "caducado" ? `El ${fecha(f.caduca)}. Envíalo otra vez desde su estudio` : e === "bloqueado" ? "Falló 5 veces las cifras de su móvil" : `${f.abierta ? "Lo ha abierto. " : ""}Vale hasta el ${fecha(f.caduca)}`}</small></div><div class="bs">${["enviado", "bloqueado"].includes(e) ? (f.veces < VECES ? b(f, "enviar", "Enviar otra vez") : "") + b(f, "anular", "Anular", "b") : ""}</div></li>`; }).join("")}</ul></section>`;
}

// ---------- Lo que ve el cliente ----------
const CIERRE = { firmado: "Ya has firmado con este enlace. No tienes que hacer nada más.", caducado: "Este enlace ha caducado. Pide uno nuevo a quien te hizo el estudio.", bloqueado: "Hemos bloqueado este enlace porque las cifras no coincidían. Pide uno nuevo a quien te hizo el estudio." };
export async function firmaCliente(req, env, url, p) {
  if (p.length !== 1 || req.method !== "POST" || !["abre", "datos", "firmar"].includes(p[0])) throw new Fallo(404, "No existe.");
  const { success } = await env.LIMITE.limit({ key: `firma:${req.headers.get("cf-connecting-ip") || "sin-ip"}` }); if (!success) throw new Fallo(429, "Demasiados intentos seguidos. Espera un minuto.");
  const e = await cuerpo(req), h = /^[0-9a-f]{64}$/.test(e.token) && await huella(e.token), f = h && await env.DB.prepare("SELECT * FROM firmas WHERE token = ?").bind(h).first();
  if (!f) throw new Fallo(404, "Este enlace ya no vale. Mira si tienes un correo más reciente, o pide uno nuevo.", "cerrado");
  const estado = estadoDe(f); if (estado !== "enviado") throw new Fallo(410, CIERRE[estado] || CIERRE.caducado, "cerrado");
  if (p[0] === "abre") return json({ ok: true }); // sin comprobar quién es no se enseña nada, ni el nombre
  const v = JSON.parse(f.previo);
  // El intento se cuenta antes de mirar: varias peticiones a la vez no dan intentos de más
  const n = await env.DB.prepare("UPDATE firmas SET intentos = intentos + 1 WHERE solicitud = ? AND intentos < ? RETURNING intentos").bind(f.solicitud, INTENTOS).first();
  if (!n) throw new Fallo(410, CIERRE.bloqueado, "cerrado");
  if (String(e.cifras) !== v.datos.telefono.slice(-4)) { const q = INTENTOS - n.intentos; if (!q) throw new Fallo(410, CIERRE.bloqueado, "cerrado"); throw new Fallo(403, `No coincide con el móvil que nos diste. Te ${q === 1 ? "queda 1 intento" : `quedan ${q} intentos`}.`); }
  await env.DB.prepare("UPDATE firmas SET intentos = 0, abierta = coalesce(abierta, ?) WHERE solicitud = ?").bind(Date.now(), f.solicitud).run();
  const l = v.suministros, t = v.tarifa ?? l[0].tarifa, van = l && await ofertas(env), crm = l ? l.some(s => !s.tarifa.mano && van.includes(idTarifa(s.tarifa))) : await vaAlCrm(env, t);
  if (p[0] === "datos") return json({ datos: l ? { ...v.datos, direcciones: l.map(s => s.direccion) } : v.datos, ...l ? { suministros: l.map(s => ({ nombre: s.nombre, energia: s.tarifa.energia, compania: s.tarifa.datos.compania, tarifa: s.tarifa.datos.tarifa, anual: s.anual || null })) } : {}, negocio: l ? l.some(s => s.tarifa.ambito === "negocio") : t.ambito === "negocio", casa: !!l && l.some(s => s.tarifa.ambito === "hogar"), oferta: f.oferta, energia: t.energia, anual: v.anual || null, auto: crm, tiene: v.tiene, prueba: f.modo === "prueba" });
  const de = x => ({ tarifa: { ...x.tarifa, mesPrecio: x.tarifa.datos.mesPrecio }, anual: x.anual, potencia: x.potencia });
  const d = await contratoDe(env, url.origin, l ? { ...e, suministros: l.map(s => ({ nombre: s.nombre, ...de(s) })) } : { ...e, suministros: undefined, ...de(v) });
  if (l ? l.some((s, i) => !s.tarifa.mano && d.suministros[i].tarifa.mano) : !t.mano && d.tarifa.mano) throw new Fallo(409, "Los precios de esta oferta han cambiado desde que te la enviamos. No se ha enviado nada: pide un estudio nuevo.");
  const token = crypto.randomUUID() + crypto.randomUUID(), ahora = Date.now();
  Object.assign(d, { copia: f.copia, estudio: v.estudio, via: v.via, distancia: { correo: f.correo, enviada: f.enviada, firmada: ahora } });
  // Si lo intentó antes y se cortó, se quitan los documentos que subió entonces
  const { results: viejos } = await env.DB.prepare("SELECT clave FROM archivos WHERE solicitud = ? AND campo NOT IN (SELECT value FROM json_each(?))").bind(f.solicitud, JSON.stringify(v.tiene)).all();
  if (viejos.length) { await env.ARCHIVOS.delete(viejos.map(x => x.clave)); await env.DB.prepare("DELETE FROM archivos WHERE clave IN (SELECT value FROM json_each(?))").bind(JSON.stringify(viejos.map(x => x.clave))).run(); }
  const { meta } = await env.DB.prepare("UPDATE solicitudes SET datos = ?, token = ?, creada = ? WHERE id = ? AND estado = 'incompleta'").bind(JSON.stringify(d), await huella(token), ahora, f.solicitud).run();
  if (!meta.changes) throw new Fallo(410, CIERRE.firmado, "cerrado");
  return json({ id: f.solicitud, token }, 201);
}
// Al terminar un contrato: su enlace queda firmado, y cualquier otro del mismo estudio deja de valer
export async function firmado(env, s) {
  const { copia } = JSON.parse(s.datos); if (!copia) return;
  await env.DB.prepare("UPDATE firmas SET estado = 'firmado', firmada = ?, previo = '' WHERE solicitud = ? AND estado = 'enviado'").bind(Date.now(), s.id).run();
  const { results } = await env.DB.prepare("SELECT solicitud FROM firmas WHERE copia = ? AND solicitud <> ? AND estado IN ('preparando', 'enviado')").bind(copia, s.id).all(); for (const o of results) await cierra(env, o, "anulado");
}
// Cada hora. Se deja una hora de margen por si alguien estaba firmando justo al caducar
export async function caducanFirmas(env, ahora = Date.now()) {
  const { results } = await env.DB.prepare("SELECT solicitud FROM firmas WHERE (estado = 'enviado' AND caduca < ?1 - 3600000) OR (estado = 'preparando' AND creada < ?1 - 3600000) LIMIT 200").bind(ahora).all();
  for (const f of results) await cierra(env, f, "caducado");
  await env.DB.prepare("DELETE FROM firmas WHERE estado NOT IN ('preparando', 'enviado') AND caduca < ?").bind(ahora - 7 * 24 * HORA).run();
}
