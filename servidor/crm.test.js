// Recorrido del envío al CRM con una base de datos en memoria y un CRM de mentira. Datos inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { accionEnvio, cupsValido, encola, envia, envioDe, ofertas, panelEnvio, reintenta, sincroniza, vaAlCrm } from "./crm.js";
import { paraCrm } from "./index.js";

const CUPS = "ES0021000000000001RK", ID = "hogar|luz||prueba-uno", LUEGO = () => Date.now() + 9e6;
const TARIFA = { ambito: "hogar", energia: "luz", peaje: "", dia: "2026-12-28", datos: { compania: "Prueba", tarifa: "Uno", potencia: [.1, .05], consumo: [.12], duracion: 12, permanencia: 0, factura: "Electrónica" } };
const SUMINISTRO = { cups: CUPS, calle: "Calle Inventada", numero: "1", piso: "", cp: "33001", municipio: "Oviedo", potencia: "hasta10" };
const DATOS = { tarifa: TARIFA, nombre: "Ana Ejemplo Ruiz", nif: "12345678Z", correo: "a@example.com", telefono: "600000000", iban: "ES9121000418450200051332", suministro: SUMINISTRO };

function base() {
  const db = new DatabaseSync(":memory:"), dir = new URL("./migraciones/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const orden = (q, v = []) => ({ bind: (...x) => orden(q, x), first: async () => db.prepare(q).get(...v) ?? null, all: async () => ({ results: db.prepare(q).all(...v) }), run: async () => db.prepare(q).run(...v) });
  return { prepare: q => orden(q), batch: async l => { for (const x of l) await x.run(); } };
}
let pedidos, responde;
globalThis.fetch = async (url, o) => { assert.ok(["follow", "manual"].includes(o.redirect ?? "follow"), "Cloudflare no admite otro valor"); pedidos.push({ url, clave: o.headers.authorization, cuerpo: o.body && JSON.parse(o.body) }); return responde(url); };
const da = (estado, o) => () => Response.json(o, { status: estado }), BIEN = da(200, { external_id: "s1", status: "ok" });

async function monta({ modo = "prueba", real = false, datos = DATOS, archivos = [["dni-delante", 4], ["dni-detras", 4], ["factura", 4]], ...mas } = {}) {
  pedidos = []; responde = BIEN;
  const env = { DB: base(), CRM: "api", CRM_CLAVE: "secreta", ARCHIVOS: { get: async () => new Response("foto") }, ...mas };
  await env.DB.prepare("INSERT INTO ajustes VALUES ('crm', ?)").bind(JSON.stringify({ url: "https://crm.example/api", real, tarifas: { [ID]: { retailer: "PRUEBA", tariff: "PLAN 1", access: "2.0TD" } } })).run();
  await env.DB.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, token, datos) VALUES ('s1', 'contrato', 'nueva', ?, 1, '', ?)").bind(modo, JSON.stringify(datos)).run();
  for (const [i, [campo, bytes]] of archivos.entries()) await env.DB.prepare("INSERT INTO archivos VALUES (?, 's1', ?, 'nombre de Ana.pdf', 'application/pdf', ?)").bind(`s1/${i}`, campo, bytes).run();
  await encola(env, await env.DB.prepare("SELECT * FROM solicitudes WHERE id = ?").bind("s1").first());
  return env;
}
const nunca = () => assert.fail("no debía avisar");

