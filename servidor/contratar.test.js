// Contratar desde un estudio del panel. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { entorno, JEFE, WEB } from "./entorno.prueba.js";

const EST = "00000000-0000-4000-8000-0000000000aa", OTRO = "00000000-0000-4000-8000-0000000000bb", FIRMA = "data:image/png;base64,iVBORw0KGgo=", OFERTA = { compania: "Compañía Uno", tarifa: "Fija", factura: "Electrónica", duracion: 12, permanencia: 0, potencia: [.1, .1], consumo: [.15] };
const pedido = (mas = {}) => ({ estudio: EST, auto: true, potencia: "hasta10", anual: { antes: 1200, despues: 1000 }, tarifa: { ambito: "hogar", energia: "luz", peaje: "", mano: false, datos: OFERTA }, nombre: "Carmen Inventada", nif: "12345678Z", correo: "carmen@example.com", telefono: "600000001", iban: "ES9121000418450200051332", firma: FIRMA, acepta: true, direccion: { cups: "ES0021000000000001RK", calle: "Calle Inventada", numero: "1", piso: "", cp: "33201", municipio: "Gijón" }, ...mas });
async function monta() {
  const e = await entorno(); e.env.CRM = "simulado"; e.env.ARCHIVOS = (() => { const m = new Map(); return { put: async (k, b) => { m.set(k, new Uint8Array(await new Response(b).arrayBuffer())); }, get: async k => m.has(k) ? { arrayBuffer: async () => m.get(k).buffer } : null, delete: async () => {} }; })();
  const pon = (k, v) => e.db.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)").run(k, JSON.stringify(v)); pon("tarifas:panel", { luz: [OFERTA], negocio: { luz3: [{ ...OFERTA, potencia: [.1, .1, .1, .1, .1, .1], consumo: [.1, .1, .1, .1, .1, .1] }] } }); pon("crm", { url: "https://crm.example.com", tarifas: { "hogar|luz||compania-uno-fija": { retailer: "UNO", tariff: "FIJA" } } });
  e.db.prepare("INSERT INTO miembros (id, padre, nombre, correo, estado, creado) VALUES ('m1', NULL, 'Ana', 'ana@example.com', 'activo', 1), ('m2', NULL, 'Luis', 'luis@example.com', 'activo', 1)").run();
  const estudio = async (id, canal, solicitud = "") => { await e.pide(canal === "m1" ? "ana@example.com" : JEFE, `/panel/comparativas/${id}`, { method: "PUT", datos: JSON.stringify({ nombre: "Carmen Inventada", oferta: "Compañía Uno, Fija", anual: 200, fecha: "2026-12-29", hasta: null, campos: { s: "hogar", k: "luz", compania: "Compañía Uno", tarifa: "Fija", solicitud } }) }); };
  const crea = (q, d) => e.pide(q, "/panel/contratar", { method: "POST", datos: JSON.stringify(d) }).then(r => ({ ...r, j: JSON.parse(r.t) }));
  const api = async (ruta, method, token, body, nombre) => { const s = (await import("./index.js")).default; const van = []; const r = await s.fetch(new Request(WEB + ruta, { method, headers: { origin: WEB, "x-token": token, ...body ? { "content-length": String(body.length), "x-nombre": nombre } : {} }, body }), e.env, { waitUntil: p => van.push(p) }); await Promise.all(van); return r; };
  const acaba = async ({ id, token }) => { for (const c of ["dni-delante", "dni-detras", "factura"]) assert.equal((await api(`/api/solicitudes/${id}/archivos/${c}`, "PUT", token, "%PDF-1.4 inventado", `${c}.pdf`)).status, 200); assert.equal((await api(`/api/solicitudes/${id}/fin`, "POST", token)).status, 200); };
  return { ...e, estudio, crea, acaba, res: ref => e.db.prepare("SELECT resultado, doble FROM resultados WHERE ref = ?").get(ref), sol: id => e.db.prepare("SELECT * FROM solicitudes WHERE id = ?").get(id) };
}

