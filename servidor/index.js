// Servidor de YoSíAhorro: recibe solicitudes, guarda los documentos en privado, avisa por correo y muestra el panel.
import { createRemoteJWKSet, jwtVerify } from "jose";
import { paginaMarcador } from "./marcador.js";
import { actualizaMercado, datosMercado } from "./mercado.js";
import { notificaciones, notificaNueva } from "./notifica.js";
import { imagenOferta, leeOferta, paginaOferta } from "./oferta.js";
import { baja, bajasDeBrevo, caducan, conservaSolicitud, entra, enviaAprobados, panelAvisos, panelClientes, preparaAvisos, seguimiento, validaAvisos } from "./clientes.js";
import { anotaSolicitud, botones, caducaAnalisis, enlazaEstudio, etResultado, marcaNavegador, mide, panelAnalisis, RESULTADO, resultadoDe, suelta, viaDe } from "./analisis.js";
import { caducanComparativas, estudio } from "./estudio.js";
import { cajaPase, conMenu, deQuien, filtroDe, identifica, opcionesDe, panelEquipo, suyo } from "./equipo.js";
import { cabecera, contiene, filtros, hoja, palabras, pie, uno, vuelta } from "./lista.js";
import { facturas } from "./facturas.js";
import { caducanFirmas, enlaces, firmaCliente, firmado, listaFirmas } from "./firma.js";
import { informe } from "./informe.js";
import { inicio } from "./inicio.js";
import { cpValido, lugarDe } from "./lugar.js";
import { accionEnvio, cupsValido, encola, envia, envioDe, estadoParte, idTarifa, ofertas, panelEnvio, partesDe, pidePotencia, reintenta, sincroniza, textoEnvio, vaAlCrm } from "./crm.js";
import { paginaApp } from "./app.js";
import { cifras, esc, et, fecha, fila as filaDe, hace, llama, pagina, vacio } from "./pagina.js";
import { buscaTarifa, enHtml, fuentes, tarifaDeEstudio, enTexto, titulo, tituloVarios } from "./tarifa.js";

const VERSION_TEXTO = "2026-12-27"; // Cambiar cuando cambie el texto de la autorización
const VERSION_TEXTO_CRM = "2026-12-28, con empresa colaboradora"; // El de las ofertas que van al CRM
const VERSION_TEXTO_PANEL = "2026-12-27, con CUPS y dirección"; // El de un contrato pedido desde un estudio que no va al CRM
const MAX_ARCHIVO = 12 * 1024 * 1024, MAX_ARCHIVOS = 10, MAX_SUMINISTROS = 50, HORA = 3600e3;
const CAMPOS = { contrato: ["dni-delante", "dni-detras", "factura"], negocio: ["factura"], llamada: [] };
const NEGOCIOS = ["Bar o restaurante", "Tienda", "Oficina", "Taller", "Industria", "Comunidad", "Sin indicar"];

export const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export class Fallo extends Error { constructor(estado, texto, codigo) { super(texto); this.estado = estado; this.codigo = codigo; } }
export const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
export const huella = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("");
export const abierto = env => env.MODO === "prueba" || env.MODO === "real";

export function ibanValido(v) {
  if (!/^ES\d{22}$/.test(v)) return false;
  let resto = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) resto = Number(String(resto) + parseInt(c, 36)) % 97;
  return resto === 1;
}
// Reconoce el archivo por su contenido, no por lo que diga el navegador
export function tipoReal(b) {
  const t = String.fromCharCode(...b.slice(0, 16));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (t.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (t.startsWith("%PDF-")) return "application/pdf";
  if (t.startsWith("RIFF") && t.slice(8, 12) === "WEBP") return "image/webp";
  if (t.slice(4, 8) === "ftyp" && /^(heic|heix|hevc|mif1|msf1|heim|heis)/.test(t.slice(8, 12))) return "image/heic";
  return null;
}

export const nifValido = v => { const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v); return !!m && (m[1] + m[2]).length === 8 && "TRWAGMYFPDXBNJZSQVHLCKE"[Number(({ X: 0, Y: 1, Z: 2 }[m[1]] ?? "") + m[2]) % 23] === m[3]; };
export function cifValido(v) {
  const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v);
  if (!m) return false;
  const suma = [...m[2]].reduce((t, c, i) => { const n = c * (i % 2 ? 1 : 2); return t + (n > 9 ? n - 9 : n); }, 0), d = (10 - suma % 10) % 10, letra = "JABCDEFGHI"[d];
  return /[NPQRSW]/.test(m[1]) ? m[3] === letra : /[ABEH]/.test(m[1]) ? m[3] === String(d) : m[3] === String(d) || m[3] === letra;
}
// Quién contrata cuando la oferta es de negocio
export function titularValido(t) {
  const txt = v => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "", s = t?.tipo === "sociedad";
  if (!s && t?.tipo !== "autonomo") throw new Fallo(400, "Marca si eres sociedad o autónomo.");
  const r = { tipo: t.tipo, nombre: txt(t.nombre), nif: txt(t.nif) };
  if (r.nombre.length < 3 || r.nombre.length > 120) throw new Fallo(400, s ? "Revisa la razón social." : "Revisa el nombre.");
  if (!(s ? cifValido : nifValido)(r.nif)) throw new Fallo(400, `Revisa el ${s ? "CIF" : "NIF"}.`);
  if (s) { r.representante = txt(t.representante); if (r.representante.length < 5 || r.representante.length > 120) throw new Fallo(400, "Revisa el nombre del representante."); }
  return r;
}

// Lo que pide un CRM y no viene escrito en los documentos: titular, CUPS y dirección del suministro
export function paraCrm(e, titular, tarifa) {
  const txt = v => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "", r = {};
  if (titular?.tipo === "sociedad") {
    r.firmanteNif = txt(e.firmanteNif);
    if (!nifValido(r.firmanteNif)) throw new Fallo(400, "Revisa el DNI del representante.");
  }
  if (!titular) {
    r.nombre = txt(e.nombre); r.nif = txt(e.nif);
    if (r.nombre.length < 5 || r.nombre.length > 120) throw new Fallo(400, "Revisa el nombre y los apellidos.");
    if (!nifValido(r.nif)) throw new Fallo(400, "Revisa el número del DNI.");
  }
  const s = r.suministro = { cups: txt(e.suministro?.cups), calle: txt(e.suministro?.calle), numero: txt(e.suministro?.numero), piso: txt(e.suministro?.piso), cp: txt(e.suministro?.cp), municipio: txt(e.suministro?.municipio) };
  if (!cupsValido(s.cups)) throw new Fallo(400, "Revisa el CUPS.");
  if (s.calle.length < 3 || s.calle.length > 150 || !s.numero || s.numero.length > 20 || s.piso.length > 20) throw new Fallo(400, "Revisa la dirección.");
  if (!cpValido(s.cp)) throw new Fallo(400, "Revisa el código postal.");
  if (s.municipio.length < 2 || s.municipio.length > 80) throw new Fallo(400, "Revisa el municipio.");
  if (tarifa && pidePotencia(tarifa)) {
    if (!["hasta10", "mas10"].includes(e.suministro?.potencia)) throw new Fallo(400, "Elige tu potencia contratada.");
    s.potencia = e.suministro.potencia;
  }
  return r;
}

