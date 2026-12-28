// Facturas del panel con una base de datos en memoria. Datos inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { facturas } from "./facturas.js";
import { centimos, cuentas, importe } from "../web/panel/factura.js";

function entorno() {
  const db = new DatabaseSync(":memory:"), dir = new URL("./migraciones/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const orden = (sql, v = []) => ({ bind: (...x) => orden(sql, x), first: async () => db.prepare(sql).get(...v) ?? null, all: async () => ({ results: db.prepare(sql).all(...v) }), run: async () => db.prepare(sql).run(...v) });
  return { db, env: { DB: { prepare: s => orden(s), batch: async l => Promise.all(l.map(x => x.all())) } } };
}
const pide = async (env, ruta, method = "GET", d, origin = "https://x.es") => { const url = new URL(`https://x.es/panel/facturas/${ruta}`), r = await facturas(new Request(url, { method, headers: { origin }, body: d && JSON.stringify(d) }), env, url, url.pathname.split("/").slice(2)); return { estado: r.status, tipo: r.headers.get("content-type"), ...r.headers.get("content-type").includes("json") ? { j: await r.json() } : { b: Buffer.from(await r.arrayBuffer()).toString("latin1") } }; };
const YO = { nombre: "Ana Ejemplo Muñiz", nif: "12345678Z", direccion: "Calle Inventada 1\n33001 Oviedo", correo: "a@example.com", iban: "ES91 2100 0418 4502 0005 1332", inicial: "10" };
const CLIENTE = { nombre: "Prueba, S.L.", nif: "B12345674", direccion: "Calle Otra 2" };
const F = (mas = {}) => ({ id: crypto.randomUUID(), cliente: CLIENTE, concepto: "Comisiones", fecha: "2026-01-15", irpf: 15, lineas: [{ texto: "Uno (a)", cups: "ES0021000000000001RK", importe: "1.261,60" }, { texto: "Descuento", cups: "", importe: "-15" }], ...mas });

test("importes y cuentas", () => {
  for (const [a, b] of [["1.261,60 €", 126160], ["-234,33", -23433], ["64€", 6400], ["64.5", 6450], ["1.261", 126100], ["1,234", null], ["", null], ["a", null], ["1.26,1", null]]) assert.equal(centimos(a), b, a);
  assert.equal(importe(-123456789), "-1.234.567,89"); assert.equal(importe(-5), "-0,05");
  assert.deepEqual(cuentas([{ importe: 13700 }], 15), { base: 13700, cuotaIva: 2877, cuotaIrpf: 2055, total: 14522 });
  assert.deepEqual(cuentas([{ importe: -13700 }], 15), { base: -13700, cuotaIva: -2877, cuotaIrpf: -2055, total: -14522 });
});
test("numeración seguida, sin repetir ni cambiar", async () => {
  const { env, db } = entorno();
  assert.equal((await pide(env, "emitir", "POST", F())).estado, 400); // sin datos propios
  assert.equal((await pide(env, "emisor", "PUT", { ...YO, iban: "ES11" })).estado, 400);
  assert.equal((await pide(env, "emisor", "PUT", YO)).estado, 200);
  const a = F(), r = await pide(env, "emitir", "POST", a); assert.equal(r.j.numero, "010"); assert.equal(r.j.datos.total, 132140);
  assert.equal((await pide(env, "emitir", "POST", a)).j.numero, "010"); // repetido: la misma
  const [x, y] = await Promise.all([pide(env, "emitir", "POST", F()), pide(env, "emitir", "POST", F())]); assert.deepEqual([x.j.numero, y.j.numero].sort(), ["011", "012"]);
  assert.throws(() => db.exec("DELETE FROM facturas"), /no se borra/); assert.throws(() => db.exec("UPDATE facturas SET numero = 99"), /no se cambia/);
  assert.equal((await pide(env, `borradores/${a.id}`, "PUT", a)).estado, 409);
  const p = await pide(env, `pdf/${r.j.id}`); assert.equal(p.tipo, "application/pdf"); assert.ok(p.b.startsWith("%PDF-1.4") && p.b.includes("Uno \\(a\\)") && p.b.includes("Mu\\361iz"));
});
test("lo que no se puede emitir", async () => {
  const { env } = entorno(); await pide(env, "emisor", "PUT", YO); await pide(env, "emitir", "POST", F());
  for (const m of [{ fecha: "2026-01-14" }, { fecha: "2099-01-01" }, { fecha: "2026-02-31" }, { irpf: 12 }, { lineas: [] }, { lineas: [{ texto: "a", cups: "ES0021000000000001RR", importe: "1" }] }, { lineas: [{ texto: "a", importe: "x" }] }, { lineas: [{ texto: "a", importe: "-3" }] }, { cliente: { ...CLIENTE, nif: "B12345678" } }]) assert.equal((await pide(env, "emitir", "POST", F(m))).estado, 400, JSON.stringify(m));
  assert.equal((await pide(env, "emitir", "POST", F(), "https://malo.es")).estado, 403);
  assert.equal((await pide(env, "datos")).j.siguiente.normal, "011");
});
test("rectificativas", async () => {
  const { env } = entorno(); await pide(env, "emisor", "PUT", YO);
  const o = (await pide(env, "emitir", "POST", F())).j, mal = { id: o.id, motivo: "Importe equivocado" }, nueva = [{ texto: "Uno", cups: "", importe: "0" }];
  const r = (await pide(env, "emitir", "POST", F({ rectifica: mal, lineas: nueva }))).j;
  assert.equal(r.numero, "R-001"); assert.equal(r.datos.rectifica.base, 124660); assert.equal(r.datos.total, 0);
  assert.equal((await pide(env, "emitir", "POST", F({ rectifica: mal }))).estado, 409);
  const f = (await pide(env, "emitir", "POST", F({ rectifica: { fuera: true, motivo: "x", numero: "009", fecha: "2025-11-25", base: "137", cuotaIva: "28,77", cuotaIrpf: "-20,55" } }))).j;
  assert.equal(f.numero, "R-002"); assert.equal(f.datos.rectifica.total, 14522);
  assert.equal((await pide(env, "datos")).j.siguiente.normal, "011");
});