test("un estudio acaba en un contrato enviado al CRM, y los dos quedan enviados a firma", async () => {
  const e = await monta(); await e.estudio(EST, "m1"); const r = await e.crea("ana@example.com", pedido()); assert.equal(r.estado, 201, r.t); await e.acaba(r.j);
  const s = e.sol(r.j.id), d = JSON.parse(s.datos); assert.equal(s.canal, "m1"); assert.equal(s.estado, "hecha"); assert.equal(d.tarifa.mano, undefined); assert.equal(d.suministro.potencia, "hasta10"); assert.match(d.texto, /empresa colaboradora/); assert.equal(d.tarifa.anual.antes, 1200);
  assert.equal(e.db.prepare("SELECT estado FROM envios WHERE solicitud = ?").get(s.id).estado, "enviado"); assert.equal(e.res(s.id).resultado, "firma"); assert.equal(e.res(EST).resultado, "firma");
  assert.match((await e.pide("ana@example.com", `/panel/contratar/${s.id}`)).t, /"ya":true,"bien":true/); assert.match((await e.pide("luis@example.com", `/panel/contratar/${s.id}`)).t, /"ya":false/);
  assert.ok(!JSON.stringify(e.db.prepare("SELECT datos FROM comparativas").all()).includes("12345678Z")); assert.ok(!JSON.stringify(e.correos).match(/Carmen|12345678Z|ES91/)); assert.equal((await e.pide("ana@example.com", "/panel/clientes")).t.split("Carmen Inventada").length, 2);
  // Al marcar el contrato, el ahorro del estudio cuenta, y un solo contrato. También cuando la copia del estudio ya no está
  e.db.prepare("DELETE FROM comparativas").run(); e.db.prepare("UPDATE resultados SET ref = NULL WHERE ref = ?").run(EST); const id = e.db.prepare("SELECT id FROM resultados WHERE ref = ?").get(s.id).id;
  await e.pide("ana@example.com", "/panel/analisis/marcar", { datos: { id, r: "contratado", vuelve: "solicitud" } }); assert.match((await e.pide("ana@example.com", "/panel/marcador")).t, /1 contrato y 200 €/); assert.deepEqual({ ...e.res(s.id) }, { resultado: "contratado", doble: 1 });
  await e.pide("ana@example.com", "/panel/analisis/marcar", { datos: { id, r: "pendiente", vuelve: "solicitud" } }); assert.equal(e.db.prepare("SELECT count(*) n FROM resultados WHERE resultado = 'contratado'").get().n, 0);
});

test("una oferta escrita a mano o cambiada no va al CRM: queda en Solicitudes", async () => {
  const e = await monta(); await e.estudio(EST, null); const t = pedido().tarifa, mano = { ...t, datos: { ...OFERTA, consumo: [.14] } };
  assert.equal((await e.crea(JEFE, pedido({ tarifa: mano }))).estado, 409); // la firma decía que iba al CRM
  const r = await e.crea(JEFE, pedido({ tarifa: mano, auto: false })); assert.equal(r.estado, 201, r.t); await e.acaba(r.j); const s = e.sol(r.j.id), d = JSON.parse(s.datos);
  assert.equal(s.estado, "nueva"); assert.equal(d.tarifa.mano, true); assert.ok(!d.texto.includes("colaboradora")); assert.equal(e.db.prepare("SELECT count(*) n FROM envios").get().n, 0); assert.equal((await e.pide(JEFE, `/panel/${s.id}`)).estado, 200);
  const otra = await e.crea(JEFE, pedido()); assert.equal(otra.estado, 409); assert.equal(otra.j.ir, `/panel/${s.id}`); // uno por estudio
});