function valida(e) {
  if (!e || typeof e !== "object" || !Object.hasOwn(CAMPOS, e.tipo)) throw new Fallo(400, "Solicitud no válida.");
  if (e.acepta !== true) throw new Fallo(400, "Falta aceptar las condiciones.");
  const txt = (k, max, obliga = false) => {
    const v = typeof e[k] === "string" ? e[k].replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
    if (v.length > max || (obliga && !v)) throw new Fallo(400, `Revisa el dato: ${k}.`);
    return v;
  };
  const d = { oferta: txt("oferta", 160), comparativa: txt("comparativa", 240), telefono: txt("telefono", 9, true), texto: VERSION_TEXTO };
  if (e.tipo !== "negocio") d.avisos = validaAvisos(e); // null si no ha marcado la casilla
  if (!(e.tipo === "contrato" ? /^[67]\d{8}$/ : /^[6-9]\d{8}$/).test(d.telefono)) throw new Fallo(400, "Revisa el teléfono.");
  if (e.tipo !== "contrato") {
    d.nombre = txt("nombre", 120, true);
    d.cp = txt("cp", 5); // vacío si llega de una página abierta antes de que se pidiera
    if (d.cp && !cpValido(d.cp)) throw new Fallo(400, "Revisa el código postal.");
    if (d.avisos) { d.correo = txt("correo", 200, true); if (!CORREO.test(d.correo)) throw new Fallo(400, "Revisa el correo."); }
    if (e.tipo === "negocio") d.negocio = NEGOCIOS.includes(e.negocio) ? e.negocio : "Sin indicar";
    return d;
  }
  if (!e.elegida) throw new Fallo(400, "Elige la oferta que quieres contratar.");
  d.correo = txt("correo", 200, true); d.iban = txt("iban", 24, true); d.firmaNombre = txt("firmaNombre", 120);
  if (!CORREO.test(d.correo)) throw new Fallo(400, "Revisa el correo.");
  if (!ibanValido(d.iban)) throw new Fallo(400, "Revisa el IBAN.");
  const f = typeof e.firma === "string" ? e.firma : "";
  if (f && (f.length > 400000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(f))) throw new Fallo(400, "Firma no válida.");
  if (!f && d.firmaNombre.length < 5) throw new Fallo(400, "Falta la firma.");
  d.firma = f;
  return d;
}

