// Servidor entero en memoria para las pruebas: base de datos, archivos, correo y el acceso de Cloudflare simulados.
import { DatabaseSync } from "node:sqlite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import servidor from "./index.js";

export const WEB = "https://x.es", JEFE = "jefe@example.com";
// Una sola clave: el servidor la guarda en memoria
const { publicKey, privateKey } = await generateKeyPair("RS256"), jwk = { ...await exportJWK(publicKey), kid: "k", alg: "RS256" };
export async function entorno() {
  const db = new DatabaseSync(":memory:"), dir = new URL("./migraciones/", import.meta.url), web = new URL("../web/", import.meta.url), correos = [];
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const orden = (sql, v = []) => { const lee = () => /^\s*(SELECT|WITH)|RETURNING/i.test(sql); return { bind: (...x) => orden(sql, x), first: async () => db.prepare(sql).get(...v) ?? null, all: async () => ({ results: db.prepare(sql).all(...v) }), run: async () => ({ meta: { changes: db.prepare(sql).run(...v).changes } }), ya: () => lee() ? { results: db.prepare(sql).all(...v) } : { results: [], meta: db.prepare(sql).run(...v) } }; };
  const batch = async l => { db.exec("BEGIN"); try { const r = l.map(x => x.ya()); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };
  const tipos = { html: "text/html; charset=utf-8", js: "text/javascript", json: "application/json", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2" }, archivos = new Map();
  const ASSETS = { fetch: async u => { let p = new URL(u.url || u).pathname.slice(1) || "index.html"; if (!existsSync(new URL(p, web)) || p.endsWith("/")) p += ".html"; return existsSync(new URL(p, web)) ? new Response(readFileSync(new URL(p, web)), { headers: { "content-type": tipos[p.split(".").pop()] || "application/octet-stream" } }) : new Response("", { status: 404 }); } };
  const env = { DB: { prepare: s => orden(s), batch }, ASSETS, LIMITE: { limit: async () => ({ success: true }) }, ARCHIVOS: { get: async k => archivos.has(k) ? { body: archivos.get(k) } : null, delete: async () => {} }, CORREO: { send: async m => { correos.push(m); } }, MODO: "prueba", DIAS: "60", JEFE, AVISO_PARA: JEFE, AVISO_DESDE: "avisos@x.es", WEB, SEGUIMIENTO: "si", MESES_SEGUIMIENTO: "15", ACCESO_EQUIPO: "equipo", ACCESO_AUD: "aud" };
  globalThis.fetch = async u => { if (String(u.url || u).endsWith("/cdn-cgi/access/certs")) return Response.json({ keys: [jwk] }); throw new Error(`sin red: ${u.url || u}`); };
  const pase = c => new SignJWT({ email: c }).setProtectedHeader({ alg: "RS256", kid: "k" }).setIssuer("https://equipo.cloudflareaccess.com").setAudience("aud").setIssuedAt().setExpirationTime("1h").sign(privateKey);
  const ctx = { waitUntil: p => { Promise.resolve(p).catch(() => {}); } };
  // correo: quién entra. datos: un objeto va como formulario, un texto va tal cual
  const pide = async (correo, ruta, { method, datos, galleta, origin = WEB } = {}) => {
    const h = { origin, ...correo ? { "cf-access-jwt-assertion": await pase(correo) } : {}, ...galleta ? { cookie: galleta } : {} }, body = datos && (typeof datos === "string" ? datos : new URLSearchParams(datos));
    if (typeof datos === "string") h["content-length"] = String(datos.length);
    const r = await servidor.fetch(new Request(WEB + ruta, { method: method || (datos ? "POST" : "GET"), headers: h, body }), env, ctx);
    return { estado: r.status, ir: r.headers.get("location"), galleta: r.headers.getSetCookie().map(x => x.split(";")[0]).find(x => x.startsWith("ys-como")), tipo: r.headers.get("content-type"), t: await r.text(), r };
  };
  return { db, env, correos, archivos, pide };
}
