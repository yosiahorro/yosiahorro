// Buscador, filtros, páginas, cifras por persona y cambios a la vez. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { entorno, JEFE } from "./entorno.prueba.js";
import { llano } from "./equipo.js";

const CANAL = "canal@example.com", SUB = "sub@example.com", OTRO = "otro@example.com", U = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function monta() {
  const e = await entorno(), alta = (n, padre, correo, nombre) => e.db.prepare("INSERT INTO miembros (id, padre, nombre, correo, estado, creado) VALUES (?, ?, ?, ?, 'activo', 1)").run(U(n), padre, nombre, correo);
  alta(1, null, CANAL, "Canal Uno"); alta(2, U(1), SUB, "Sub Uno"); alta(3, null, OTRO, "Canal Dos");
  const sol = (n, canal, d, estado = "nueva") => e.db.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, avisada, token, datos, canal) VALUES (?, 'llamada', ?, 'prueba', ?, 1, '', ?, ?)").run(U(n), estado, Date.now() - n, JSON.stringify({ texto: "t", oferta: "X", telefono: "600000000", ...d }), canal);
  const cli = (n, canal, nombre) => e.db.prepare("INSERT INTO clientes (id, modo, creado, estado, nombre, energia, consumo, consentimiento, token, canal) VALUES (?, 'prueba', ?, 'interesado', ?, 'luz', NULL, '{\"cuando\":1,\"texto\":\"t\"}', ?, ?)").run(U(n), n, nombre, `t${n}`, canal);
  const est = (n, quien, x = {}, campos = {}) => e.pide(quien, `/panel/comparativas/${U(n)}`, { method: "PUT", datos: JSON.stringify({ nombre: `Estudio${n}`, oferta: "Cia, T", anual: 100, fecha: "2026-12-28", hasta: null, ...x, campos: { s: "hogar", k: "luz", compania: "Cia", tarifa: "T", total: "94,60", ...campos } }) });
  const lista = async (q, r = "") => JSON.parse((await e.pide(q, `/panel/comparativas${r}`)).t), va = async q => JSON.parse((await e.pide(q, "/panel/rendimiento")).t);
  return { ...e, sol, cli, est, lista, va };
}
const manda = (r, x = "1") => ({ method: "POST", datos: typeof r === "string" ? r : { ...r, x } });

test("busca sin acentos ni mayúsculas, por palabras, y el servidor y la base quitan las mismas letras", async () => {
  const { sol, cli, pide, db } = await monta(); sol(10, null, { nombre: "MARTÍA Núñez", titular: { nombre: "Bar Ñandú" } }); sol(11, null, { nombre: "Pepe 100%_" }); cli(12, null, "Íñigo Pérez");
  for (const [q, a, b] of [["nunez martia", 1, 0], ["ÑANDU", 1, 0], ["nunez pepe", 0, 0], ["100%_", 0, 1], ["%", 0, 1], ["' OR 1=1", 0, 0], ["", 1, 1], ["x".repeat(500), 0, 0]]) { const { t, estado } = await pide(JEFE, `/panel/solicitudes?q=${encodeURIComponent(q)}`); assert.equal(estado, 200); assert.equal(t.includes(U(10)), !!a, q); assert.equal(t.includes(U(11)), !!b, q); }
  assert.ok((await pide(JEFE, "/panel/avisos/personas?q=inigo+perez")).t.includes(U(12)));
  assert.ok((await pide(JEFE, '/panel/solicitudes?q="><script>')).t.includes("&#34;&#62;&#60;script"));
  const letras = "áàäâéèëêíìïîóòöôúùüûñçÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑÇ"; sol(13, null, { nombre: letras }); assert.ok(db.prepare("SELECT busca FROM solicitudes WHERE id = ?").get(U(13)).busca.startsWith(llano(letras)));
});

test("las páginas no repiten ni pierden a nadie", async () => {
  const { sol, pide } = await monta(), vistos = []; for (let i = 0; i < 65; i++) sol(100 + i, null, { nombre: "P" }, i % 2 ? "hecha" : "nueva");
  for (const p of [1, 2, 3]) vistos.push(...[...(await pide(JEFE, `/panel/solicitudes?p=${p}`)).t.matchAll(/href="\/panel\/([0-9a-f-]{36})"/g)].map(x => x[1]));
  assert.equal(vistos.length, 65); assert.equal(new Set(vistos).size, 65);
  assert.ok((await pide(JEFE, "/panel/solicitudes?p=99&ver=nueva")).t.includes("Del 31 al 33 de 33")); assert.equal((await pide(JEFE, "/panel/solicitudes?p=-4&ver=raro")).estado, 200);
});

