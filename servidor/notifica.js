// Notificaciones en el móvil, la tablet y el ordenador de quien las activa en el panel. Nunca llevan datos de un cliente: se leen con la pantalla bloqueada.
// Van por el servicio del propio navegador (Google, Apple, Mozilla o Microsoft), cifradas para cada aparato: RFC 8291, con la firma del servidor de RFC 8292.
import { cadenaDe, jefes } from "./equipo.js";

const APARATOS = 10, DIA = 86400, json = (d, status = 200) => Response.json(d, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
// Solo se escribe a los servicios de los navegadores: la dirección la manda el aparato
const SERVICIO = /(^|\.)(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const de64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt());
const texto = s => new TextEncoder().encode(s), junta = (...l) => new Uint8Array(l.flatMap(x => [...x]));
const CURVA = { name: "ECDH", namedCurve: "P-256" }, FIRMA = { name: "ECDSA", namedCurve: "P-256" };

async function deriva(sal, clave, info, bytes) {
  const k = await crypto.subtle.importKey("raw", clave, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, bytes * 8));
}
// par y sal solo se pasan en las pruebas
export async function cifraPara(aparato, mensaje, par, sal = crypto.getRandomValues(new Uint8Array(16))) {
  par ??= await crypto.subtle.generateKey(CURVA, true, ["deriveBits"]);
  const suya = de64(aparato.clave), mia = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", suya, CURVA, false, []) }, par.privateKey, 256));
  const base = await deriva(de64(aparato.secreto), comun, junta(texto("WebPush: info\0"), suya, mia), 32);
  const k = await crypto.subtle.importKey("raw", await deriva(sal, base, texto("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const cuerpo = await crypto.subtle.encrypt({ name: "AES-GCM", iv: await deriva(sal, base, texto("Content-Encoding: nonce\0"), 12) }, k, junta(texto(mensaje), [2]));
  return junta(sal, [0, 0, 16, 0, mia.length], mia, new Uint8Array(cuerpo));
}

// La clave del servidor se crea sola la primera vez y no sale de la base de datos. Si se perdiera, cada uno tendría que activar otra vez
const CLAVE = "notificaciones:clave";
async function claveServidor(env) {
  const lee = async () => JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(CLAVE).first())?.valor || "null"), hay = await lee();
  if (hay) return hay;
  const k = await crypto.subtle.generateKey(FIRMA, true, ["sign", "verify"]), v = { publica: b64(await crypto.subtle.exportKey("raw", k.publicKey)), privada: await crypto.subtle.exportKey("jwk", k.privateKey) };
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO NOTHING").bind(CLAVE, JSON.stringify(v)).run();
  return lee(); // si dos la crean a la vez, vale la primera
}
async function pasePara(env, k, origen, ahora = Date.now()) {
  const t = [{ typ: "JWT", alg: "ES256" }, { aud: origen, exp: Math.floor(ahora / 1000) + DIA / 2, sub: env.WEB }].map(x => b64(texto(JSON.stringify(x)))).join(".");
  const priv = await crypto.subtle.importKey("jwk", k.privada, FIRMA, false, ["sign"]);
  return `vapid t=${t}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, texto(t)))}, k=${k.publica}`;
}

async function manda(env, aparatos, { titulo, cuerpo, ir }) {
  if (!aparatos.length) return 0;
  const k = await claveServidor(env), pases = new Map();
  // Este formato lo entienden también los iPhone nuevos sin pasar por avisador.js
  const m = JSON.stringify({ web_push: 8030, notification: { title: titulo, body: cuerpo, lang: "es", navigate: env.WEB + ir } });
  const van = await Promise.all(aparatos.map(async a => {
    try {
      const o = new URL(a.punto).origin; if (!pases.has(o)) pases.set(o, pasePara(env, k, o));
      const r = await fetch(a.punto, { method: "POST", body: await cifraPara(a, m), signal: AbortSignal.timeout(10000), headers: { authorization: await pases.get(o), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(DIA), urgency: "high" } });
      if ([404, 410].includes(r.status)) await env.DB.prepare("DELETE FROM aparatos WHERE punto = ?").bind(a.punto).run(); // la quitó o desinstaló la app
      else if (!r.ok) console.error("notificación", r.status);
      return r.ok;
    } catch (e) { console.error("notificación", e.name); return false; }
  }));
  return van.filter(Boolean).length;
}
const deCorreos = async (env, correos) => correos.length ? (await env.DB.prepare("SELECT * FROM aparatos WHERE correo IN (SELECT value FROM json_each(?)) LIMIT 40").bind(JSON.stringify(correos)).all()).results : [];

// Ha entrado una solicitud por la web, que es de quien lleva la web hasta que la pasa, o un contrato que ha pedido alguien del equipo
const QUE = { contrato: "Quieren un contrato.", llamada: "Piden una llamada.", negocio: "Un negocio pide un estudio." };
export async function notificaNueva(env, s) {
  const { copia, distancia } = JSON.parse(s.datos), t = (titulo, cuerpo) => ({ titulo: `${s.modo === "prueba" ? "Prueba: " : ""}${titulo}`, cuerpo: `${cuerpo} Pulsa para ver${distancia ? "lo" : "la"}.`, ir: `/panel/${s.id}` });
  // Quien envió el enlace no estaba delante cuando el cliente firmó
  if (distancia && s.canal && env.MODO === "real" && s.modo === "real") { const m = await env.DB.prepare("SELECT correo FROM miembros WHERE id = ? AND estado = 'activo' AND inventado = 0").bind(s.canal).first(); if (m) await manda(env, await deCorreos(env, [m.correo]), t("Tu cliente ha firmado", "Ya tienes su contrato en Solicitudes.")); }
  if (copia && !distancia && !s.canal) return 0;
  return manda(env, await deCorreos(env, jefes(env)), distancia ? t("Un cliente ha firmado", s.canal ? "Lo envió alguien de tu equipo." : "Ya tienes su contrato en Solicitudes.") : t(s.modo === "prueba" ? "tienes una solicitud nueva" : "Tienes una solicitud nueva", s.canal ? "Un contrato de tu equipo." : QUE[s.tipo]));
}

// Alguien pasa una solicitud o un cliente. Se enteran quien lo recibe y quien está por encima, salvo los que ya lo veían.
// En pruebas, o si alguien es inventado, solo se entera quien lleva la web, como con los correos
export async function notificaPase(env, y, tipo, x, a, ir) {
  const cosa = tipo === "cliente" ? "un cliente" : "una solicitud", yaLoVeian = new Set([...cadenaDe(y, x.canal), y.id]), van = cadenaDe(y, a).filter(id => id && !yaLoVeian.has(id));
  if (!van.length) return;
  if (env.MODO !== "real" || x.modo !== "real" || van.some(id => y.todos.get(id).inventado)) return manda(env, await deCorreos(env, jefes(env)), { titulo: "Prueba: notificación a tu equipo", cuerpo: `Así avisaremos a quien le pases ${cosa}.`, ir });
  for (const id of van) if (y.activo(id)) await manda(env, await deCorreos(env, [y.todos.get(id).correo]), id === a ? { titulo: `Te han pasado ${cosa}`, cuerpo: "Pulsa para ver los datos.", ir } : { titulo: `Tu equipo tiene ${cosa} más`, cuerpo: "Pulsa para ver quién lo lleva.", ir });
}

// ---------- Activar y quitar, desde el propio aparato ----------
// Va siempre con el correo de quien ha entrado, también cuando Pablo está viendo el panel de otro
export async function notificaciones(req, env, url, y) {
  if (req.method === "GET") return json({ clave: (await claveServidor(env)).publica });
  if (req.headers.get("origin") !== url.origin) return json({ error: "No permitido." }, 403);
  const d = await req.json().catch(() => null); let u; try { u = new URL(d.punto); } catch { }
  if (!u || u.protocol !== "https:" || u.port || !SERVICIO.test(u.hostname) || d.punto.length > 1000) return json({ error: "Este navegador no admite notificaciones." }, 400);
  if (req.method === "DELETE") { await env.DB.prepare("DELETE FROM aparatos WHERE punto = ? AND correo = ?").bind(d.punto, y.correo).run(); return json({ activo: false }); }
  if (req.method !== "POST") return json({ error: "No permitido." }, 405);
  if (d.mira) return json({ activo: !!await env.DB.prepare("SELECT 1 FROM aparatos WHERE punto = ? AND correo = ?").bind(d.punto, y.correo).first() });
  if (!/^B[\w-]{86}$/.test(d.clave) || !/^[\w-]{22}$/.test(d.secreto)) return json({ error: "Este navegador no admite notificaciones." }, 400);
  const a = { punto: d.punto, clave: d.clave, secreto: d.secreto };
  // La primera notificación sale ya: así se ve en el momento si funciona de verdad en ese aparato
  if (!await manda(env, [a], { titulo: "Notificaciones activadas", cuerpo: "Aquí te avisaremos cuando te llegue algo.", ir: "/panel" })) return json({ error: "El servicio de notificaciones de tu navegador no responde. Inténtalo dentro de un rato." }, 502);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO aparatos (punto, correo, clave, secreto, creado) VALUES (?, ?, ?, ?, ?) ON CONFLICT (punto) DO UPDATE SET correo = excluded.correo, clave = excluded.clave, secreto = excluded.secreto, creado = excluded.creado").bind(a.punto, y.correo, a.clave, a.secreto, Date.now()),
    env.DB.prepare("DELETE FROM aparatos WHERE correo = ?1 AND punto NOT IN (SELECT punto FROM aparatos WHERE correo = ?1 ORDER BY creado DESC, rowid DESC LIMIT ?2)").bind(y.correo, APARATOS),
  ]);
  return json({ activo: true });
}
