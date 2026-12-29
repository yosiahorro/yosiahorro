// Notificaciones y marcador del mes. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { entorno, JEFE, WEB } from "./entorno.prueba.js";
import { cifraPara, notificaNueva } from "./notifica.js";

const b64 = b => Buffer.from(b).toString("base64url"), jwk = (d, pub) => { const x = Buffer.from(pub, "base64url"); return { kty: "EC", crv: "P-256", d, x: b64(x.subarray(1, 33)), y: b64(x.subarray(33)) }; };
const CURVA = { name: "ECDH", namedCurve: "P-256" };
// Datos del ejemplo publicado en el apéndice A de la RFC 8291
const RFC = { privada: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94", clave: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", secreto: "BTBZMqHH6r4Tts7J_aSIgg" };
test("el cifrado sale igual que el ejemplo de la norma", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", par = { privateKey: await crypto.subtle.importKey("jwk", jwk("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", pub), CURVA, true, ["deriveBits"]), publicKey: await crypto.subtle.importKey("raw", Buffer.from(pub, "base64url"), CURVA, true, []) };
  assert.equal(b64(await cifraPara(RFC, "When I grow up, I want to be a watermelon", par, Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"))), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
// Lo que haría el aparato al recibirla
async function abre(cuerpo) {
  const b = Buffer.from(cuerpo), sal = b.subarray(0, 16), suya = b.subarray(21, 86), k = await crypto.subtle.importKey("jwk", jwk(RFC.privada, RFC.clave), CURVA, false, ["deriveBits"]);
  const h = async (s, c, i, n) => Buffer.from(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info: i }, await crypto.subtle.importKey("raw", c, "HKDF", false, ["deriveBits"]), n * 8));
  const base = await h(Buffer.from(RFC.secreto, "base64url"), await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", suya, CURVA, false, []) }, k, 256), Buffer.concat([Buffer.from("WebPush: info\0"), Buffer.from(RFC.clave, "base64url"), suya]), 32);
  const t = Buffer.from(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await h(sal, base, Buffer.from("Content-Encoding: nonce\0"), 12) }, await crypto.subtle.importKey("raw", await h(sal, base, Buffer.from("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]), b.subarray(86)));
  return JSON.parse(t.subarray(0, -1)).notification;
}
const P = n => `https://fcm.googleapis.com/fcm/send/${n}`, activa = (e, quien, n, mas = {}) => e.pide(quien, "/panel/notificaciones", { method: "POST", datos: JSON.stringify({ punto: P(n), clave: RFC.clave, secreto: RFC.secreto, ...mas }) });
// Pablo > Norte > Lucía, y Centro aparte
async function equipo(modo = "real") {
  const e = await entorno(), van = [], red = globalThis.fetch, malos = new Map(); e.env.MODO = modo;
  globalThis.fetch = async (u, o) => String(u).startsWith("https://fcm.") ? (van.push({ a: String(u).split("/").pop(), h: o.headers, ...await abre(o.body) }), new Response(null, { status: malos.get(String(u).split("/").pop()) || 201 })) : red(u, o);
  for (const [id, padre] of [["norte", null], ["lucia", "norte"], ["centro", null]]) e.db.prepare("INSERT INTO miembros (id, padre, nombre, correo, estado, creado) VALUES (?, ?, ?, ?, 'activo', 1)").run(id, padre, id, `${id}@example.com`);
  for (const q of [JEFE, "norte@example.com", "lucia@example.com", "centro@example.com"]) assert.equal((await activa(e, q, q.split("@")[0])).estado, 200);
  e.db.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, avisada, token, datos) VALUES ('00000000-0000-4000-8000-000000000001', 'llamada', 'nueva', ?, ?, 1, '', ?)").run(modo, Date.now(), JSON.stringify({ nombre: "Carmen Secreta", telefono: "600000001", texto: "t" }));
  const pasa = (quien, a) => e.pide(quien, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: "00000000-0000-4000-8000-000000000001", a } }), limpia = () => van.splice(0);
  assert.equal(limpia().length, 4);
  return { ...e, van, malos, pasa, limpia, s: () => e.db.prepare("SELECT * FROM solicitudes").get() };
}

test("una solicitud nueva solo se notifica a quien lleva la web, firmada y sin datos del cliente", async () => {
  const e = await equipo(); assert.equal(await notificaNueva(e.env, e.s()), 1); const [n] = e.limpia();
  assert.equal(n.a, "jefe"); assert.equal(n.title, "Tienes una solicitud nueva"); assert.equal(n.navigate, `${WEB}/panel/00000000-0000-4000-8000-000000000001`); assert.ok(!/Carmen|600000001/.test(JSON.stringify(n)));
  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(n.h.authorization), [c, d, f] = t.split("."), q = JSON.parse(Buffer.from(d, "base64url"));
  assert.equal(q.aud, "https://fcm.googleapis.com"); assert.ok(q.exp * 1000 - Date.now() < 864e5); assert.ok(!q.sub.includes("@"));
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await crypto.subtle.importKey("raw", Buffer.from(k, "base64url"), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]), Buffer.from(f, "base64url"), Buffer.from(`${c}.${d}`)));
  assert.equal((await e.pide(JEFE, "/panel/notificaciones")).t, JSON.stringify({ clave: k })); assert.ok(!(await e.pide(JEFE, "/panel/notificaciones")).t.includes("privada"));
});