test("CUPS: letras de control", () => {
  for (const v of [CUPS, CUPS + "0F", "ES1234123456789012JY"]) assert.ok(cupsValido(v), v);
  for (const v of ["", "ES0021000000000002RK", CUPS.slice(0, -1), CUPS + "0A", CUPS.toLowerCase()]) assert.ok(!cupsValido(v), v);
});
test("solo van las tarifas con equivalente, y ninguna si está apagado", async () => {
  const env = await monta();
  assert.equal(await vaAlCrm(env, TARIFA), true);
  assert.equal(await vaAlCrm(env, { ...TARIFA, ambito: "negocio" }), false);
  assert.deepEqual(await ofertas({ ...env, CRM: "" }), []);
});
test("prueba: ensayo, una sola vez y con los campos que admite el CRM", async () => {
  const env = await monta();
  assert.deepEqual((await Promise.all([envia(env, "s1"), envia(env, "s1")])).filter(Boolean), ["enviado"]);
  assert.equal(pedidos.length, 1); assert.equal(pedidos[0].url, "https://crm.example/api/v1/ingest/contracts?dry_run=true"); assert.equal(pedidos[0].clave, "Bearer secreta");
  const c = pedidos[0].cuerpo;
  assert.deepEqual([c.external_id, c.customer.customer_type, c.customer.nif_kind, c.supply.province_code, c.supply.access_tariff, c.contract.tariff], ["s1", "particular", "dni", "33", "2.0TD", "PLAN 1"]);
  assert.deepEqual(c.documents.map(d => [d.doc_type, d.filename, atob(d.content_base64)]), [["dni", "dni-delante-1.pdf", "foto"], ["dni", "dni-detras-2.pdf", "foto"], ["invoice", "factura-3.pdf", "foto"]]);
  assert.match((await envioDe(env, "s1")).motivo, /Ensayo/);
});
test("real: solo con permiso en la configuración, y sin ensayo", async () => {
  let env = await monta({ modo: "real" }); assert.equal(await envia(env, "s1"), "revisar"); assert.equal(pedidos.length, 0);
  env = await monta({ modo: "real", real: true }); assert.equal(await envia(env, "s1"), "enviado");
  assert.equal(pedidos[0].url, "https://crm.example/api/v1/ingest/contracts");
});
test("2.0TD: tarifa distinta por encima de 10 kW, y sin ese dato no se envía", async () => {
  const con = async potencia => { const env = await monta({ datos: { ...DATOS, suministro: { ...SUMINISTRO, potencia } } }); await env.DB.prepare("UPDATE ajustes SET valor = ? WHERE clave = 'crm'").bind(JSON.stringify({ url: "https://crm.example/api", tarifas: { [ID]: { retailer: "PRUEBA", tariff: "PLAN ≤10", mas10: "PLAN >10", access: "2.0TD" } } })).run(); return [await envia(env, "s1"), pedidos[0]?.cuerpo.contract.tariff]; };
  assert.deepEqual(await con("hasta10"), ["enviado", "PLAN ≤10"]); assert.deepEqual(await con("mas10"), ["enviado", "PLAN >10"]); assert.deepEqual(await con(undefined), ["revisar", undefined]);
  const e = { nombre: "Ana Ejemplo Ruiz", nif: "12345678Z", suministro: { ...SUMINISTRO, potencia: undefined } };
  assert.throws(() => paraCrm(e, undefined, TARIFA), /potencia/); assert.ok(paraCrm(e, undefined, { ...TARIFA, energia: "gas", peaje: "RL.1" })); assert.ok(paraCrm(e, undefined, { ...TARIFA, ambito: "negocio", peaje: "3.0TD" }));
  assert.equal(paraCrm({ ...e, suministro: SUMINISTRO }, undefined, TARIFA).suministro.potencia, "hasta10");
});
test("simulado: no llama a nadie", async () => { const env = await monta({ CRM: "simulado" }); assert.equal(await envia(env, "s1"), "enviado"); assert.equal(pedidos.length, 0); });
test("sociedad: con firmante. Autónomo: sin él", async () => {
  let env = await monta({ datos: { ...DATOS, nombre: undefined, nif: undefined, firmanteNif: "12345678Z", titular: { tipo: "sociedad", nombre: "Inventos SL", nif: "B12345674", representante: "Ana Ejemplo" } } }); await envia(env, "s1");
  assert.deepEqual(pedidos[0].cuerpo.customer.signer, { full_name: "Ana Ejemplo", document_number: "12345678Z", document_kind: "dni" }); assert.equal(pedidos[0].cuerpo.customer.customer_type, "empresa");
  env = await monta({ datos: { ...DATOS, titular: { tipo: "autonomo", nombre: "Ana Ejemplo", nif: "X1234567L" } } }); await envia(env, "s1");
  assert.equal(pedidos[0].cuerpo.customer.nif_kind, "nie"); assert.equal(pedidos[0].cuerpo.customer.signer, undefined);
});
test("documentos que no caben: se envía el resto y se dice", async () => {
  const env = await monta({ archivos: [["factura", 7e6], ["factura", 4], ["factura", 4], ["factura", 4], ["dni-delante", 4], ["dni-detras", 4]] });
  assert.equal(await envia(env, "s1"), "enviado"); assert.equal(pedidos[0].cuerpo.documents.length, 5); assert.match((await envioDe(env, "s1")).motivo, /Falta por mandar: 1 documento\./);
});
test("rechazo: dice el campo sin copiar el mensaje, y el botón lo repite", async () => {
  const env = await monta(); responde = da(422, { status: "rejected", errors: [{ field: null, code: "conflict", message: "Ana Ejemplo ya consta" }, { field: "contract.iban", code: "invalid_value", message: "x" }] });
  assert.equal(await envia(env, "s1"), "rechazado");
  const e = await envioDe(env, "s1"); assert.match(e.motivo, /El titular o el suministro: ya consta.*IBAN: no válido/); assert.ok(!e.motivo.includes("Ana")); assert.match(panelEnvio(e), /Enviar otra vez/);
  await reintenta(env, nunca, LUEGO()); assert.equal(pedidos.length, 1);
  responde = BIEN; await accionEnvio(env, "s1", "crm-repetir"); assert.equal((await envioDe(env, "s1")).estado, "enviado");
});
test("documento ilegible: el contrato entra sin él y se dice", async () => {
  const env = await monta(); responde = () => pedidos.length === 1 ? da(422, { status: "rejected", errors: [{ field: "documents.2", code: "invalid_file" }] })() : BIEN();
  assert.equal(await envia(env, "s1"), "enviado"); assert.deepEqual(pedidos[1].cuerpo.documents.map(d => d.doc_type), ["dni", "dni"]); assert.match((await envioDe(env, "s1")).motivo, /no puede leer 1 documento/);
});
test("CRM caído o sin respuesta: repite cada hora y, al sexto intento, avisa", async () => {
  const env = await monta(), avisos = []; responde = da(503, {}); assert.equal(await envia(env, "s1"), "pendiente");
  responde = () => { throw new TypeError("Ana"); };
  for (let i = 0; i < 7; i++) await reintenta(env, x => avisos.push(...x), LUEGO());
  assert.equal(pedidos.length, 6); assert.deepEqual(avisos, ["s1"]); assert.equal((await envioDe(env, "s1")).estado, "revisar");
});
test("cortado a medias: se repite", async () => {
  const env = await monta(); await env.DB.prepare("UPDATE envios SET estado = 'enviando'").run();
  await reintenta(env, nunca, LUEGO()); assert.equal((await envioDe(env, "s1")).estado, "enviado");
});
test("clave mala o sin poner: a revisar, sin repetir", async () => {
  let env = await monta(); responde = da(401, {}); assert.equal(await envia(env, "s1"), "revisar");
  env = await monta({ CRM_CLAVE: undefined }); assert.equal(await envia(env, "s1"), "revisar"); assert.equal(pedidos.length, 0);
});
test("sincronización: una vez al día, por páginas, y avisa de las incidencias una sola vez", async () => {
  const env = await monta({ modo: "real", real: true }); await envia(env, "s1"); pedidos = []; const avisos = [], T = Date.UTC(2026, 11, 28, 9);
  responde = u => Response.json(u.includes("cursor=2") ? { contracts: [{ external_id: "s1", status: "incident", needs_action: true }], has_more: false } : { contracts: [{ external_id: "otro", status: "active" }], has_more: true, next_cursor: "2" });
  await sincroniza(env, nunca, Date.UTC(2026, 11, 28, 4)); assert.equal(pedidos.length, 0); // las 05:00 en Madrid
  const av = x => avisos.push(...x); await sincroniza(env, av, T); await sincroniza(env, av, T + 36e5); assert.equal(pedidos.length, 2); assert.match(pedidos[0].url, /full=true/);
  await sincroniza(env, av, T + 864e5); assert.match(decodeURIComponent(pedidos[2].url), /since=2026-12-28T08:50:00/);
  assert.deepEqual(avisos, ["s1"]); assert.match(panelEnvio(await envioDe(env, "s1")), /Incidencia/);
});