test("la solicitud de la que salió el estudio queda atendida y no cuenta dos veces", async () => {
  const e = await monta(); e.db.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, avisada, token, datos) VALUES (?, 'llamada', 'nueva', 'prueba', ?, 1, '', ?)").run(OTRO, Date.now(), JSON.stringify({ nombre: "Carmen Inventada", telefono: "600000001", texto: "t", via: { origen: "instagram" } })); await e.pide(JEFE, `/panel/${OTRO}`);
  await e.estudio(EST, null, OTRO); assert.match((await e.pide(JEFE, `/panel/${OTRO}/para-estudio`)).t, /"telefono":"600000001"/); const r = await e.crea(JEFE, pedido()); await e.acaba(r.j);
  assert.equal(e.res(OTRO).resultado, "excluido"); assert.equal(e.sol(OTRO).estado, "hecha"); assert.equal(e.db.prepare("SELECT origen FROM resultados WHERE ref = ?").get(r.j.id).origen, "instagram");
  assert.equal((await e.pide(JEFE, "/panel/clientes")).t.split(">Carmen Inventada<").length, 2);
});

test("nadie contrata con el estudio de otro, sin firma o con datos mal", async () => {
  const e = await monta(); await e.estudio(EST, "m1"); assert.equal((await e.crea("luis@example.com", pedido())).estado, 404); assert.equal((await e.pide(null, "/panel/contratar", { method: "POST", datos: "{}" })).estado, 403);
  for (const mal of [{ firma: "" }, { acepta: false }, { nif: "12345678A" }, { iban: "ES0000000000000000000000" }, { correo: "x" }, { tarifa: null }, { direccion: {} }]) assert.equal((await e.crea("ana@example.com", pedido(mal))).estado, 400, JSON.stringify(mal));
  assert.equal(e.db.prepare("SELECT count(*) n FROM solicitudes").get().n, 0);
  const neg = { ambito: "negocio", energia: "luz", peaje: "3.0TD", mano: false, datos: { ...OFERTA, potencia: [.1, .1, .1, .1, .1, .1], consumo: [.1, .1, .1, .1, .1, .1] } }; assert.equal((await e.crea("ana@example.com", pedido({ tarifa: neg, auto: false }))).estado, 400); // falta el titular
  const r = await e.crea("ana@example.com", pedido({ tarifa: neg, auto: false, titular: { tipo: "sociedad", nombre: "Bar Inventado SL", nif: "B12345674", representante: "Carmen Inventada" }, firmanteNif: "12345678Z" })); assert.equal(r.estado, 201, r.t); assert.equal(JSON.parse(e.sol(r.j.id).datos).tarifa.peaje, "3.0TD");
});