test("al pasarla se enteran quien la recibe y su canal, no los demás ni quien ya la veía", async () => {
  const e = await equipo(); await e.pasa(JEFE, "lucia"); let l = e.limpia();
  assert.deepEqual(l.map(n => [n.a, n.title]).sort(), [["lucia", "Te han pasado una solicitud"], ["norte", "Tu equipo tiene una solicitud más"]]); assert.ok(!/Carmen|600000001/.test(JSON.stringify(l)));
  await e.pasa(JEFE, "norte"); assert.deepEqual(e.limpia(), []); // Norte ya la veía
  await e.pasa("norte@example.com", "lucia"); assert.deepEqual(e.limpia().map(n => n.a), ["lucia"]);
  await e.pasa(JEFE, "centro"); assert.deepEqual(e.limpia().map(n => n.a), ["centro"]);
});

test("en pausa, quitado o con otro correo deja de recibir", async () => {
  const e = await equipo(); await e.pide(JEFE, "/panel/equipo/norte/pausa", { method: "POST" }); await e.pide(JEFE, "/panel/equipo/centro", { datos: { nombre: "Centro", correo: "otra@example.com", zona: "", padre: "" } });
  await e.pasa(JEFE, "centro"); assert.deepEqual(e.limpia(), []);
  await e.pide(JEFE, "/panel/equipo/lucia/quitar", { method: "POST" }); assert.deepEqual(e.db.prepare("SELECT correo FROM aparatos ORDER BY 1").all().map(x => x.correo), [JEFE, "norte@example.com"]);
  assert.equal((await activa(e, "norte@example.com", "x")).estado, 403);
});

test("en pruebas no sale nada hacia el equipo", async () => {
  const e = await equipo("prueba"); await e.pasa(JEFE, "lucia"); assert.deepEqual(e.limpia().map(n => n.a), ["jefe"]);
});

test("cada uno activa y quita solo su aparato, y los que ya no existen se borran", async () => {
  const e = await equipo(), n = () => e.db.prepare("SELECT count(*) n FROM aparatos").get().n, toca = (q, method, d) => e.pide(q, "/panel/notificaciones", { method, datos: JSON.stringify(d) });
  for (const punto of ["https://malo.example.com/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.malo.com/x", "https://fcm.googleapis.com:8080/x", ""]) assert.equal((await activa(e, JEFE, "x", { punto })).estado, 400, punto);
  assert.equal((await activa(e, null, "x")).estado, 403); assert.equal((await e.pide(JEFE, "/panel/notificaciones", { method: "DELETE", origin: "https://malo.com", datos: "{}" })).estado, 403);
  await toca(JEFE, "DELETE", { punto: P("lucia") }); assert.equal(n(), 4); assert.equal((await toca(JEFE, "POST", { punto: P("lucia"), mira: true })).t, '{"activo":false}'); assert.equal((await toca("lucia@example.com", "POST", { punto: P("lucia"), mira: true })).t, '{"activo":true}');
  await toca("lucia@example.com", "DELETE", { punto: P("lucia") }); assert.equal(n(), 3);
  e.malos.set("jefe", 410); await notificaNueva(e.env, e.s()); assert.equal(n(), 2);
  e.malos.set("nuevo", 500); assert.equal((await activa(e, JEFE, "nuevo")).estado, 502); assert.equal(n(), 2);
  for (let i = 0; i < 12; i++) await activa(e, JEFE, `j${i}`); assert.equal(n(), 12); // diez por persona, más los otros dos
  const r = await e.pide(JEFE, "/panel/avisador.js"); assert.equal(r.r.headers.get("service-worker-allowed"), "/panel"); assert.equal((await e.pide(null, "/panel/avisador.js")).estado, 403);
});

