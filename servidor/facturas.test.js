// Facturas del panel con una base de datos en memoria. Datos inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { facturas } from "./facturas.js";
import { centimos, cuentas, importe } from "../web/panel/factura.js";

function entorno(inicial = 10) {
  const db = new DatabaseSync(":memory:"), dir = new URL("./migraciones/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('factura:emisor', ?)").run(JSON.stringify({ inicial }));
  const orden = (sql, v = []) => ({ bind: (...x) => orden(sql, x), first: async () => db.prepare(sql).get(...v) ?? null, all: async () => ({ results: db.prepare(sql).all(...v) }), run: async () => db.prepare(sql).run(...v) });
  return { db, env: { DB: { prepare: s => orden(s), batch: async l => Promise.all(l.map(x => x.all())) } } };
}
const pide = async (env, ruta, method = "GET", d, origin = "https://x.es") => { const url = new URL(`https://x.es/panel/facturas/${ruta}`), r = await facturas(new Request(url, { method, headers: { origin }, body: d && JSON.stringify(d) }), env, url, url.pathname.split("/").slice(2)); return { estado: r.status, tipo: r.headers.get("content-type"), ...r.headers.get("content-type").includes("json") ? { j: await r.json() } : { b: Buffer.from(await r.arrayBuffer()).toString("latin1") } }; };
const YO = { nombre: "Ana Ejemplo Muñiz", nif: "12345678Z", direccion: "Calle Inventada 1\n33001 Oviedo", correo: "a@example.com", iban: "ES91 2100 0418 4502 0005 1332" };
const CLIENTE = { nombre: "Prueba, S.L.", nif: "B12345674", direccion: "Calle Otra 2" };
const F = (mas = {}) => ({ id: crypto.randomUUID(), cliente: CLIENTE, concepto: "Comisiones", fecha: "2026-01-15", irpf: 15, lineas: [{ texto: "Uno (a)", cups: "ES0021000000000001RK", importe: "1.261,60" }, { texto: "Descuento", cups: "", importe: "-15" }], ...mas });

test("importes y cuentas", () => {
  for (const [a, b] of [["1.261,60 €", 126160], ["-234,33", -23433], ["64€", 6400], ["64.5", 6450], ["1.261", 126100], ["1,234", null], ["", null], ["a", null], ["1.26,1", null]]) assert.equal(centimos(a), b, a);
  assert.equal(importe(-123456789), "-1.234.567,89"); assert.equal(importe(-5), "-0,05");
  assert.deepEqual(cuentas([{ importe: 13700 }], 15), { base: 13700, cuotaIva: 2877, cuotaIrpf: 2055, total: 14522 });
  assert.deepEqual(cuentas([{ importe: -13700 }], 15), { base: -13700, cuotaIva: -2877, cuotaIrpf: -2055, total: -14522 });
});
test("numeración seguida, sin repetir ni cambiar", async () => {
  const { env, db } = entorno(10);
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
  assert.equal((await pide(env, "datos")).j.ultimos[""], 10);
});
test("rectificativas", async () => {
  const { env } = entorno(); await pide(env, "emisor", "PUT", YO);
  const o = (await pide(env, "emitir", "POST", F())).j, mal = { id: o.id, motivo: "Importe equivocado" }, nueva = [{ texto: "Uno", cups: "", importe: "0" }];
  const r = (await pide(env, "emitir", "POST", F({ rectifica: mal, lineas: nueva }))).j;
  assert.equal(r.numero, "R-001"); assert.equal(r.datos.rectifica.base, 124660); assert.equal(r.datos.total, 0);
  assert.equal((await pide(env, "emitir", "POST", F({ rectifica: mal }))).estado, 409);
  assert.deepEqual((await pide(env, "datos")).j.ultimos, { "": 10, R: 1 });
  assert.equal((await pide(env, "corregir", "POST", F({ id: o.id, motivo: "x", lineas: nueva }))).estado, 409); // ya rectificada
});
test("corregir la misma, sin enviar", async () => {
  const { env, db } = entorno(); await pide(env, "emisor", "PUT", YO);
  const o = (await pide(env, "emitir", "POST", F())).j; await pide(env, "emitir", "POST", F({ fecha: "2026-01-20" })); const primero = (await pide(env, `pdf/${o.id}`)).b;
  const c = importe => F({ id: o.id, motivo: "Precio", lineas: [{ texto: "Uno", cups: "", importe }] });
  for (const imp of ["50", "60", "50"]) { const r = await pide(env, "corregir", "POST", c(imp)); assert.equal(r.estado, 200, r.j.error); assert.equal(r.j.numero, "010"); assert.equal(r.j.datos.base, imp * 100); }
  await pide(env, "corregir", "POST", c("50")); // repetido: no crea otra versión
  const v = (await pide(env, "datos")).j.facturas.find(x => x.id === o.id).versiones; assert.deepEqual(v.map(x => x.version), [1, 2, 3]);
  assert.equal((await pide(env, `pdf/${o.id}/1`)).b, primero); assert.ok((await pide(env, `pdf/${o.id}`)).b.includes("50,00"));
  for (const fecha of ["2026-01-21", "2025-12-31"].slice(0, 1)) assert.equal((await pide(env, "corregir", "POST", { ...c("70"), fecha })).estado, 400);
  assert.equal((await pide(env, "corregir", "POST", { ...c("0") })).estado, 400);
  assert.throws(() => db.exec("UPDATE facturas SET datos = '{}'"), /no se cambia/); assert.throws(() => db.exec("DELETE FROM facturas_versiones"), /no se borra/); assert.throws(() => db.exec("UPDATE facturas SET pdf = 'x'"), /no se cambia/);
});
test("cada año empieza en el 1", async t => {
  const { env } = entorno(); await pide(env, "emisor", "PUT", YO); const e = async (fecha, mas) => (await pide(env, "emitir", "POST", F({ fecha, ...mas }))).j;
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2028-02-01T10:00Z") });
  assert.equal((await e("2026-12-31")).numero, "010"); const a = await e("2027-01-01"); assert.equal(a.numero, "2027-001"); assert.equal((await e("2027-03-01")).numero, "2027-002");
  assert.equal((await e("2027-04-01", { rectifica: { id: a.id, motivo: "x" } })).numero, "R2027-001"); assert.equal((await e("2028-01-05")).numero, "2028-001");
  assert.match((await pide(env, "corregir", "POST", F({ id: (await e("2028-01-06")).id, motivo: "x", fecha: "2027-12-31" }))).j.error, /mismo año/);
});