// Lo que lleva un contrato que sale de un estudio, firme el cliente aquí o a distancia. e: lo escrito y firmado, con la tarifa del estudio
// Con varios suministros, e.suministros: [{ nombre, tarifa, anual, potencia }] y e.direcciones, en el mismo orden. Una firma para todos
export async function contratoDe(env, origen, e) {
  if (e.suministros) return variosDe(env, origen, e);
  const d = valida({ ...e, tipo: "contrato", elegida: e.tarifa, avisos: undefined }); delete d.avisos; delete d.comparativa;
  if (!d.firma) throw new Fallo(400, "Falta la firma del cliente.");
  const t = d.tarifa = await tarifaDeEstudio(env, origen, e.tarifa, e.anual), crm = await vaAlCrm(env, t);
  // La autorización que ha firmado dice si sus datos van a la empresa colaboradora: si no coincide, tiene que firmar la otra
  if (!t || crm !== (e.auto === true)) throw new Fallo(409, "Los precios de esta oferta acaban de cambiar. Recarga la página y vuelve a intentarlo.");
  if (t.ambito === "negocio") d.titular = titularValido(e.titular);
  return Object.assign(d, paraCrm({ ...e, suministro: { ...e.direccion, potencia: e.potencia } }, d.titular, t), { oferta: titulo(t), texto: crm ? VERSION_TEXTO_CRM : VERSION_TEXTO_PANEL });
}
export const deCasa = () => "Las tarifas de hogar tienen que ir a nombre de una persona, no de una sociedad. Deja fuera esos suministros y haz su contrato aparte."; // función: Cloudflare no admite exportar un texto desde aquí
async function variosDe(env, origen, e) {
  const l = e.suministros, di = e.direcciones; if (!Array.isArray(l) || !l.length || l.length > MAX_SUMINISTROS || !Array.isArray(di) || di.length !== l.length) throw new Fallo(400, "Revisa los suministros.");
  const d = valida({ ...e, tipo: "contrato", elegida: true, avisos: undefined }); delete d.avisos; delete d.comparativa; if (!d.firma) throw new Fallo(400, "Falta la firma del cliente.");
  const [de, crm] = await Promise.all([fuentes(env, origen), ofertas(env)]), sale = []; let auto = false;
  for (const [i, s] of l.entries()) {
    const nombre = (typeof s?.nombre === "string" ? s.nombre.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 40) : "") || `Suministro ${i + 1}`, tarifa = await tarifaDeEstudio(env, origen, s?.tarifa, s?.anual, undefined, de);
    if (!tarifa) throw new Fallo(409, `Los precios de «${nombre}» acaban de cambiar. Recarga la página y vuelve a intentarlo.`);
    auto ||= !tarifa.mano && crm.includes(idTarifa(tarifa));
    // Con alguno de negocio, el titular lleva sus datos. Los de hogar van a nombre de esa misma persona
    if (l.some(x => x?.tarifa?.ambito === "negocio")) d.titular ??= titularValido(e.titular);
    if (tarifa.ambito === "hogar" && d.titular?.tipo === "sociedad") throw new Fallo(400, deCasa());
    let x; try { x = paraCrm({ ...e, suministro: { ...di[i], potencia: s.potencia } }, d.titular, tarifa); } catch (y) { throw y instanceof Fallo && /CUPS|dirección|postal|municipio|potencia/.test(y.message) ? new Fallo(400, `${nombre}: ${y.message[0].toLowerCase()}${y.message.slice(1)}`) : y; }
    const { suministro, ...suyo } = x; if (sale.some(o => o.suministro.cups === suministro.cups)) throw new Fallo(400, `El CUPS de «${nombre}» está repetido.`);
    Object.assign(d, suyo); sale.push({ nombre, tarifa, suministro });
  }
  if (auto !== (e.auto === true)) throw new Fallo(409, "Los precios de esta oferta acaban de cambiar. Recarga la página y vuelve a intentarlo.");
  return Object.assign(d, { suministros: sale, oferta: tituloVarios(sale), texto: auto ? VERSION_TEXTO_CRM : VERSION_TEXTO_PANEL });
}
// Los documentos que lleva una solicitud. Con varios suministros, una factura de cada uno
const camposDe = s => { const l = s.tipo === "contrato" && JSON.parse(s.datos).suministros; return l ? ["dni-delante", "dni-detras", ...l.map((_, i) => `factura-${i + 1}`)] : CAMPOS[s.tipo]; };
// Un contrato por estudio, salvo que el CRM rechazara el anterior. c: { sol, canal } del estudio
export async function contratoYa(env, c) {
  const ya = c.sol && await env.DB.prepare("SELECT s.id, s.tipo, s.datos, e.estado FROM solicitudes s LEFT JOIN envios e ON e.solicitud = s.id WHERE s.id = ? AND s.estado <> 'incompleta' AND s.canal IS ?").bind(c.sol, c.canal).first();
  return { ya, sigue: ya?.tipo === "contrato" && ya.estado !== "rechazado" };
}
// Un contrato pedido desde un estudio del panel, con el cliente delante. Solo se crea la solicitud: los documentos entran después por /api, como los de la web
async function contrata(req, env, url, p, y, ctx) {
  if (p[1] === "enlaces") return enlaces(req, env, url, p.slice(2), y);
  if (p.length === 2 && req.method === "GET") {
    const s = await env.DB.prepare(`SELECT id FROM solicitudes WHERE id = ? AND ${suyo(y, "canal")}`).bind(p[1], y.v).first(), e = s && await envioDe(env, s.id); if (!e) return json({ ya: false });
    if (e.estado === "pendiente" && e.sigue) ctx?.waitUntil(envia(env, s.id).catch(x => console.error("crm", x.message))); // son muchos y van por tandas
    return json({ ya: !["pendiente", "enviando"].includes(e.estado), bien: e.estado === "enviado", texto: `${e.sigue ? "" : `${textoEnvio(e)}. `}${e.motivo}`.trim() });
  }
  if (p.length !== 1 || req.method !== "POST") throw new Fallo(404, "No existe.");
  if (!abierto(env)) throw new Fallo(503, "Los contratos están cerrados ahora mismo.");
  if (!(Number(req.headers.get("content-length")) <= 550000)) throw new Fallo(413, "Solicitud demasiado grande.");
  const e = await req.json().catch(() => null); if (!e || typeof e !== "object") throw new Fallo(400, "Solicitud no válida.");
  const c = await env.DB.prepare(`SELECT id, canal, json_extract(datos, '$.campos.solicitud') sol FROM comparativas WHERE id = ? AND ${suyo(y, "canal")}`).bind(String(e.estudio), y.v).first();
  if (!c) throw new Fallo(404, "Este estudio ya no está. Vuelve a guardarlo.");
  const { ya, sigue } = await contratoYa(env, c); if (sigue) return json({ error: "Este cliente ya tiene un contrato pedido.", ir: `/panel/${ya.id}` }, 409);
  const d = Object.assign(await contratoDe(env, url.origin, e), { copia: c.id, estudio: (await resultadoDe(env, c.id))?.id, via: ya ? JSON.parse(ya.datos).via : { origen: "panel" } });
  const id = crypto.randomUUID(), token = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.prepare("INSERT INTO solicitudes (id, tipo, modo, creada, token, datos, canal) VALUES (?, 'contrato', ?, ?, ?, ?, ?)").bind(id, env.MODO, Date.now(), await huella(token), JSON.stringify(d), c.canal).run();
  return json({ id, token }, 201);
}

// Contratos y llamadas: la tarifa elegida tiene que seguir publicada y con los mismos precios. En un estudio basta con anotarla si existe.
async function conTarifa(env, origen, e, d) {
  if (!e.elegida) return;
  const { tarifa, motivo } = buscaTarifa(await (await env.ASSETS.fetch(`${origen}/tarifas.json`)).json(), e.elegida);
  if (tarifa) { d.tarifa = tarifa; if (e.tipo !== "negocio") d.oferta = titulo(tarifa); if (tarifa.ambito === "negocio") { delete d.avisos; if (e.tipo === "contrato") d.titular = titularValido(e.titular); } if (e.tipo === "contrato" && await vaAlCrm(env, tarifa)) Object.assign(d, paraCrm(e, d.titular, tarifa), { texto: VERSION_TEXTO_CRM }); }
  else if (e.tipo !== "negocio") throw new Fallo(409, motivo === "cambio" ? "Los precios de esta oferta acaban de cambiar. Revisa los nuevos y vuelve a enviarlo." : "Esta oferta ya no está disponible. Elige otra de la lista. No se ha enviado nada.", "oferta");
}

export async function borra(env, id) {
  const { results } = await env.DB.prepare("SELECT clave FROM archivos WHERE solicitud = ?").bind(id).all();
  if (results.length) await env.ARCHIVOS.delete(results.map(r => r.clave));
  await env.DB.batch([suelta(env, id), env.DB.prepare("DELETE FROM archivos WHERE solicitud = ?").bind(id), env.DB.prepare("DELETE FROM envios WHERE solicitud = ?").bind(id), env.DB.prepare("DELETE FROM envios_partes WHERE solicitud = ?").bind(id), env.DB.prepare("DELETE FROM pases WHERE ref = ?").bind(id), env.DB.prepare("DELETE FROM firmas WHERE solicitud = ? AND estado NOT IN ('caducado', 'anulado')").bind(id), env.DB.prepare("DELETE FROM solicitudes WHERE id = ?").bind(id)]);
}