test("el marcador cuenta cada contrato una vez, en su mes, y cada uno ve solo su rama", async () => {
  const e = await equipo(), hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date()), pon = (id, canal, ahorro, cerrado = hoy, r = "contratado") => e.db.prepare("INSERT INTO resultados (id, clase, modo, dia, ambito, energia, compania, oferta, origen, comparo, ahorro, grupo, resultado, cerrado, canal) VALUES (?, 'estudio', 'real', ?, 'hogar', 'luz', '', '', 'panel', 0, ?, ?, ?, ?, ?)").run(id, cerrado, ahorro, id, r, cerrado, canal);
  pon("a", "lucia", 300); pon("b", "lucia", 200); pon("c", "norte", 900); pon("d", "centro", 50, "2020-01-10"); pon("f", "centro", 70, hoy, "firma"); pon("g", null, -100);
  const ve = async (q, u = "/panel/marcador") => [...(await e.pide(q, u)).t.matchAll(/class="po">([^<]+)<\/span><strong>([^<]+)<\/strong><span class="va"><b>([^<]+)<\/b>[^<]+<\/span><span class="va"><b>([^<]+)</g)].map(m => m.slice(1).join(" "));
  assert.deepEqual(await ve(JEFE), ["1.º lucia 2 500 €", "2.º norte 1 900 €", "3.º Tú 1 0 €", "– centro 0 0 €"]); assert.deepEqual(await ve(JEFE, "/panel"), await ve(JEFE));
  assert.deepEqual(await ve("norte@example.com"), ["1.º lucia 2 500 €", "2.º Tú 1 900 €"]); assert.deepEqual(await ve("lucia@example.com"), ["1.º Tú 2 500 €"]);
  assert.match((await e.pide("centro@example.com", "/panel/marcador")).t, /El primero está por llegar/);
});

test("un contrato que empezó en una solicitud no suma dos veces", async () => {
  const e = await equipo(), id = "00000000-0000-4000-8000-000000000002", sol = e.s().id; await e.pide(JEFE, `/panel/${sol}`);
  e.db.prepare("INSERT INTO comparativas (id, creada, datos) VALUES (?, ?, ?)").run(id, Date.now(), JSON.stringify({ nombre: "Carmen", campos: { solicitud: sol } }));
  e.db.prepare("INSERT INTO resultados (id, ref, clase, modo, dia, ambito, energia, compania, oferta, origen, comparo, ahorro, grupo) VALUES ('r', ?, 'estudio', 'real', '2026-12-01', 'hogar', 'luz', '', '', 'panel', 0, 120, 'r')").run(id);
  const marca = r => e.pide(JEFE, `/panel/comparativas/${id}/resultado`, { method: "POST", datos: JSON.stringify({ r }) }), doble = () => e.db.prepare("SELECT doble FROM resultados WHERE ref = ?").get(sol).doble;
  await marca("contratado"); assert.equal(e.db.prepare("SELECT count(*) n FROM resultados WHERE resultado = 'contratado'").get().n, 2); assert.equal(doble(), 1);
  assert.match((await e.pide(JEFE, "/panel/marcador")).t, /1 contrato y 120 €/); assert.match((await e.pide(JEFE, "/panel")).t, /<b>1<\/b><span>contrato</);
  await marca("pendiente"); assert.equal(doble(), 0);
});