test("enviar por correo", async t => {
  const { env, db } = entorno(), manda = [], real = globalThis.fetch; let responde = () => Response.json({ messageId: "1" }, { status: 201 });
  globalThis.fetch = async (u, o) => { manda.push({ u, ...JSON.parse(o.body) }); return responde(); }; t.after(() => globalThis.fetch = real);
  await pide(env, "emisor", "PUT", YO); const o = (await pide(env, "emitir", "POST", F())).j;
  const E = (mas = {}) => ({ envio: crypto.randomUUID(), id: o.id, para: "cliente@example.com", asunto: "Factura 010", texto: "Hola:\n\n<b>Aquí va</b>", ...mas }), manda1 = e => pide(env, "enviar", "POST", e), envios = async () => (await pide(env, "datos")).j.facturas.find(x => x.id === o.id).envios;
  assert.equal((await manda1(E())).estado, 503); Object.assign(env, { BREVO_LISTO: "si", BREVO_CLAVE: "x", WEB: "https://x.es" });
  for (const m of [{ para: "" }, { para: "a@b" }, { para: "a@example.com, b@example.com" }, { asunto: " " }, { texto: "" }, { envio: "1" }]) assert.equal((await manda1(E(m))).estado, 400, JSON.stringify(m));
  assert.equal((await manda1(E({ id: crypto.randomUUID() }))).estado, 404); assert.equal(manda.length, 0);
  // Rechazado: no queda apuntado y se puede corregir la misma. Sin respuesta: queda la duda
  responde = () => Response.json({}, { status: 400 }); assert.equal((await manda1(E())).estado, 502); assert.deepEqual(await envios(), []);
  responde = () => { throw new Error("red"); }; assert.equal((await manda1(E())).estado, 502); assert.equal((await envios())[0].estado, "dudosa");
  assert.equal((await pide(env, "corregir", "POST", F({ id: o.id, motivo: "x", lineas: [{ texto: "Uno", cups: "", importe: "50" }] }))).estado, 200);
  // Se quedó a medias hace rato: también es una duda
  db.prepare("INSERT INTO facturas_envios VALUES ('v', ?, 1, 'enviando', 'a@example.com', 'a', 'a')").run(o.id); assert.equal((await envios())[0].estado, "dudosa");
  assert.equal((await pide(env, "corregir", "POST", F({ id: o.id, motivo: "x", lineas: [{ texto: "Uno", cups: "", importe: "60" }] }))).estado, 200);
  responde = () => Response.json({}, { status: 201 }); manda.length = 0; const e = E();
  assert.equal((await manda1(e)).estado, 200); assert.equal((await manda1(e)).estado, 200); assert.equal(manda.length, 1); // repetido: un solo correo
  const c = manda[0]; assert.deepEqual([c.to, c.bcc, c.sender.name], [[{ email: "cliente@example.com" }], [{ email: c.sender.email }], YO.nombre]); assert.ok(c.htmlContent.includes("<br>&#60;b&#62;")); assert.ok(c.htmlContent.includes('src="https://x.es/logo-correo.png"') && c.htmlContent.includes('alt="YoSíAhorro"')); assert.equal(c.attachment[0].name, "Factura 010 Prueba S.L.pdf");
  assert.equal(Buffer.from(c.attachment[0].content, "base64").toString("latin1"), (await pide(env, `pdf/${o.id}`)).b);
  assert.equal((await envios()).at(-1).estado, "enviada");
  // Ya enviada: no se cambia ni se borra el envío, sale rectificativa y se envía esa
  assert.equal((await pide(env, "corregir", "POST", F({ id: o.id, motivo: "x" }))).estado, 409);
  assert.throws(() => db.exec("DELETE FROM facturas_envios WHERE estado = 'enviada'"), /no se borra/); assert.throws(() => db.exec("UPDATE facturas SET fecha = '2026-01-16'"), /no se cambia/);
  const r = (await pide(env, "emitir", "POST", F({ rectifica: { id: o.id, motivo: "x" } }))).j; assert.equal((await manda1(E())).estado, 409); assert.equal((await manda1(E({ id: r.id }))).estado, 200);
  const ficha = crypto.randomUUID(); assert.equal((await pide(env, `clientes/${ficha}`, "PUT", { ...CLIENTE, correo: "mal" })).estado, 400); assert.equal((await pide(env, `clientes/${ficha}`, "PUT", { ...CLIENTE, correo: "a@example.com" })).estado, 200);
  assert.equal((await pide(env, "datos")).j.clientes[0].correo, "a@example.com");
});