const alCrm = async (env, d) => { if (!d.suministros) return vaAlCrm(env, d.tarifa); const o = await ofertas(env); return d.suministros.some(s => !s.tarifa.mano && o.includes(idTarifa(s.tarifa))); };
// El aviso no lleva nombre, teléfono, DNI ni cuenta: solo dice que hay algo nuevo y dónde verlo
async function avisa(env, s) {
  if (!env.AVISO_DESDE || !env.CORREO) return false;
  const { copia, distancia } = JSON.parse(s.datos), que = distancia ? "Un cliente ha firmado desde su enlace" : s.tipo === "contrato" && copia ? "Contrato firmado desde un estudio" : { contrato: "Quieren un contrato", llamada: "Piden una llamada", negocio: "Un negocio pide un estudio" }[s.tipo];
  const d = JSON.parse(s.datos), crm = await envioDe(env, s.id);
  try {
    await env.CORREO.send({ from: env.AVISO_DESDE, to: env.AVISO_PARA, subject: `${s.modo === "prueba" ? "[Prueba] " : ""}${que} en YoSíAhorro`,
      text: `${que}.\n\n${d.tarifa ? enTexto(d.tarifa) : `Oferta: ${d.oferta || "sin elegir"}`}${d.titular ? `\nTitular: ${d.titular.tipo === "sociedad" ? "sociedad" : "autónomo"}` : ""}${crm ? `\nCRM: ${textoEnvio(crm)}` : ""}\n\nVer los datos en tu panel privado:\n${env.WEB}/panel/${s.id}\n` });
    await env.DB.prepare("UPDATE solicitudes SET avisada = 1 WHERE id = ?").bind(s.id).run();
    return true;
  } catch (e) { console.error("aviso no enviado", s.id, e.message); return false; }
}

// Contratos que no han entrado solos en el CRM, o que el CRM pide corregir
async function alertaCrm(env, ids) {
  if (!env.AVISO_DESDE || !env.CORREO) return;
  await env.CORREO.send({ from: env.AVISO_DESDE, to: env.AVISO_PARA, subject: `${env.MODO === "prueba" ? "[Prueba] " : ""}${ids.length === 1 ? "Un contrato necesita" : `${ids.length} contratos necesitan`} que lo mires en el CRM`,
    text: `No ha entrado solo o el CRM pide corregir algo. En cada solicitud pone lo que pasa:\n\n${ids.map(id => `${env.WEB}/panel/${id}`).join("\n")}\n` });
}

async function api(req, env, ctx, url) {
  if (url.pathname === "/api/estado" && req.method === "GET") return json({ modo: abierto(env) ? env.MODO : "apagado", seguimiento: seguimiento(env), crm: abierto(env) ? await ofertas(env) : [] });
  if (url.pathname === "/api/mercado" && req.method === "GET") {
    const clave = new Request(`${url.origin}/api/mercado`), copia = await caches.default.match(clave);
    if (copia) return copia;
    const r = json(await datosMercado(env));
    r.headers.set("cache-control", "public, max-age=300");
    ctx.waitUntil(caches.default.put(clave, r.clone()));
    return r;
  }
  if (!abierto(env)) throw new Fallo(503, "Los formularios todavía no están abiertos.");
  if (req.headers.get("origin") !== url.origin) throw new Fallo(403, "Petición no permitida.");
  const p = url.pathname.split("/").slice(2);
  if (p[0] === "medir" && p.length === 1 && req.method === "POST") return mide(req, env, url.origin);
  if (p[0] === "firma") return firmaCliente(req, env, url, p.slice(1));
  if (p[0] !== "solicitudes") throw new Fallo(404, "No existe.");

  if (p.length === 1 && req.method === "POST") {
    const { success } = await env.LIMITE.limit({ key: req.headers.get("cf-connecting-ip") || "sin-ip" });
    if (!success) throw new Fallo(429, "Has hecho muchas solicitudes seguidas. Espera un minuto.");
    if (!(Number(req.headers.get("content-length")) <= 450000)) throw new Fallo(413, "Solicitud demasiado grande.");
    const e = await req.json().catch(() => null), d = valida(e), id = crypto.randomUUID(), token = crypto.randomUUID() + crypto.randomUUID();
    if (!seguimiento(env)) delete d.avisos;
    d.via = viaDe(req, e);
    await conTarifa(env, url.origin, e, d);
    await env.DB.prepare("INSERT INTO solicitudes (id, tipo, modo, creada, token, datos) VALUES (?, ?, ?, ?, ?, ?)").bind(id, e.tipo, env.MODO, Date.now(), await huella(token), JSON.stringify(d)).run();
    return json({ id, token }, 201);
  }

  const s = p[1] && await env.DB.prepare("SELECT * FROM solicitudes WHERE id = ? AND estado = 'incompleta' AND creada > ?").bind(p[1], Date.now() - HORA).first();
  if (!s || !s.token || s.token !== await huella(req.headers.get("x-token") || "")) throw new Fallo(404, "La solicitud ha caducado. Vuelve a enviarla.");

  if (p[2] === "archivos" && p.length === 4 && req.method === "PUT") {
    const bytes = Number(req.headers.get("content-length"));
    const esperados = camposDe(s); if (!esperados.includes(p[3])) throw new Fallo(400, "Archivo no esperado.");
    if (!(bytes > 0) || !req.body) throw new Fallo(400, "El archivo está vacío.");
    if (bytes > MAX_ARCHIVO) throw new Fallo(413, "El archivo pesa más de 12 MB.");
    const { n } = await env.DB.prepare("SELECT count(*) n FROM archivos WHERE solicitud = ?").bind(s.id).first();
    if (n >= Math.max(MAX_ARCHIVOS, esperados.length * 3)) throw new Fallo(400, "Demasiados archivos.");
    let nombre = "documento"; try { nombre = decodeURIComponent(req.headers.get("x-nombre") || "").replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(-100) || nombre; } catch { }
    const clave = `${s.id}/${crypto.randomUUID()}`;
    // Se anota antes de subir: si algo falla a medias, la limpieza lo encuentra
    await env.DB.prepare("INSERT INTO archivos (clave, solicitud, campo, nombre, tipo, bytes) VALUES (?, ?, ?, ?, '', ?)").bind(clave, s.id, p[3], nombre, bytes).run();
    await env.ARCHIVOS.put(clave, req.body);
    const o = await env.ARCHIVOS.get(clave, { range: { offset: 0, length: 16 } }), tipo = o && tipoReal(new Uint8Array(await o.arrayBuffer()));
    if (!tipo) {
      await env.ARCHIVOS.delete(clave); await env.DB.prepare("DELETE FROM archivos WHERE clave = ?").bind(clave).run();
      throw new Fallo(415, `"${nombre}" no es una foto ni un PDF.`);
    }
    await env.DB.prepare("UPDATE archivos SET tipo = ? WHERE clave = ?").bind(tipo, clave).run();
    return json({ ok: true });
  }

  if (p[2] === "fin" && p.length === 3 && req.method === "POST") {
    const { results } = await env.DB.prepare("SELECT DISTINCT campo FROM archivos WHERE solicitud = ? AND tipo <> ''").bind(s.id).all(), hay = results.map(r => r.campo);
    if (s.tipo === "contrato" && !camposDe(s).every(c => hay.includes(c))) throw new Fallo(400, "Falta algún documento.");
    if (s.tipo === "negocio" && JSON.parse(s.datos).oferta === "Estudio con factura" && !hay.length) throw new Fallo(400, "Falta la factura.");
    await env.DB.prepare("UPDATE solicitudes SET estado = 'nueva', token = '' WHERE id = ?").bind(s.id).run();
    if (seguimiento(env)) await entra(env, url.origin, s);
    if (JSON.parse(s.datos).copia) { await firmado(env, s).catch(x => console.error("firma", x.message)); await enlazaEstudio(env, s).catch(x => console.error("análisis", x.message)); }
    // El aviso sale después del envío para poder decir cómo ha ido
    if (s.tipo === "contrato" && await alCrm(env, JSON.parse(s.datos))) { await encola(env, s); ctx.waitUntil(envia(env, s.id).catch(x => console.error("crm", x.message)).then(() => avisa(env, s))); }
    else ctx.waitUntil(avisa(env, s));
    ctx.waitUntil(notificaNueva(env, s).catch(x => console.error("notificación", x.message)));
    ctx.waitUntil(anotaSolicitud(env, s).catch(x => console.error("análisis", x.message))); // si falla, la solicitud ya está guardada
    return json({ ok: true });
  }
  throw new Fallo(404, "No existe.");
}

