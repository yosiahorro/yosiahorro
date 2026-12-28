// Recorrido del envío al CRM con una base de datos en memoria. Datos inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { accionEnvio, companias, comprueba, CONECTORES, cupsValido, encola, envia, envioDe, FalloCrm, panelEnvio, reintenta } from "./crm.js";

const IBAN = "ES9121000418450200051332", CUPS = "ES0021000000000001RK";
const TARIFA = { ambito: "hogar", energia: "luz", peaje: "", datos: { compania: "Prueba", tarifa: "Uno" } };

function base() {
  const db = new DatabaseSync(":memory:"), dir = new URL("./migraciones/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const orden = (q, v = []) => ({ bind: (...x) => orden(q, x), first: async () => db.prepare(q).get(...v) ?? null, all: async () => ({ results: db.prepare(q).all(...v) }), run: async () => db.prepare(q).run(...v) });
  return { prepare: q => orden(q) };
}
let recibidos, responde;
CONECTORES.prueba = { entorno: env => env.ENTORNO || "pruebas", comprueba: async () => responde(), crea: async (env, c) => { recibidos.push(c); return responde(c); } };
async function monta({ modo = "prueba", ...mas } = {}) {
  recibidos = []; responde = () => ({ referencia: "C-1" });
  const env = { DB: base(), CRM: "prueba", CRM_COMPANIAS: "Prueba, Otra", ARCHIVOS: { get: async () => new Response("foto") }, ...mas };
  await env.DB.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, token, datos) VALUES ('s1', 'contrato', 'nueva', ?, 1, '', ?)").bind(modo, JSON.stringify({ tarifa: TARIFA, nombre: "Ana Ejemplo", nif: "12345678Z", iban: IBAN, suministro: { cups: CUPS } })).run();
  await env.DB.prepare("INSERT INTO archivos VALUES ('s1/a', 's1', 'factura', 'f.pdf', 'application/pdf', 4)").run();
  await encola(env, "s1");
  return env;
}
const falla = (tipo, t = "motivo") => () => { throw tipo ? new FalloCrm(tipo, t) : new TypeError("Ana Ejemplo"); };

test("CUPS: letras de control", () => {
  assert.ok(cupsValido(CUPS)); assert.ok(cupsValido(CUPS + "0F"));
  for (const v of ["", "ES0021000000000002RK", CUPS.slice(0, -1), CUPS + "0A", CUPS.toLowerCase()]) assert.ok(!cupsValido(v), v);
});
test("apagado si falta el conector o no existe", () => {
  assert.deepEqual(companias({ CRM: "", CRM_COMPANIAS: "Prueba" }), []);
  assert.deepEqual(companias({ CRM: "toString", CRM_COMPANIAS: "Prueba" }), []);
});
test("entra a la primera, con sus documentos y una sola vez", async () => {
  const env = await monta();
  assert.deepEqual((await Promise.all([envia(env, "s1"), envia(env, "s1")])).sort(), ["enviado", null].sort());
  assert.equal(recibidos.length, 1); assert.equal(recibidos[0].titular.nif, "12345678Z");
  assert.equal(new TextDecoder().decode(await recibidos[0].documentos[0].lee()), "foto");
  assert.equal((await envioDe(env, "s1")).referencia, "C-1");
  await encola(env, "s1"); assert.equal(await envia(env, "s1"), null); assert.equal(recibidos.length, 1);
});
test("rechazo: no se repite solo, y el botón sí lo repite", async () => {
  const env = await monta(); responde = falla("rechazo", "CUPS <b> inexistente");
  assert.equal(await envia(env, "s1"), "rechazado");
  assert.match(panelEnvio(await envioDe(env, "s1")), /CUPS &#60;b&#62; inexistente/);
  await reintenta(env, () => assert.fail(), Date.now() + 9e6); assert.equal(recibidos.length, 1);
  responde = () => ({ referencia: "C-2" }); await accionEnvio(env, "s1", "crm-repetir");
  assert.equal((await envioDe(env, "s1")).estado, "enviado");
});
test("CRM caído: repite cada hora y, al sexto intento, avisa", async () => {
  const env = await monta(); responde = falla("espera"); const avisos = [];
  assert.equal(await envia(env, "s1"), "pendiente");
  for (let i = 0; i < 7; i++) await reintenta(env, x => avisos.push(...x), Date.now() + 9e6);
  assert.equal(recibidos.length, 6); assert.deepEqual(avisos, ["s1"]);
  assert.equal((await envioDe(env, "s1")).estado, "revisar");
});
test("sin confirmación: no se repite, para no duplicar el contrato, y no se guarda el error", async () => {
  const env = await monta(); responde = falla();
  assert.equal(await envia(env, "s1"), "revisar");
  await reintenta(env, () => assert.fail(), Date.now() + 9e6); assert.equal(recibidos.length, 1);
  assert.ok(!(await envioDe(env, "s1")).motivo.includes("Ana"));
});
test("cortado a medias: pasa a revisar y avisa", async () => {
  const env = await monta(), avisos = [];
  await env.DB.prepare("UPDATE envios SET estado = 'enviando'").run();
  await reintenta(env, x => avisos.push(...x), Date.now() + 9e6);
  assert.deepEqual(avisos, ["s1"]); assert.equal(recibidos.length, 0);
});
test("nunca mezcla pruebas y clientes de verdad", async () => {
  for (const [modo, ENTORNO] of [["prueba", "real"], ["real", "pruebas"]]) {
    const env = await monta({ modo, ENTORNO });
    assert.equal(await envia(env, "s1"), "revisar"); assert.equal(recibidos.length, 0);
  }
});
test("comprobador caído: no frena a la persona", async () => {
  const env = await monta(); responde = falla();
  assert.deepEqual(await comprueba(env, { iban: IBAN, cups: CUPS }), { iban: null, cups: null });
  responde = () => ({ iban: true, cups: false });
  assert.deepEqual(await comprueba(env, { iban: IBAN, cups: CUPS }), { iban: true, cups: false });
});
