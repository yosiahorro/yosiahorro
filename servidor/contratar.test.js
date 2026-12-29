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