// Vista previa de una oferta compartida. Todo sale de la dirección, así que no se guarda nada.
async function compartida(env, ctx, url) {
  const [, codigo, png] = /^\/oferta\/([a-z0-9-]{1,150})(\.png)?$/.exec(url.pathname) || [], clave = new Request(url.origin + url.pathname);
  const copia = png && await caches.default.match(clave);
  if (copia) return copia;
  const d = codigo && await leeOferta(env, url.origin, codigo);
  if (!d) return png ? Response.redirect(`${url.origin}/vista-previa.jpg`, 302) : new Response(null, { status: 302, headers: { location: "/" } }); // el navegador conserva lo que va tras la almohadilla
  const cab = { "x-content-type-options": "nosniff", "x-robots-tag": "noindex", "cache-control": `public, max-age=${png ? 604800 : 300}` };
  if (!png) return new Response(paginaOferta(url.origin, codigo, d), { headers: { ...cab, "content-type": "text/html; charset=utf-8", "referrer-policy": "strict-origin-when-cross-origin", "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'" } });
  const r = new Response(await imagenOferta(env, url.origin, d), { headers: { ...cab, "content-type": "image/png" } });
  ctx.waitUntil(caches.default.put(clave, r.clone()));
  return r;
}

// ---------- Panel privado ----------
const TIPO = { contrato: "Contrato", llamada: "Llamada", negocio: "Negocio" }, CAMPO = { "dni-delante": "DNI por delante", "dni-detras": "DNI por detrás", factura: "Factura" };
let claves;
export async function quien(req, env) {
  if (!env.ACCESO_EQUIPO || !env.ACCESO_AUD) return null; // sin configurar, cerrado
  const t = req.headers.get("cf-access-jwt-assertion"), emisor = `https://${env.ACCESO_EQUIPO}.cloudflareaccess.com`;
  if (!t) return null;
  claves ??= createRemoteJWKSet(new URL(`${emisor}/cdn-cgi/access/certs`));
  try { return (await jwtVerify(t, claves, { issuer: emisor, audience: env.ACCESO_AUD })).payload.email || null; } catch { return null; }
}

