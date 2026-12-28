// Quién sale en Clientes: solo los enviados a firma y los contratados. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { entorno, JEFE } from "./entorno.prueba.js";
import { preparaAvisos } from "./clientes.js";

const CANAL = "canal@example.com", SUB = "sub@example.com", OTRO = "otro@example.com", U = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function monta() {
  const e = await entorno(), alta = (n, padre, correo) => e.db.prepare("INSERT INTO miembros (id, padre, nombre, correo, estado, creado) VALUES (?, ?, ?, ?, 'activo', 1)").run(U(n), padre, `Miembro${n}`, correo);
  alta(1, null, CANAL); alta(2, U(1), SUB); alta(3, null, OTRO);
  const sol = async (n, canal = null, d = {}) => { e.db.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, avisada, token, datos, canal) VALUES (?, 'llamada', 'nueva', 'prueba', ?, 1, '', ?, ?)").run(U(n), Date.now() - n, JSON.stringify({ texto: "t", oferta: "X", nombre: `Persona${n}`, telefono: "600000000", ...d }), canal); await e.pide(JEFE, `/panel/${U(n)}`); }; // al abrirla se apunta su resultado
  const ficha = (n, sol, canal = null) => e.db.prepare("INSERT INTO clientes (id, modo, creado, estado, nombre, correo, energia, consumo, consentimiento, token, canal) VALUES (?, 'prueba', 1, 'interesado', ?, ?, 'luz', '{\"p1\":4,\"p2\":4,\"c1\":80,\"c2\":65,\"c3\":115,\"dias\":30,\"total\":95}', ?, ?, ?)").run(U(n), `Ficha${n}`, `f${n}@example.com`, JSON.stringify({ cuando: Date.now(), texto: "t", solicitud: U(sol) }), `t${n}`, canal);
  const est = (n, quien = JEFE, campos = {}, nombre = `Estudio${n}`) => e.pide(quien, `/panel/comparativas/${U(n)}`, { method: "PUT", datos: JSON.stringify({ nombre, oferta: "Cia, T", anual: 100, fecha: "2026-12-28", hasta: null, campos: { s: "hogar", k: "luz", compania: "Cia", tarifa: "T", ...campos } }) });
  const res = n => e.db.prepare("SELECT id, resultado FROM resultados WHERE ref = ?").get(U(n)), marca = (n, r, quien = JEFE, vuelve = "") => e.pide(quien, "/panel/analisis/marcar", { datos: { id: res(n).id, r, vuelve } });
  const marcaEst = (n, r, quien = JEFE) => e.pide(quien, `/panel/comparativas/${U(n)}/resultado`, { method: "POST", datos: JSON.stringify({ r }) });
  // Los nombres que salen en la lista, en orden
  const lista = async (q = "", quien = JEFE) => { const r = await e.pide(quien, `/panel/clientes${q}`); assert.equal(r.estado, 200, r.t); return [...r.t.matchAll(/<li class="fx[^>]*><div><a [^>]*>(\w+)<\/a>/g)].map(x => x[1]); };
  return { ...e, sol, ficha, est, res, marca, marcaEst, lista };
}

test("quien solo pide información no sale en Clientes; al enviarlo a firma o contratar, sí", async () => {
  const { sol, ficha, est, marca, marcaEst, lista, pide, db } = await monta(); await sol(10); await sol(11); await sol(12); ficha(20, 12); await est(30); await est(31);
  assert.deepEqual(await lista(), []); assert.match((await pide(JEFE, "/panel/avisos/personas")).t, /Ficha20/);
  await marca(10, "firma"); await marca(11, "contratado"); await marca(12, "firma"); await marcaEst(30, "firma"); await marca(31, "perdido");
  assert.deepEqual((await lista("?ver=firma")).sort(), ["Estudio30", "Ficha20", "Persona10"]); assert.deepEqual(await lista("?ver=contratado"), ["Persona11"]); assert.equal((await lista()).length, 4); assert.equal((await lista()).at(-1), "Persona11");
  assert.deepEqual(await lista("?q=persona10"), ["Persona10"]); assert.deepEqual(await lista("?energia=gas"), []);
  assert.equal(db.prepare("SELECT estado FROM solicitudes WHERE id = ?").get(U(10)).estado, "hecha");
  await marca(10, "perdido"); await marca(11, "pendiente"); assert.deepEqual((await lista()).sort(), ["Estudio30", "Ficha20"]);
});

test("cada uno ve en Clientes solo lo suyo, también con filtros", async () => {
  const { sol, ficha, est, marca, marcaEst, lista } = await monta(), quien = [null, U(1), U(2), U(3)], correo = [JEFE, CANAL, SUB, OTRO];
  for (const i of [0, 1, 2, 3]) { await sol(10 + i, quien[i]); await marca(10 + i, "firma"); await sol(40 + i, quien[i]); ficha(20 + i, 40 + i, quien[i]); await marca(40 + i, "contratado"); await est(30 + i, correo[i]); await marcaEst(30 + i, "contratado"); }
  const ve = { [JEFE]: { "": [0, 1, 2, 3], yo: [0], [U(1)]: [1, 2] }, [CANAL]: { "": [1, 2], yo: [1], [U(2)]: [2], [U(3)]: [1, 2] }, [SUB]: { "": [2], [U(1)]: [2] }, [OTRO]: { "": [3] } };
  for (const [c, x] of Object.entries(ve)) for (const [de, l] of Object.entries(x)) assert.deepEqual((await lista(`?de=${de}`, c)).sort(), l.flatMap(i => [`Persona${10 + i}`, `Ficha${20 + i}`, `Estudio${30 + i}`]).sort(), `${c} ${de}`);
  assert.equal((await marca(13, "contratado", CANAL)).estado, 404); // lo de otro no se marca
});

test("la misma persona no sale dos veces, y el estudio lleva detrás a su solicitud", async () => {
  const { sol, est, marcaEst, marca, lista, res } = await monta(); await sol(10, U(1)); await sol(11, U(3)); await est(30, CANAL, { solicitud: U(10) }); await est(31, CANAL, { solicitud: U(11) });
  await marcaEst(30, "firma", CANAL); assert.equal(res(10).resultado, "firma"); assert.deepEqual(await lista(), ["Persona10"]);
  await marcaEst(30, "contratado", CANAL); assert.equal(res(10).resultado, "contratado");
  await marcaEst(30, "pendiente", CANAL); assert.equal(res(10).resultado, "pendiente"); assert.deepEqual(await lista(), []);
  await marcaEst(30, "perdido", CANAL); assert.equal(res(10).resultado, "pendiente"); // perder un estudio no pierde la solicitud
  await marcaEst(31, "contratado", CANAL); assert.equal(res(11).resultado, "pendiente"); // no toca la solicitud de otro
  await marca(10, "contratado"); await marcaEst(30, "firma", CANAL); assert.equal(res(10).resultado, "contratado"); // no da un paso atrás
});

test("en la ficha se envía a firma, se apunta el contrato y se quita, y los avisos siguen", async () => {
  const { sol, ficha, res, lista, pide, db, env } = await monta(); await sol(10); ficha(20, 10); const u = `/panel/clientes/${U(20)}`, version = async () => /name="version" value="(\w+)"/.exec((await pide(JEFE, u)).t)[1];
  await pide(JEFE, `${u}/firma`, { datos: { x: "1" } }); assert.equal(res(10).resultado, "firma"); assert.deepEqual(await lista("?ver=firma"), ["Ficha20"]);
  db.prepare("UPDATE clientes SET tarifa = ? WHERE id = ?").run(JSON.stringify({ compania: "Cia", tarifa: "T", duracion: 12, permanencia: 12, potencia: [.1, .1], consumo: [.1] }), U(20));
  assert.equal((await pide(JEFE, `${u}/contratado`, { datos: { version: await version(), tarifa: "igual", dia: "2026-12-28" } })).estado, 303);
  assert.equal(res(10).resultado, "contratado"); assert.deepEqual(await lista("?ver=contratado"), ["Ficha20"]); assert.match((await pide(JEFE, "/panel/clientes")).t, /Permanencia hasta el/);
  await pide(JEFE, `${u}/estado`, { datos: { a: "parar" } }); assert.deepEqual(await lista(), ["Ficha20"]); // sin avisos sigue siendo cliente
  await pide(JEFE, `${u}/estado`, { datos: { a: "avisar" } });
  await pide(JEFE, `${u}/sin-contrato`, { datos: { version: await version() } }); assert.deepEqual(await lista(), []); const c = db.prepare("SELECT * FROM clientes WHERE id = ?").get(U(20)); assert.equal(c.estado, "interesado"); assert.equal(c.contratada, null); assert.equal(res(10).resultado, "pendiente");
  // Quien solo preguntó sigue recibiendo avisos de ahorro
  env.ASSETS = { fetch: async () => Response.json({ luz: [{ compania: "Barata", tarifa: "Uno", duracion: 12, permanencia: 0, potencia: [.01, .01], consumo: [.01] }], gas: [] }) };
  db.prepare("UPDATE clientes SET tarifa = NULL").run(); assert.equal(await preparaAvisos(env, "https://x.es", true), 1); assert.match((await pide(JEFE, "/panel/avisos")).t, /Ficha20[\s\S]*Solo preguntó|Solo preguntó[\s\S]*Ficha20/);
  const a = db.prepare("SELECT id FROM avisos").get().id; assert.equal((await pide(JEFE, `/panel/avisos/${a}/descartar`, { datos: { vuelve: "energia=luz" } })).ir, "/panel/avisos?energia=luz"); assert.equal(db.prepare("SELECT estado FROM avisos").get().estado, "descartado");
});

test("enviado a firma no cuenta como contrato, y solo uno de sus estudios puede estarlo", async () => {
  const { est, marcaEst, res, pide } = await monta(); await est(30, JEFE, {}, "Ana"); await est(31, JEFE, { compania: "Otra" }, "Ana");
  await marcaEst(30, "firma"); await marcaEst(31, "firma"); assert.equal(res(31).resultado, "firma");
  const v = JSON.parse((await pide(JEFE, "/panel/rendimiento")).t).total; assert.equal(v.firma, 1); assert.equal(v.contratados, 0);
  await marcaEst(31, "contratado"); assert.equal(res(30).resultado === "firma", false);
});

test("marcar devuelve a la misma lista y nunca a otra web; una firma sin nombre avisa", async () => {
  const { sol, marca, pide, db } = await monta(); await sol(10);
  assert.equal((await marca(10, "firma", JEFE, "clientes?ver=firma&p=2")).ir, "/panel/clientes?ver=firma&p=2"); assert.ok((await marca(10, "firma", JEFE, "//malo.es?x=1")).ir.startsWith("/panel/analisis/marcar"));
  assert.equal((await pide(JEFE, `/panel/${U(10)}/hecha`, { datos: { a: "hecha", vuelve: "ver=nueva&q=//x" } })).ir, "/panel/solicitudes?ver=nueva&q=%2F%2Fx");
  db.exec("UPDATE resultados SET ref = NULL"); assert.match((await pide(JEFE, "/panel/clientes")).t, /1 enviado a firma sin nombre/); assert.match((await pide(JEFE, "/panel/analisis/marcar?ver=firma")).t, /Datos ya borrados/);
});