// ---------- Firmar a distancia ----------
const DATOS = { nombre: "Carmen Inventada", correo: "carmen@example.com", telefono: "600000001" };
const envio = (mas = {}) => { const { tarifa, anual, potencia, estudio } = pedido(); return { tarifa, anual, potencia, estudio, datos: DATOS, ...mas }; };
async function lejos() {
  const e = await monta(), post = (q, ruta, d) => e.pide(q, ruta, { method: "POST", datos: JSON.stringify(d) }).then(r => ({ ...r, j: JSON.parse(r.t) }));
  const manda = async (q, d = envio()) => { const r = await post(q, "/panel/contratar/enlaces", d); if (r.estado !== 201) return r; const s = await post(q, `/panel/contratar/enlaces/${r.j.id}/enviar`, {}); return { ...s, id: r.j.id, token: /firma#([0-9a-f]{64})/.exec(e.correos.at(-1).text)[1] }; };
  return { ...e, post, manda, cliente: (que, d) => post(null, `/api/firma/${que}`, d), firma: id => e.db.prepare("SELECT * FROM firmas WHERE solicitud = ?").get(id) };
}
const firmado = (token, mas = {}) => { const { tarifa, anual, potencia, estudio, ...d } = pedido(); return { ...d, token, cifras: "0001", ...mas }; };

test("el cliente firma desde su enlace, y solo entonces sale hacia el CRM", async () => {
  const e = await lejos(); await e.estudio(EST, "m1"); const r = await e.manda("ana@example.com", envio({ datos: { ...DATOS, nif: "12345678Z", iban: "ES9121000418450200051332" } })); assert.equal(r.estado, 200, r.t); assert.equal(r.j.prueba, true);
  const m = e.correos.at(-1); assert.equal(m.to, JEFE); assert.match(m.subject, /^\[Prueba\]/); assert.ok(!(m.text + m.html).match(/12345678Z|ES91|600000001/)); // en pruebas, nunca al cliente
  assert.equal(e.db.prepare("SELECT count(*) n FROM envios").get().n, 0); assert.ok(!e.firma(r.id).token.includes(r.token));
  const lista = (await e.pide("ana@example.com", "/panel/solicitudes")).t; assert.match(lista, /Esperando la firma/); assert.ok(!(await e.pide("luis@example.com", "/panel/solicitudes")).t.includes("Carmen")); assert.match((await e.pide("ana@example.com", "/panel/comparativas")).t, /"espera":true/);
  // Sin las cifras no se ve nada
  assert.equal((await e.cliente("abre", { token: r.token })).t, '{"ok":true}'); const mal = await e.cliente("datos", { token: r.token, cifras: "9999" }); assert.equal(mal.estado, 403); assert.ok(!mal.t.includes("Carmen"));
  const d = (await e.cliente("datos", { token: r.token, cifras: "0001" })).j; assert.equal(d.datos.nif, "12345678Z"); assert.equal(d.auto, true); assert.equal(e.firma(r.id).intentos, 0);
  assert.equal((await e.cliente("firmar", firmado(r.token, { firma: "" }))).estado, 400); assert.equal((await e.cliente("firmar", firmado(r.token, { cifras: "9999" }))).estado, 403); assert.equal((await e.cliente("firmar", firmado(r.token, { auto: false }))).estado, 409);
  const f = await e.cliente("firmar", firmado(r.token)); assert.equal(f.estado, 201, f.t); await e.acaba(f.j);
  const s = e.sol(r.id), x = JSON.parse(s.datos); assert.equal(s.canal, "m1"); assert.match(x.texto, /empresa colaboradora/); assert.equal(x.distancia.correo, "carmen@example.com"); assert.equal(e.db.prepare("SELECT estado FROM envios WHERE solicitud = ?").get(r.id).estado, "enviado"); assert.equal(e.res(EST).resultado, "firma"); assert.match(e.correos.at(-1).subject, /ha firmado desde su enlace/);
  assert.equal(e.firma(r.id).estado, "firmado"); assert.equal(e.firma(r.id).previo, ""); assert.equal((await e.cliente("datos", { token: r.token, cifras: "0001" })).estado, 410); assert.match((await e.pide("ana@example.com", `/panel/${r.id}`)).t, /Firmada a distancia/); // una sola vez
  assert.equal((await e.post("ana@example.com", "/panel/contratar/enlaces", envio())).estado, 409);
});

test("un enlace se bloquea, se vuelve a enviar, se anula y caduca, y se borra lo que llevaba", async () => {
  const { caducanFirmas } = await import("./firma.js"), { limpia } = await import("./index.js"), e = await lejos(); await e.estudio(EST, null); const r = await e.manda(JEFE);
  for (let i = 0; i < 4; i++) assert.equal((await e.cliente("datos", { token: r.token, cifras: "1234" })).estado, 403); assert.equal((await e.cliente("datos", { token: r.token, cifras: "1234" })).estado, 410); assert.equal((await e.cliente("datos", { token: r.token, cifras: "0001" })).estado, 410);
  assert.equal((await e.post("luis@example.com", `/panel/contratar/enlaces/${r.id}/enviar`, {})).estado, 404); assert.equal((await e.post(JEFE, `/panel/contratar/enlaces/${r.id}/enviar`, {})).estado, 200); const nuevo = /firma#([0-9a-f]{64})/.exec(e.correos.at(-1).text)[1];
  assert.equal((await e.cliente("abre", { token: r.token })).estado, 404); assert.equal((await e.cliente("datos", { token: nuevo, cifras: "0001" })).estado, 200);
  // Otro del mismo estudio deja sin efecto el primero. La limpieza de incompletas no toca los que esperan
  const o = await e.manda(JEFE); assert.equal(e.firma(r.id).estado, "anulado"); assert.equal(e.sol(r.id), undefined); e.db.prepare("UPDATE solicitudes SET creada = creada - 200000000").run(); await limpia(e.env); assert.ok(e.sol(o.id));
  e.db.prepare("UPDATE firmas SET caduca = ? WHERE solicitud = ?").run(Date.now() - 1000, o.id); assert.equal((await e.cliente("abre", { token: o.token })).estado, 410); assert.match((await e.pide(JEFE, "/panel/solicitudes")).t, /Caducado/);
  await caducanFirmas(e.env, Date.now() + 2 * 3600e3); assert.deepEqual([e.firma(o.id).estado, e.firma(o.id).previo, e.sol(o.id)], ["caducado", "", undefined]); await caducanFirmas(e.env, Date.now() + 11 * 864e5); assert.equal(e.db.prepare("SELECT count(*) n FROM firmas").get().n, 0);
  const z = await e.manda(JEFE); const f = await e.pide(JEFE, `/panel/contratar/enlaces/${z.id}/anular`, { datos: { a: 1 } }); assert.equal(f.estado, 303); assert.equal(e.sol(z.id), undefined); assert.equal((await e.cliente("abre", { token: z.token })).estado, 404);
});

test("para enviar hacen falta nombre, correo y móvil, y lo que se escriba tiene que estar bien", async () => {
  const e = await lejos(); await e.estudio(EST, "m1"); for (const mal of [{ nombre: "" }, { correo: "x" }, { telefono: "985000000" }, { nif: "12345678A" }, { iban: "ES00" }, { cups: "ES1" }]) assert.equal((await e.manda("ana@example.com", envio({ datos: { ...DATOS, ...mal } }))).estado, 400, JSON.stringify(mal));
  assert.equal((await e.manda("luis@example.com")).estado, 404); assert.equal(e.db.prepare("SELECT count(*) n FROM firmas").get().n, 0); assert.equal(e.correos.length, 0);
  // Si los precios cambian mientras tanto, no se firma una oferta que ya no existe
  const r = await e.manda("ana@example.com"); e.db.prepare("UPDATE ajustes SET valor = replace(valor, '0.15', '0.16') WHERE clave = 'tarifas:panel'").run(); assert.equal((await e.cliente("firmar", firmado(r.token))).estado, 409);
  // Si firma delante, el enlace deja de valer
  e.db.prepare("UPDATE ajustes SET valor = replace(valor, '0.16', '0.15') WHERE clave = 'tarifas:panel'").run(); const a = await e.crea("ana@example.com", pedido()); assert.equal(a.estado, 201, a.t); await e.acaba(a.j); assert.equal(e.firma(r.id).estado, "anulado"); assert.equal((await e.cliente("abre", { token: r.token })).estado, 404);
});

test("si se corta al subir los documentos puede repetir, y los que ya subió el comercial se quedan", async () => {
  const e = await lejos(); await e.estudio(EST, null); const s = (await import("./index.js")).default, van = [], sube = async (j, c) => (await s.fetch(new Request(`${WEB}/api/solicitudes/${j.id}/archivos/${c}`, { method: "PUT", headers: { origin: WEB, "x-token": j.token, "content-length": "8", "x-nombre": c }, body: "%PDF-1.4" }), e.env, { waitUntil: p => van.push(p) })).status;
  const r = await e.post(JEFE, "/panel/contratar/enlaces", envio()); assert.equal(await sube(r.j, "factura"), 200); assert.equal((await e.post(JEFE, `/panel/contratar/enlaces/${r.j.id}/enviar`, {})).estado, 200); const token = /firma#([0-9a-f]{64})/.exec(e.correos.at(-1).text)[1];
  assert.deepEqual((await e.cliente("datos", { token, cifras: "0001" })).j.tiene, ["factura"]); const a = await e.cliente("firmar", firmado(token)); await sube(a.j, "dni-delante"); const b = await e.cliente("firmar", firmado(token)); assert.equal(b.estado, 201); assert.equal(await sube(a.j, "dni-delante"), 404);
  for (const c of ["dni-delante", "dni-detras"]) assert.equal(await sube(b.j, c), 200); assert.equal(e.db.prepare("SELECT count(*) n FROM archivos").get().n, 3); const f = await s.fetch(new Request(`${WEB}/api/solicitudes/${b.j.id}/fin`, { method: "POST", headers: { origin: WEB, "x-token": b.j.token } }), e.env, { waitUntil: p => van.push(p) }); assert.equal(f.status, 200); await Promise.all(van); assert.equal(e.firma(r.j.id).estado, "firmado");
});

// ---------- Varios suministros ----------
const L23 = "TRWAGMYFPDXBNJZSQVHLCKE", cupsDe = i => { const d = `00210000000${10000 + i}`, n = Number(BigInt(d) % 529n); return `ES${d}${L23[Math.floor(n / 23)]}${L23[n % 23]}`; };
const DIR = i => ({ cups: cupsDe(i), calle: "Calle Inventada", numero: String(i), piso: "", cp: "33201", municipio: "Gijón" }), MANO = { ...pedido().tarifa, datos: { ...OFERTA, consumo: [.14] } };
const varios = (n, mas = {}, tarifa = () => pedido().tarifa) => { const { tarifa: t, anual, potencia, direccion, ...d } = pedido(); return { ...d, suministros: Array.from({ length: n }, (_, i) => ({ nombre: `Piso ${i + 1}`, tarifa: tarifa(i), potencia, anual })), direcciones: Array.from({ length: n }, (_, i) => DIR(i + 1)), ...mas }; };
const MEZCLA = i => i ? { ...pedido().tarifa, ambito: "negocio", peaje: "3.0TD", datos: { ...OFERTA, potencia: Array(6).fill(.1), consumo: Array(6).fill(.1) } } : pedido().tarifa;
const sube = async (e, j, n) => { const s = (await import("./index.js")).default, van = [], pide = async (ruta, method, body) => s.fetch(new Request(WEB + `/api/solicitudes/${j.id}/${ruta}`, { method, headers: { origin: WEB, "x-token": j.token, ...body ? { "content-length": String(body.length) } : {} }, body }), e.env, { waitUntil: p => van.push(p) });
  for (const c of ["dni-delante", "dni-detras"]) await pide(`archivos/${c}`, "PUT", "%PDF-1.4"); assert.equal((await pide("fin", "POST")).status, 400); assert.equal((await pide(`archivos/factura-${n + 1}`, "PUT", "%PDF-1.4")).status, 400); for (let i = 1; i <= n; i++) assert.equal((await pide(`archivos/factura-${i}`, "PUT", "%PDF-1.4")).status, 200); assert.equal((await pide("fin", "POST")).status, 200); await Promise.all(van); };
const partes = e => e.db.prepare("SELECT estado, count(*) n FROM envios_partes GROUP BY 1 ORDER BY 1").all().map(x => `${x.estado} ${x.n}`).join(", ");

test("50 suministros: una firma, y un contrato por suministro que va saliendo por tandas", async () => {
  const e = await monta(); await e.estudio(EST, "m1"); const r = await e.crea("ana@example.com", varios(50)); assert.equal(r.estado, 201, r.t); await sube(e, r.j, 50);
  assert.equal(partes(e), "enviado 20, pendiente 30"); const mira = async () => (await e.pide("ana@example.com", `/panel/contratar/${r.j.id}`)).t; assert.match(await mira(), /"ya":false.*Enviados 20 de 50/);
  await new Promise(x => setTimeout(x, 300)); if (partes(e) === "enviado 20, pendiente 30") { const { envia } = await import("./crm.js"); await envia(e.env, r.j.id); } assert.equal(partes(e), "enviado 40, pendiente 10");
  const { envia } = await import("./crm.js"); assert.equal(await envia(e.env, r.j.id), "enviado"); assert.equal(partes(e), "enviado 50"); assert.match(await mira(), /"ya":true,"bien":true/);
  assert.equal(e.res(r.j.id).resultado, "firma"); assert.equal(e.res(EST).resultado, "firma"); assert.equal(e.db.prepare("SELECT contratos FROM resultados WHERE ref = ?").get(r.j.id).contratos, 50);
  const p = (await e.pide("ana@example.com", `/panel/${r.j.id}`)).t; assert.match(p, /Sus 50 suministros/); assert.match(p, /10\.000 €/); assert.match((await e.pide("ana@example.com", "/panel/solicitudes")).t, /50 suministros con Compañía Uno/);
  await e.pide(JEFE, `/panel/${r.j.id}/borrar`, { method: "POST", datos: { a: 1 } }); assert.equal(e.db.prepare("SELECT count(*) n FROM envios_partes").get().n, 0);
});

test("varios suministros: lo que no va al CRM se tramita a mano y no se puede contratar dos veces", async () => {
  const e = await monta(); await e.estudio(EST, null); const r = await e.crea(JEFE, varios(3, {}, i => i === 1 ? MANO : pedido().tarifa)); assert.equal(r.estado, 201, r.t); await sube(e, r.j, 3);
  assert.equal(partes(e), "enviado 2, revisar 1"); const s = e.db.prepare("SELECT * FROM envios").get(); assert.equal(s.estado, "revisar"); assert.match(s.motivo, /Han entrado 2 de 3 contratos\. Mira Piso 2/); assert.equal((await e.crea(JEFE, varios(3))).estado, 409);
  await e.pide(JEFE, `/panel/${r.j.id}/crm-dentro`, { method: "POST", datos: { a: 1 } }); assert.equal(partes(e), "enviado 3");
});

test("varios suministros: datos mal", async () => {
  const e = await monta(); await e.estudio(EST, null); const mal = async (d, c = 400) => { const r = await e.crea(JEFE, d); assert.equal(r.estado, c, r.t); return r.j.error; };
  assert.match(await mal(varios(2, { direcciones: [DIR(1), DIR(1)] })), /repetido/); assert.match(await mal(varios(2, { direcciones: [DIR(1), { ...DIR(2), cups: "x" }] })), /^Piso 2: revisa el CUPS/); await mal(varios(2, { direcciones: [DIR(1)] })); await mal(varios(51)); await mal(varios(0)); await mal(varios(2, { nif: "1" })); await mal(varios(2, { auto: false }), 409);
  assert.match(await mal(varios(2, { titular: { tipo: "sociedad", nombre: "Bar Inventado SL", nif: "B12345674", representante: "Carmen Inventada" }, firmanteNif: "12345678Z" }, MEZCLA)), /a nombre de una persona/); assert.equal(e.db.prepare("SELECT count(*) n FROM solicitudes").get().n, 0);
});

test("varios suministros, firmados a distancia con un solo enlace", async () => {
  const e = await lejos(); await e.estudio(EST, "m1"); const d = varios(2), r = await e.manda("ana@example.com", { estudio: EST, suministros: d.suministros, datos: { ...DATOS, direcciones: [{ cups: cupsDe(1) }, {}] } }); assert.equal(r.estado, 200, r.t);
  assert.match(e.correos.at(-1).text, /el cambio de tus 2 suministros a Compañía Uno/); const v = (await e.cliente("datos", { token: r.token, cifras: "0001" })).j; assert.equal(v.suministros.length, 2); assert.equal(v.datos.direcciones[0].cups, cupsDe(1)); assert.equal(v.auto, true);
  const { tarifa, anual, potencia, estudio, direccion, ...o } = pedido(), firma = { ...o, token: r.token, cifras: "0001", direcciones: d.direcciones, suministros: [{ nombre: "Otro" }] }; assert.equal((await e.cliente("firmar", { ...firma, direcciones: [DIR(1)] })).estado, 400); // las ofertas son las que se le enviaron, no las que diga la página
  const f = await e.cliente("firmar", firma); assert.equal(f.estado, 201, f.t); await sube(e, f.j, 2); assert.equal(partes(e), "enviado 2"); const x = JSON.parse(e.sol(r.id).datos); assert.deepEqual(x.suministros.map(s => s.nombre), ["Piso 1", "Piso 2"]); assert.equal(x.distancia.correo, "carmen@example.com");
});

test("un estudio con varios suministros se guarda, se filtra por luz o gas y cuenta sus contratos", async () => {
  const e = await monta(), pon = (n, energias) => e.pide(JEFE, `/panel/comparativas/${EST}`, { method: "PUT", datos: JSON.stringify({ nombre: "Carmen Inventada", oferta: "Compañía Uno, 2 suministros", anual: 200, fecha: "2026-12-29", hasta: null, energias, campos: { s: "hogar", k: "varios", compania: "Compañía Uno", tarifa: "2 suministros" }, suministros: Array.from({ length: n }, (_, i) => ({ nombre: `Piso ${i}`, entra: true, anual: 100, e: { k: i ? "gas" : "luz" } })) }) });
  assert.equal((await pon(51)).estado, 400); const r = await pon(2); assert.ok(r.estado < 300, r.t); for (const k of ["luz", "gas", ""]) assert.match((await e.pide(JEFE, `/panel/comparativas?k=${k}`)).t, /"n":2/, k);
  assert.equal(e.db.prepare("SELECT contratos FROM resultados WHERE ref = ?").get(EST).contratos, 2);
});

test("hogar y negocio en el mismo contrato: lo de hogar va al CRM como particular", async () => {
  const e = await monta(); await e.estudio(EST, null); e.db.prepare("UPDATE ajustes SET valor = json_set(valor, '$.tarifas.\"negocio|luz|3.0TD|compania-uno-fija\"', json('{\"retailer\":\"UNO\",\"tariff\":\"FIJA 3\"}')) WHERE clave = 'crm'").run();
  const r = await e.crea(JEFE, varios(2, { nombre: undefined, nif: undefined, titular: { tipo: "autonomo", nombre: "Carmen Inventada", nif: "12345678Z" } }, MEZCLA)); assert.equal(r.estado, 201, r.t);
  e.env.CRM = "api"; e.env.CRM_CLAVE = "x"; const f0 = globalThis.fetch, van = []; globalThis.fetch = async (u, o) => { van.push(JSON.parse(o.body)); return Response.json({ status: "ok" }); }; try { await sube(e, r.j, 2); } finally { globalThis.fetch = f0; }
  van.sort((a, b) => a.external_id < b.external_id ? -1 : 1); assert.deepEqual(van.map(x => [x.external_id, x.customer.customer_type, x.customer.name, x.contract.tariff, x.documents.length]), [[`${r.j.id}-1`, "particular", "Carmen Inventada", "FIJA", 3], [`${r.j.id}-2`, "autonomo", "Carmen Inventada", "FIJA 3", 3]]); assert.equal(partes(e), "enviado 2");
});