const SIN_ATENDER = 48 * HORA;
// Una solicitud en una lista: quién es, qué quiere, cuánto lleva esperando y qué se puede hacer con ella
export function filaSolicitud(y, s, bs = "") {
  const d = JSON.parse(s.datos), l = lugarDe(d), q = deQuien(y, s.canal), abierta = s.estado === "nueva", crmMal = ["rechazado", "revisar"].includes(s.crm) || s.accion;
  return filaDe({ c: abierta ? "" : ["firma", "contratado"].includes(s.resultado) ? "ve" : "gr", u: `/panel/${s.id}`, nombre: esc(d.nombre || d.titular?.nombre || d.correo) || "Sin nombre", sub: [esc(d.telefono), l && esc(l.texto)].filter(Boolean).join(". "),
    medio: `${esc([d.negocio, d.negocio && d.tarifa ? titulo(d.tarifa) : d.oferta].filter(Boolean).join(". "))}${q ? `<small>Lo lleva <b>${esc(q)}</b></small>` : ""}`,
    lado: `${et(TIPO[s.tipo], { contrato: "os", negocio: "am" }[s.tipo])} ${s.resultado && s.resultado !== "pendiente" ? etResultado(s.resultado) : abierta ? "" : et("Hecha", "gr")} ${s.crm ? et(textoEnvio({ estado: s.crm, situacion: s.situacion }), crmMal ? "ro" : "gr") : ""} ${s.modo === "prueba" ? et("Prueba", "gr") : ""}<small>${abierta && s.creada < Date.now() - SIN_ATENDER ? `<span class="ur">${hace(s.creada)}</span>` : hace(s.creada)}</small>`, bs: llama(d.telefono) + bs });
}
// Los suministros de un contrato con varios: qué oferta lleva cada uno, dónde está, su factura y cómo va en el CRM
function suministrosDe(s, d, fs, partes) {
  const euro = v => `${Math.round(v).toLocaleString("es-ES", { useGrouping: "always" })} €`, ah = t => t.anual ? t.anual.antes - t.anual.despues : 0;
  return `<section class="cj"><h2>Sus ${d.suministros.length} suministros</h2><p>Ahorro de todos: <b>${euro(d.suministros.reduce((a, x) => a + Math.round(ah(x.tarifa)), 0))} al año</b></p>${d.suministros.map((x, i) => { const n = i + 1, p = partes.find(q => q.n === n), a = x.suministro; return `<details style="border-top:1.5px solid #cfe0d7;padding:12px 0"${p && ["rechazado", "revisar"].includes(p.estado) ? " open" : ""}><summary style="cursor:pointer"><b>${esc(x.nombre)}</b> ${p ? et(...estadoParte(p)) : ""}<br><span class="s">${esc(titulo(x.tarifa))}${ah(x.tarifa) >= 1 ? `. ${euro(ah(x.tarifa))} menos al año` : ""}</span></summary>${p?.motivo ? `<p class="s" style="margin:10px 0">${esc(p.motivo)}</p>` : ""}<dl><dt>CUPS</dt><dd>${esc(a.cups)}</dd>${a.potencia ? `<dt>Potencia contratada</dt><dd>${a.potencia === "mas10" ? "Más de 10 kW" : "10 kW o menos"}</dd>` : ""}<dt>Dirección</dt><dd>${esc(`${[a.calle, a.numero, a.piso].filter(Boolean).join(", ")}, ${a.cp} ${a.municipio}`)}</dd>${fs.filter(f => f.campo === `factura-${n}`).map(f => `<dt>Factura</dt><dd><a href="/panel/${s.id}/archivo/${f.clave.split("/")[1]}">Descargar ${esc(f.nombre)}</a></dd>`).join("")}</dl>${enHtml(x.tarifa).replace("<h2>Tarifa elegida</h2>", "").replace(/<p class="s">.*$/, "")}</details>`; }).join("")}</section>`;
}
// y: quién entra y qué puede ver, según identifica() en equipo.js. Todo lo que se lee o se cambia aquí pasa por suyo(y, …)
export async function panel(req, env, url, y, ctx) {
  const p = url.pathname.split("/").slice(2).filter(Boolean);
  if (req.method === "POST" && req.headers.get("origin") !== url.origin) return pagina("No permitido", "<h1>No permitido</h1>", 403);
  if (p[0] === "equipo") return panelEquipo(req, env, url, p.slice(1), y);
  if (p[0] === "clientes") return panelClientes(req, env, url, p.slice(1), y);
  if (p[0] === "analisis") return panelAnalisis(req, env, url, p.slice(1), y);
  if (p[0] === "avisos") return panelAvisos(req, env, url, p.slice(1), y);
  if (["facturas", "facturas.js", "factura.js", "factura-piezas.js"].includes(p[0])) return !y.jefe ? pagina("No existe", "<h1>No existe</h1>", 404) : facturas(req, env, url, p);
  if (p[0] === "app" && p.length === 1) return paginaApp();
  if (p[0] === "notificaciones" && p.length === 1) return notificaciones(req, env, url, y);
  if (p[0] === "contratar") return contrata(req, env, url, p, y, ctx);
  if (p[0] === "marcador" && p.length === 1) return paginaMarcador(env, y, url);
  if (["app.js", "avisador.js", "contratar.js", "ensena.js", "estudio", "estudio.js", "dibujo.js", "calculo.js", "logos", "precios", "ofertas", "ofertas.js", "ofertas.css", "varios.js", "varios.css", "dibujo-varios.js", "comisiones", "comparativas", "firma", "rendimiento"].includes(p[0])) return estudio(req, env, url, p, y);
  if (!p.length) return inicio(env, y);
  if (p[0] === "solicitudes" && p.length === 1) {
    const v = k => url.searchParams.get(k) || "", de = filtroDe(y, v("de"), "s.canal"), f = { ver: uno(v("ver"), ["nueva", "hecha"]), q: v("q").trim().slice(0, 100), tipo: uno(v("tipo"), Object.keys(TIPO)), r: uno(v("r"), Object.keys(RESULTADO)), de: de.de, orden: uno(v("orden"), ["antes"]), crm: y.jefe ? uno(v("crm"), ["mal"]) : "" };
    const base = `FROM solicitudes s LEFT JOIN resultados r ON r.ref = s.id LEFT JOIN envios c ON c.solicitud = s.id WHERE s.estado <> 'incompleta' AND ${suyo(y, "s.canal")}`, donde = `${base} AND ${de.sql} AND (? = '' OR c.estado IN ('rechazado', 'revisar') OR c.accion = 1) AND ? IN ('', s.tipo) AND ? IN ('', coalesce(r.resultado, 'pendiente')) AND ${contiene("s.busca")}`, datos = [y.v, de.v, f.crm, f.tipo, f.r, palabras(f.q)];
    const [todo, t] = await Promise.all([env.DB.prepare(`SELECT count(*) n, coalesce(sum(s.estado = 'nueva'), 0) nuevas, coalesce(sum(s.creada > ?), 0) semana, coalesce(sum(r.resultado = 'firma'), 0) firma, coalesce(sum(r.resultado = 'contratado'), 0) si ${base}`).bind(Date.now() - 7 * 24 * HORA, y.v).first(), env.DB.prepare(`SELECT count(*) n, coalesce(sum(s.estado = 'hecha'), 0) hechas ${donde}`).bind(...datos).first()]);
    const n = { "": t.n, hecha: t.hechas, nueva: t.n - t.hechas }, h = hoja(n[f.ver], v("p"));
    const { results } = await env.DB.prepare(`SELECT s.id, s.tipo, s.estado, s.modo, s.creada, s.canal, s.datos, r.resultado, c.estado crm, c.situacion, c.accion ${donde} AND ? IN ('', s.estado) ORDER BY s.estado = 'hecha', s.creada ${f.orden ? "" : "DESC"}, s.id LIMIT ? OFFSET ?`).bind(...datos, f.ver, h.por, h.salta).all();
    const firmas = await listaFirmas(env, y), gente = opcionesDe(y), aqui = esc(filtros({ ...f, p: h.p > 1 ? h.p : "" })), arriba = cabecera("/panel/solicitudes", f, "Nombre, teléfono, DNI, municipio…", ["ver", [["", "Todas", n[""]], ["nueva", "Pendientes", n.nueva], ["hecha", "Hechas", n.hecha]]], [["tipo", "Tipo", [["", "Todos"], ...Object.entries(TIPO)]], ["r", "En qué acabó", [["", "Todas"], ...Object.entries(RESULTADO)]], ...gente.length ? [["de", "De quién", gente]] : [], ["orden", "Orden", [["", "Las más nuevas"], ["antes", "Las que más esperan"]]], ...f.crm ? [["crm", "CRM", [["", "Todas"], ["mal", "Hay que mirarlas"]]]] : []]);
    const filas = results.map(s => filaSolicitud(y, s, `<form method="post" action="/panel/${s.id}/hecha"><input type="hidden" name="vuelve" value="${aqui}"><button class="g" name="a" value="${s.estado === "hecha" ? "nueva" : "hecha"}">${s.estado === "hecha" ? "Reabrir" : "Hecha"}</button></form>`)).join("");
    return pagina("Solicitudes", `<div class="cab"><h1>Solicitudes</h1></div>${todo.n ? cifras([[todo.nuevas, "sin atender", "/panel/solicitudes?ver=nueva"], [todo.semana, "nuevas en 7 días"], [todo.firma, "enviadas a firma", "/panel/solicitudes?r=firma"], [todo.si, "contratadas", "/panel/solicitudes?r=contratado"]]) : ""}${h.p === 1 ? firmas : ""}${todo.n ? arriba : ""}${filas ? `<ul class="fs">${filas}</ul>${pie("/panel/solicitudes", f, h, n[f.ver])}` : todo.n ? vacio("Ninguna solicitud coincide", "Prueba con otra palabra o quita algún filtro.") : firmas ? "" : vacio("Todavía no hay ninguna", "Aquí llegan las que se envían desde la web.")}<p class="s" style="margin-top:28px">Se borran solas a los ${Number(env.DIAS)} días.</p>`);
  }
  const s = await env.DB.prepare(`SELECT * FROM solicitudes WHERE id = ? AND estado <> 'incompleta' AND ${suyo(y, "canal")}`).bind(p[0], y.v).first();
  if (!s) return pagina("No existe", "<h1>Esta solicitud ya no existe</h1><p><a href='/panel/solicitudes'>Volver</a></p>", 404);
  // Borrar y tocar el envío al CRM, solo quien lleva la web
  if (!y.jefe && ["borrar", "crm-repetir", "crm-dentro"].includes(p[1])) return pagina("No permitido", "<h1>No permitido</h1>", 403);
  if (req.method === "POST") {
    const datos = p[1] === "hecha" ? await req.formData() : null;
    if (p[1] === "borrar") await borra(env, s.id);
    else if (p[1] === "hecha") await env.DB.prepare("UPDATE solicitudes SET estado = ? WHERE id = ?").bind(datos.get("a") === "nueva" ? "nueva" : "hecha", s.id).run(); // se dice a qué estado: si dos la marcan a la vez, no se deshace
    else if (["crm-repetir", "crm-dentro"].includes(p[1])) { await accionEnvio(env, s.id, p[1]); return new Response(null, { status: 303, headers: { location: `/panel/${s.id}` } }); }
    return new Response(null, { status: 303, headers: { location: datos?.get("vuelve") === "inicio" ? "/panel" : vuelta("/panel/solicitudes", datos?.get("vuelve")) } });
  }
  const { results: fs } = await env.DB.prepare("SELECT * FROM archivos WHERE solicitud = ? AND tipo <> ''").bind(s.id).all();
  if (p[1] === "archivo") {
    const f = fs.find(x => x.clave === `${s.id}/${p[2]}`), o = f && await env.ARCHIVOS.get(f.clave);
    if (!o) return pagina("No existe", "<h1>El archivo no existe</h1>", 404);
    return new Response(o.body, { headers: { "content-type": f.tipo, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.campo + "-" + f.nombre)}`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  if (p[1] === "borrar") return pagina("Borrar", `<h1>¿Borrar esta solicitud?</h1><p>Se borran sus datos y documentos. No se puede deshacer. En el análisis solo queda que hubo una solicitud, sin nada que la una a esta persona.</p><form method="post"><button class="b">Sí, borrar</button></form>`);
  // Para empezar su estudio sin volver a escribir lo que ya dejó
  if (p[1] === "para-estudio") {
    const d = JSON.parse(s.datos), t = d.tarifa ?? (d.suministros && { ambito: d.suministros.some(s => s.tarifa.ambito === "negocio") ? "negocio" : "hogar" }), n = s.tipo === "negocio" || t?.ambito === "negocio";
    return json({ id: s.id, nombre: d.titular?.nombre || d.nombre || "", s: n ? "negocio" : "hogar", k: (t?.energia || d.avisos?.energia) === "gas" ? "gas" : "luz", peaje: t?.peaje || "", tarifa: t?.datos ? { compania: t.datos.compania, tarifa: t.datos.tarifa } : null, consumo: d.avisos?.consumo || null, contacto: { ...d.titular?.nombre || d.nombre ? { nombre: d.titular?.nombre || d.nombre } : {}, correo: d.correo || "", telefono: /^[67]/.test(d.telefono) ? d.telefono : "", cp: lugarDe(d)?.cp || "" } });
  }
  const d = JSON.parse(s.datos), fila = (a, b) => b ? `<dt>${a}</dt><dd>${b}</dd>` : "";
  let r = await resultadoDe(env, s.id); if (!r) { await anotaSolicitud(env, s); r = await resultadoDe(env, s.id); }
  const quien = d.nombre || d.titular?.nombre || d.correo, pase = await cajaPase(env, y, "solicitud", s, lugarDe(d)), crm = panelEnvio(await envioDe(env, s.id), y.jefe), partes = d.suministros ? await partesDe(env, s.id) : [];
  const ficha = d.avisos && await env.DB.prepare(`SELECT id, contratada FROM clientes WHERE json_extract(consentimiento, '$.solicitud') = ? AND ${suyo(y, "canal")}`).bind(s.id, y.v).first();
  return pagina(quien || TIPO[s.tipo], `<a class="vo" href="/panel/solicitudes">‹ Solicitudes</a><h1>${esc(quien) || TIPO[s.tipo]}</h1><div class="tl">${et(TIPO[s.tipo], { contrato: "os", negocio: "am" }[s.tipo])} ${r?.resultado !== "pendiente" ? etResultado(r.resultado) : s.estado === "hecha" ? et("Hecha", "gr") : et("Sin atender", "am")} ${s.modo === "prueba" ? et("Prueba", "gr") : ""}</div>
<div class="dc pri"><div><section class="cj"><h2>Sus datos</h2><dl>${fila("Recibida", `${fecha(s.creada)}, ${hace(s.creada)}`)}${fila("Oferta", esc(d.oferta))}${fila("Su factura", esc(d.comparativa))}${fila("Negocio", esc(d.negocio))}${d.titular ? fila("Titular", d.titular.tipo === "sociedad" ? "Sociedad" : "Autónomo") + fila(d.titular.tipo === "sociedad" ? "Razón social" : "Nombre", esc(d.titular.nombre)) + fila(d.titular.tipo === "sociedad" ? "CIF" : "NIF", esc(d.titular.nif)) + fila("Representante", esc(d.titular.representante)) + fila("DNI del representante", esc(d.firmanteNif)) : ""}${fila("Nombre", esc(d.nombre))}${fila("DNI o NIE", esc(d.nif))}${d.suministro ? fila("CUPS", esc(d.suministro.cups)) + (d.suministro.potencia ? fila("Potencia contratada", d.suministro.potencia === "mas10" ? "Más de 10 kW" : "10 kW o menos") : "") + fila("Dirección del suministro", esc(`${[d.suministro.calle, d.suministro.numero, d.suministro.piso].filter(Boolean).join(", ")}, ${d.suministro.cp} ${d.suministro.municipio}`)) : ""}${d.cp ? fila("Código postal", esc(lugarDe(d).texto)) : ""}${fila("Teléfono", d.telefono && `<a href="tel:${esc(d.telefono)}">${esc(d.telefono)}</a>`)}${fila("Correo", d.correo && `<a href="mailto:${esc(d.correo)}">${esc(d.correo)}</a>`)}${fila("IBAN", esc((d.iban || "").replace(/(.{4})(?=.)/g, "$1 ")))}
${fs.filter(f => !/^factura-/.test(f.campo)).map(f => fila(CAMPO[f.campo], `<a href="/panel/${s.id}/archivo/${f.clave.split("/")[1]}">Descargar ${esc(f.nombre)}</a>`)).join("")}${fila("Autorización", s.tipo === "contrato" ? `Texto del ${esc(d.texto)}` : `Aceptada, texto del ${esc(d.texto)}`)}${d.distancia ? fila("Firmada a distancia", `El ${fecha(d.distancia.firmada)}, desde el enlace enviado a ${esc(d.distancia.correo)}`) : ""}${fila("Firma", d.firma ? `<img alt="Firma" src="${esc(d.firma)}">` : esc(d.firmaNombre))}</dl></section>${d.tarifa ? `<section class="cj">${enHtml(d.tarifa)}</section>` : ""}${d.suministros ? suministrosDe(s, d, fs, partes) : ""}</div>
<div><section class="cj ve"><h2>Siguiente paso</h2><div class="mar">${llama(d.telefono)}<a class="bt p" style="margin:0" href="/panel/estudio#solicitud=${s.id}">Hacer su estudio</a></div>
<h2>¿En qué acabó?</h2>${botones(r, "solicitud")}<p class="s" style="margin:14px 0 0">Al marcar «Enviado a firma» o «Contratado» pasa a <a href="/panel/clientes">Clientes</a>.${ficha ? ` Pidió avisos: si contrata, apunta su tarifa en <a href="/panel/clientes/${ficha.id}#contrato">su ficha</a>.` : ""}</p>
<form method="post" action="/panel/${s.id}/hecha"><button class="g" name="a" value="${s.estado === "hecha" ? "nueva" : "hecha"}">${s.estado === "hecha" ? "Volver a pendiente" : "Marcar como hecha"}</button></form></section>
${pase ? `<section class="cj">${pase}</section>` : ""}${crm ? `<section class="cj">${crm}</section>` : ""}${y.jefe ? `<form style="margin:0" action="/panel/${s.id}/borrar"><button class="b">Borrar la solicitud</button></form>` : ""}</div></div>`);
}

export async function limpia(env, ahora = Date.now()) {
  const dias = Math.max(1, Number(env.DIAS) || 60);
  const { results } = await env.DB.prepare("SELECT id FROM solicitudes WHERE (estado = 'incompleta' AND creada < ? AND id NOT IN (SELECT solicitud FROM firmas WHERE estado = 'enviado')) OR creada < ? LIMIT 200").bind(ahora - 24 * HORA, ahora - dias * 24 * HORA).all();
  for (const { id } of results) {
    try { await conservaSolicitud(env, id); } catch (e) { console.error("conservar contrato", e.message); continue; } // se repite en la hora siguiente
    await borra(env, id);
  }
  const { results: sin } = await env.DB.prepare("SELECT * FROM solicitudes WHERE estado = 'nueva' AND avisada = 0 LIMIT 20").all();
  for (const s of sin) await avisa(env, s);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/api/")) return await api(req, env, ctx, url);
      if (url.pathname.startsWith("/baja/")) return await baja(req, env, url);
      if (url.pathname.startsWith("/oferta/")) return await compartida(env, ctx, url);
      if (!/^\/panel(\/|$)/.test(url.pathname)) return Response.redirect(`${url.origin}/`, 302);
      const correo = await quien(req, env), y = correo && await identifica(req, env, correo);
      if (!y) return pagina("Acceso privado", "<h1>Acceso privado</h1>", 403);
      return marcaNavegador(await conMenu(await panel(req, env, url, y, ctx), y, url, req));
    } catch (e) {
      if (e instanceof Fallo) return json({ error: e.message, ...(e.codigo ? { codigo: e.codigo } : {}) }, e.estado);
      console.error("error", url.pathname.split("/")[1], e.message);
      return json({ error: "Ha fallado algo por nuestra parte. Inténtalo dentro de unos minutos." }, 500);
    }
  },
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(informe(env).catch(e => console.error("informe", e.message)));
    if (ev.cron !== "17 * * * *") return; // la otra tarea es solo para el informe de las 08:00
    ctx.waitUntil(caducanFirmas(env).catch(e => console.error("firmas", e.message)).then(() => limpia(env))); for (const f of [reintenta, sincroniza]) ctx.waitUntil(f(env, ids => alertaCrm(env, ids)).catch(e => console.error("crm", e.message))); ctx.waitUntil(caducanComparativas(env).then(() => caducaAnalisis(env))); ctx.waitUntil(actualizaMercado(env)); ctx.waitUntil(caducan(env)); ctx.waitUntil(bajasDeBrevo(env).then(() => preparaAvisos(env, env.WEB)).finally(() => enviaAprobados(env)));
  },
};