test("ningún filtro enseña lo de otros", async () => {
  const { sol, cli, est, lista, va, pide } = await monta(); [null, U(1), U(2), U(3)].forEach((c, i) => { sol(20 + i, c, { nombre: `Persona${i}` }); cli(30 + i, c, `Cliente${i}`); }); await est(40, JEFE); await est(41, CANAL); await est(42, SUB); await est(43, OTRO);
  const ve = { [JEFE]: { "": [0, 1, 2, 3], yo: [0], [U(1)]: [1, 2], [U(2)]: [2] }, [CANAL]: { "": [1, 2], yo: [1], [U(2)]: [2], [U(3)]: [1, 2], [U(1)]: [1, 2] }, [SUB]: { "": [2], yo: [2], [U(1)]: [2], [U(3)]: [2] } };
  for (const [c, x] of Object.entries(ve)) for (const [de, l] of Object.entries(x)) {
    const s = (await pide(c, `/panel/solicitudes?de=${de}`)).t, k = (await pide(c, `/panel/avisos/personas?de=${de}`)).t, e = (await lista(c, `?de=${de}`)).lista.map(h => +h.nombre.slice(-1)).sort();
    for (const i of [0, 1, 2, 3]) { assert.equal(s.includes(`Persona${i}`), l.includes(i)); assert.equal(k.includes(`Cliente${i}`), l.includes(i)); } assert.deepEqual(e, l);
  }
  for (const [c, n, nombres] of [[JEFE, 4, ["Tú", "Canal Dos", "Canal Uno", "Sub Uno"]], [CANAL, 2, ["Tú", "Sub Uno"]], [SUB, 1, []]]) { const v = await va(c); assert.equal(v.total.estudios, n); assert.deepEqual(v.filas.map(f => f.nombre), nombres); }
  assert.equal((await va(JEFE)).filas[2].estudios, 2); // el canal, con su gente
  for (const [r, o] of [[`/panel/comparativas/${U(43)}`, {}], [`/panel/comparativas/${U(43)}/resultado`, manda('{"r":"contratado"}')], [`/panel/${U(23)}/para-estudio`, {}]]) assert.equal((await pide(CANAL, r, o)).estado, 404, r);
  assert.ok(!(await pide(SUB, "/panel")).t.includes("Persona1"));
});

test("la lista de estudios no lleva la factura, y marcar uno suma en quien toca", async () => {
  const { est, lista, va, pide } = await monta(); await est(40, SUB); await est(41, SUB, { nombre: "Gas" }, { k: "gas" });
  const l = await lista(JEFE); assert.ok(!JSON.stringify(l).includes("94,60")); assert.equal(l.resumen.n, 2); assert.equal((await lista(JEFE, "?k=gas")).lista[0].nombre, "Gas");
  assert.equal(JSON.parse((await pide(SUB, `/panel/comparativas/${U(40)}`)).t).campos.total, "94,60");
  assert.equal((await pide(SUB, `/panel/comparativas/${U(40)}/resultado`, manda('{"r":"otro"}'))).estado, 400);
  assert.equal((await pide(SUB, `/panel/comparativas/${U(40)}/resultado`, manda('{"r":"contratado"}'))).estado, 200);
  assert.equal((await lista(CANAL, "?r=contratado")).n, 1); assert.equal((await va(CANAL)).filas[1].contratados, 1);
  await pide(SUB, `/panel/comparativas/${U(40)}`, { method: "DELETE" }); assert.equal((await va(CANAL)).total.contratados, 1); // la cifra se queda
});

test("un duplicado para otro suministro cuenta aparte; una corrección, no", async () => {
  const { est, va, lista } = await monta(); await est(40, SUB, { nombre: "Ana" }); await est(41, SUB, { nombre: "Ana" }); assert.equal((await va(SUB)).total.clientes, 1); assert.equal((await va(SUB)).total.estudios, 1);
  await est(42, SUB, { nombre: "Ana" }, { suministro: "abc12345" }); const { total } = await va(SUB); assert.equal(total.clientes, 2); assert.equal(total.estudios, 2); assert.equal((await lista(SUB)).n, 3);
});

test("la firma es de cada uno", async () => {
  const { pide, db } = await monta(), f = async c => JSON.parse((await pide(c, "/panel/firma")).t);
  assert.equal((await pide(CANAL, "/panel/firma", { method: "PUT", datos: '{"gestor":"Uno","telefono":"600"}' })).estado, 200);
  assert.deepEqual(await f(CANAL), { gestor: "Uno", telefono: "600" }); for (const c of [JEFE, SUB, OTRO]) assert.deepEqual(await f(c), {});
  await pide(JEFE, `/panel/equipo/${U(1)}/quitar`, manda({})); assert.equal(db.prepare("SELECT count(*) n FROM ajustes WHERE clave LIKE 'firma:%'").get().n, 0);
});

test("si dos personas tocan lo mismo a la vez, nadie pisa al otro", async () => {
  const { sol, cli, pide, db } = await monta(); sol(20, U(1), { nombre: "A" }); cli(30, U(1), "B"); const estado = () => db.prepare("SELECT estado, canal FROM solicitudes WHERE id = ?").get(U(20));
  for (const c of [JEFE, CANAL]) await pide(c, `/panel/${U(20)}/hecha`, manda({ a: "hecha" })); assert.equal(estado().estado, "hecha");
  await pide(JEFE, `/panel/${U(20)}/hecha`, manda({ a: "nueva" })); assert.equal(estado().estado, "nueva");
  assert.equal((await pide(JEFE, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: U(20), de: U(1), a: U(3) } })).estado, 303);
  assert.equal((await pide(JEFE, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: U(20), de: U(1), a: U(2) } })).estado, 409); assert.equal(estado().canal, U(3));
  const version = /name="version" value="(\w+)"/.exec((await pide(JEFE, `/panel/clientes/${U(30)}`)).t)[1], consumo = p1 => ({ version, p1, p2: "4", c1: "80", c2: "60", c3: "90", dias: "30", total: "90", uno: "no" });
  assert.equal((await pide(CANAL, `/panel/clientes/${U(30)}/consumo`, { datos: consumo("5") })).estado, 303); assert.equal((await pide(JEFE, `/panel/clientes/${U(30)}/consumo`, { datos: consumo("9") })).estado, 409);
  assert.equal(JSON.parse(db.prepare("SELECT consumo FROM clientes WHERE id = ?").get(U(30)).consumo).p1, 5);
});
