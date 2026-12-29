// Cada uno recibe solo su comisión, ya descontada. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { entorno, JEFE } from "./entorno.prueba.js";

const A = "a@example.com", B = "b@example.com", C = "c@example.com", U = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function monta() {
  const e = await entorno(), alta = (n, padre, correo) => e.db.prepare("INSERT INTO miembros (id, padre, nombre, correo, estado, creado) VALUES (?, ?, ?, ?, 'activo', 1)").run(U(n), padre, `Miembro${n}`, correo);
  alta(1, null, A); alta(2, U(1), B); alta(3, U(2), C);
  e.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('comisiones:panel', ?)").run(JSON.stringify({ actualizado: "2026-12-29", lista: { "hogar-luz:cia-t": { fijo: 100 }, "negocio-luz3:cia-t": { fijo: 10, mwh: 2.5 } } }));
  const com = async (quien, galleta) => { const r = await e.pide(quien, "/panel/comisiones", { galleta }); assert.equal(r.estado, 200, r.t); return JSON.parse(r.t); };
  const pon = (n, v, mas = {}) => { const m = e.db.prepare("SELECT * FROM miembros WHERE id = ?").get(U(n)); return e.pide(JEFE, `/panel/equipo/${U(n)}`, { datos: { nombre: m.nombre, correo: m.correo, zona: "", padre: m.padre || "", reparto: v, ...mas } }); };
  return { ...e, com, pon };
}

test("cada uno recibe lo suyo ya descontado, y nada que descubra lo de arriba", async () => {
  const { com, pon, pide } = await monta(), luz = async (q, g) => (await com(q, g)).lista["hogar-luz:cia-t"]?.fijo;
  assert.equal(await luz(JEFE), 100); assert.equal(await luz(A), 85); assert.deepEqual((await com(A)).lista["negocio-luz3:cia-t"], { fijo: 8.5, mwh: 2.125 });
  assert.deepEqual(await com(B), { lista: {} }); assert.deepEqual(await com(C), { lista: {} });
  await pon(3, "10"); assert.deepEqual(await com(C), { lista: {} }); // falta el de en medio
  await pon(2, "20"); assert.equal(await luz(B), 68); assert.equal(await luz(C), 61.2); await pon(1, "7,5"); assert.equal(await luz(A), 92.5); await pon(1, ""); assert.equal(await luz(A), 85);
  assert.deepEqual(Object.keys(await com(B)), ["lista"]); assert.equal(await luz(JEFE, `ys-como=${U(2)}`), 68); // «Ver su panel» enseña lo que ve esa persona
  assert.equal((await pide(null, "/panel/comisiones")).t.includes("fijo"), false); assert.equal((await pide(A, "/panel/precios")).t.includes("fijo"), false);
  // En Equipo, un canal ve lo de su gente, pero no su propio porcentaje, y no puede cambiar ninguno
  const t = (await pide(A, "/panel/equipo")).t; assert.match(t, /Cobra un 20 % menos que tú/); assert.match(t, /Cobra un 10 % menos que Miembro2/); assert.ok(!t.includes("15 %")); assert.ok(!(await pide(A, "/panel/equipo/nuevo")).t.includes("reparto"));
  assert.equal((await pide(A, `/panel/equipo/${U(2)}`, { datos: { nombre: "Miembro2", correo: B, padre: U(1), reparto: "0" } })).estado, 404); assert.equal(await luz(B), 68);
  for (const v of ["101", "-5", "x", "1.234"]) assert.equal((await pon(2, v)).estado, 400, v); assert.equal(await luz(B), 68);
});

test("lo que pide un canal no lleva porcentaje, y al quitar a alguien su gente vuelve a empezar", async () => {
  const { com, pon, pide, db } = await monta(); await pide(A, "/panel/equipo/nuevo", { datos: { nombre: "Nueva Persona", correo: "n@example.com", padre: U(1), reparto: "1" } });
  assert.equal(db.prepare("SELECT reparto FROM miembros WHERE correo = 'n@example.com'").get().reparto, null);
  await pon(2, "20"); await pon(3, "10"); await pide(JEFE, `/panel/equipo/${U(2)}/quitar`, { datos: { x: "1" } }); assert.deepEqual(await com(C), { lista: {} }); assert.match((await pide(JEFE, "/panel/equipo")).t, /Sin comisión puesta/);
});

test("un contrato guarda el reparto del día en que se hizo", async () => {
  const { pon, pide, db } = await monta(); await pon(2, "20"); const est = n => pide(B, `/panel/comparativas/${U(n)}`, { method: "PUT", datos: JSON.stringify({ nombre: `E${n}`, oferta: "Cia, T", anual: 100, fecha: "2026-12-28", hasta: null, campos: { s: "hogar", k: "luz", compania: "Cia", tarifa: "T" } }) });
  const marca = (n, r) => pide(B, `/panel/comparativas/${U(n)}/resultado`, { method: "POST", datos: JSON.stringify({ r }) }), rep = n => db.prepare("SELECT reparto FROM resultados WHERE ref = ?").get(U(n)).reparto;
  await est(30); await est(31); await marca(30, "firma"); assert.equal(rep(30), null); await marca(30, "contratado"); assert.deepEqual(JSON.parse(rep(30)), [[U(2), 20], [U(1), 15]]);
  await pon(2, "50"); await marca(30, "contratado"); assert.deepEqual(JSON.parse(rep(30))[0], [U(2), 20]); await marca(31, "contratado"); assert.deepEqual(JSON.parse(rep(31))[0], [U(2), 50]); await marca(30, "pendiente"); assert.equal(rep(30), null);
});
