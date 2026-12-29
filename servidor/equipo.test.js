// Quién ve qué en el panel. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { entorno, JEFE } from "./entorno.prueba.js";

const CANAL = "canal@example.com", SUB = "sub@example.com", OTRO = "otro@example.com", UUID = n => `00000000-0000-4000-8000-00000000000${n}`;
async function monta() {
  const e = await entorno(), alta = (id, padre, correo, nombre, zona = "") => e.db.prepare("INSERT INTO miembros (id, padre, nombre, correo, zona, estado, creado) VALUES (?, ?, ?, ?, ?, 'activo', 1)").run(id, padre, nombre, correo, zona);
  alta(UUID(1), null, CANAL, "Canal Uno"); alta(UUID(2), UUID(1), SUB, "Sub Uno", "Gijón, Avilés"); alta(UUID(3), null, OTRO, "Canal Dos", "Oviedo");
  // Una solicitud y un cliente, con aviso, para cada uno: jefe, canal, sub y otro
  [null, UUID(1), UUID(2), UUID(3)].forEach((c, i) => {
    const d = { nombre: `Persona${i}`, telefono: `60000000${i}`, nif: `DNI${i}`, iban: `IBAN${i}`, correo: `p${i}@example.com`, oferta: "X", texto: "t", suministro: { cups: "C", calle: "Calle", numero: "1", cp: "33201", municipio: "Gijon" } };
    e.db.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, avisada, token, datos, canal) VALUES (?, 'contrato', 'nueva', 'prueba', ?, 1, '', ?, ?)").run(`sol${i}`, Date.now(), JSON.stringify(d), c);
    e.db.prepare("INSERT INTO archivos VALUES (?, ?, 'factura', 'f.pdf', 'application/pdf', 3)").run(`sol${i}/a`, `sol${i}`); e.archivos.set(`sol${i}/a`, `PDF${i}`);
    e.db.prepare("INSERT INTO clientes (id, modo, creado, estado, nombre, correo, energia, consumo, consentimiento, token, canal) VALUES (?, 'prueba', 1, 'interesado', ?, ?, 'luz', '{\"p1\":4,\"p2\":4,\"c1\":80,\"c2\":65,\"c3\":115,\"dias\":30,\"total\":95}', ?, ?, ?)").run(`cli${i}`, `Cliente${i}`, `p${i}@example.com`, JSON.stringify({ cuando: Date.now(), texto: "t", solicitud: `sol${i}` }), `tok${i}`, c);
    e.db.prepare("INSERT INTO avisos VALUES (?, ?, 1, 'preparado', ?, 900, 700)").run(`avi${i}`, `cli${i}`, JSON.stringify({ compania: "Cia", tarifa: "T" }));
    e.db.prepare("INSERT INTO resultados (id, ref, clase, modo, dia, ambito, energia, compania, oferta, origen, comparo, grupo, canal) VALUES (?, ?, 'contrato', 'prueba', '2026-12-28', 'hogar', 'luz', 'Cia', 'Cia, T', 'directa', 0, ?, ?)").run(`res${i}`, `sol${i}`, `res${i}`, c);
    e.db.prepare("INSERT INTO comparativas (id, creada, datos, canal) VALUES (?, ?, ?, ?)").run(`${UUID(i)}`.replace("8000", "9000"), Date.now(), JSON.stringify({ nombre: `Estudio${i}`, oferta: "Cia", anual: 1, campos: {} }), c);
  });
  return e;
}
const VE = { [JEFE]: [0, 1, 2, 3], [CANAL]: [1, 2], [SUB]: [2], [OTRO]: [3] }, comp = i => UUID(i).replace("8000", "9000");

test("quien no está en el equipo no entra", async () => {
  const { pide, db, env } = await monta();
  for (const c of [null, "nadie@example.com"]) for (const r of ["/panel", "/panel/equipo", "/panel/precios", "/panel/sol0"]) assert.equal((await pide(c, r)).estado, 403);
  assert.equal((await pide("CANAL@Example.com", "/panel")).estado, 200);
  db.exec(`UPDATE miembros SET estado = 'pausa' WHERE id = '${UUID(1)}'`);
  for (const c of [CANAL, SUB]) assert.equal((await pide(c, "/panel")).estado, 403); // en pausa, tampoco su gente
  db.exec(`UPDATE miembros SET estado = 'activo', padre = '${UUID(2)}' WHERE id = '${UUID(1)}'`); // un bucle nunca da acceso
  for (const c of [CANAL, SUB]) assert.equal((await pide(c, "/panel")).estado, 403);
  env.JEFE = ""; assert.equal((await pide(JEFE, "/panel")).estado, 403);
});

test("cada uno ve todo lo suyo y lo de su gente, y nada más", async () => {
  const { pide } = await monta();
  for (const [c, ve] of Object.entries(VE)) for (const [ruta, marca] of [["/panel", "Persona"], ["/panel/solicitudes", "Persona"], ["/panel/avisos/personas", "Cliente"], ["/panel/avisos", "Cliente"], ["/panel/analisis/marcar", "Persona"], ["/panel/comparativas", "Estudio"]]) {
    const { t, estado } = await pide(c, ruta); assert.equal(estado, 200, ruta);
    for (const i of [0, 1, 2, 3]) assert.equal(t.includes(`${marca}${i}`), ve.includes(i), `${c} ${ruta} ${i}`);
  }
  for (const [c, ve] of Object.entries(VE)) for (const i of [0, 1, 2, 3]) {
    const bien = ve.includes(i) ? 200 : 404, s = await pide(c, `/panel/sol${i}`);
    assert.equal(s.estado, bien); assert.equal(s.t.includes(`DNI${i}`) && s.t.includes(`IBAN ${i}`), ve.includes(i));
    assert.equal((await pide(c, `/panel/sol${i}/archivo/a`)).estado, bien); assert.equal((await pide(c, `/panel/clientes/cli${i}`)).estado, bien);
  }
});

test("nadie cambia lo que no es suyo", async () => {
  const { pide, db } = await monta(), foto = () => JSON.stringify(["solicitudes", "clientes", "avisos", "resultados", "comparativas", "miembros", "archivos", "ajustes"].map(t => db.prepare(`SELECT * FROM ${t}`).all())), antes = foto();
  const est = JSON.stringify({ nombre: "Robo", oferta: "Cia", anual: 1, fecha: "2026-12-28", hasta: null, campos: { s: "hogar" } });
  for (const [ruta, o] of [["/panel/sol3/hecha", {}], ["/panel/sol3/borrar", {}], ["/panel/sol1/borrar", {}], ["/panel/sol1/crm-repetir", {}], ["/panel/clientes/cli3/estado", {}], ["/panel/clientes/cli1/borrar", {}], ["/panel/clientes/ejemplos", {}], ["/panel/avisos/avi3/descartar", {}], ["/panel/avisos/calcular", {}], ["/panel/avisos/avi1/probar", {}],
    ["/panel/analisis/marcar", { id: "res3", r: "contratado" }], ["/panel/equipo/pasar", { tipo: "solicitud", id: "sol3", a: "yo" }], ["/panel/equipo/pasar", { tipo: "solicitud", id: "sol1", a: UUID(3) }], ["/panel/equipo/pasar", { tipo: "solicitud", id: "sol1", a: "" }], ["/panel/equipo/pasar", { tipo: "cliente", id: "cli0", a: UUID(2) }],
    [`/panel/equipo/${UUID(2)}`, { nombre: "Otro", correo: "z@example.com", padre: "" }], [`/panel/equipo/${UUID(2)}/quitar`, {}], [`/panel/equipo/${UUID(2)}/pausa`, {}], [`/panel/equipo/${UUID(3)}/ver`, {}], ["/panel/equipo/inventar", {}], ["/panel/equipo/nuevo", { nombre: "Otro", correo: "z@example.com", padre: UUID(3) }], ["/panel/equipo/nuevo", { nombre: "Otro", correo: "z@example.com", padre: "" }]])
    assert.ok((await pide(CANAL, ruta, { method: "POST", datos: { ...o, x: "1" } })).estado >= 400 || ruta.endsWith("descartar"), ruta);
  assert.equal((await pide(CANAL, `/panel/comparativas/${comp(3)}`, { method: "PUT", datos: est })).estado, 404);
  assert.equal((await pide(CANAL, `/panel/comparativas/${comp(3)}`, { method: "DELETE" })).estado, 404);
  assert.equal((await pide(CANAL, "/panel/logos/cia", { method: "PUT", datos: "data:image/png;base64,iVBORw0KGgoA" })).estado, 403);
  assert.equal(foto(), antes);
  for (const r of ["/panel/facturas", "/panel/facturas/emisor", "/panel/facturas/enviar", "/panel/facturas.js", "/panel/analisis"]) assert.equal((await pide(CANAL, r)).estado, 404, r);
  assert.equal((await pide(CANAL, "/panel", { galleta: `ys-como=${UUID(3)}` })).t.includes("Persona3"), false); // la galleta solo vale para el jefe
});

test("aprobar avisos solo toca a los propios", async () => {
  const { pide, db } = await monta();
  await pide(CANAL, "/panel/avisos/enviar", { datos: { hasta: "9999999999999" } });
  const quedan = db.prepare("SELECT id FROM avisos WHERE estado = 'preparado' ORDER BY id").all().map(x => x.id);
  assert.deepEqual(quedan, ["avi0", "avi3"]);
});

test("pasar una solicitud lleva detrás a su cliente y avisa", async () => {
  const { pide, db, correos } = await monta(), canales = i => ["solicitudes WHERE id = 'sol", "clientes WHERE id = 'cli", "resultados WHERE id = 'res"].map(q => db.prepare(`SELECT canal FROM ${q}${i}'`).get().canal);
  assert.match((await pide(JEFE, "/panel/sol0")).t, /Sub Uno \(Gijón, Avilés\), es su zona/); // aunque uno lleve tilde y el otro no
  assert.equal((await pide(JEFE, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: "sol0", a: UUID(2) } })).ir, "/panel/sol0"); // directo al subcanal
  assert.deepEqual(canales(0), [UUID(2), UUID(2), UUID(2)]);
  assert.equal(correos.length, 1); assert.equal(correos[0].to, JEFE); assert.ok(!correos[0].text.includes("Persona0")); // en pruebas no sale nada hacia fuera
  assert.equal((await pide(SUB, "/panel/sol0")).estado, 200); assert.equal((await pide(OTRO, "/panel/sol0")).estado, 404);
  assert.equal((await pide(CANAL, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: "sol1", a: UUID(2) } })).ir, "/panel/sol1"); // el canal a su subcanal
  assert.deepEqual(canales(1), [UUID(2), UUID(2), UUID(2)]);
  await pide(CANAL, "/panel/equipo/pasar", { datos: { tipo: "cliente", id: "cli1", a: "yo" } }); assert.deepEqual(canales(1), [UUID(1), UUID(1), UUID(1)]);
  await pide(JEFE, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: "sol3", a: "yo" } }); assert.deepEqual(canales(3), [null, null, null]);
  assert.equal((await pide(OTRO, "/panel/sol3")).estado, 404);
  await pide(JEFE, "/panel/sol0/borrar", { method: "POST", datos: { x: "1" } }); assert.equal(db.prepare("SELECT count(*) n FROM pases WHERE ref = 'sol0'").get().n, 0);
});

test("un canal pide un comercial y no entra hasta que se aprueba", async () => {
  const { pide, db, correos } = await monta(), nuevo = { nombre: "Nuevo", correo: "Nuevo@Example.com", zona: "", padre: UUID(1) };
  assert.equal((await pide(CANAL, "/panel/equipo/nuevo", { datos: nuevo })).ir, "/panel/equipo"); assert.equal(correos.length, 1);
  const m = db.prepare("SELECT * FROM miembros WHERE correo = 'nuevo@example.com'").get(); assert.equal(m.estado, "pedido");
  assert.equal((await pide(CANAL, "/panel/equipo/nuevo", { datos: nuevo })).estado, 400); // repetido
  assert.equal((await pide(CANAL, "/panel/equipo/nuevo", { datos: { ...nuevo, correo: JEFE } })).estado, 400);
  assert.equal((await pide("nuevo@example.com", "/panel")).estado, 403);
  assert.equal((await pide(CANAL, "/panel/equipo/pasar", { datos: { tipo: "solicitud", id: "sol1", a: m.id } })).estado, 403);
  assert.equal((await pide(CANAL, `/panel/equipo/${m.id}/aprobar`, { method: "POST", datos: { x: "1" } })).estado, 404);
  await pide(JEFE, `/panel/equipo/${m.id}/aprobar`, { method: "POST", datos: { x: "1" } }); assert.equal((await pide("nuevo@example.com", "/panel")).estado, 200);
});

test("estudios y ofertas a mano de cada uno", async () => {
  const { pide, db } = await monta(), of = JSON.stringify({ tipo: "hogar-gas", compania: "Cia", tarifa: "T", factura: "Electrónica", duracion: 12, permanencia: 0, fijo: 5, consumo: .05, guardada: "2026-12-28" }), id = UUID(9);
  const r = await pide(CANAL, "/panel/ofertas/mia", { method: "PUT", datos: of }); assert.equal(r.estado, 200, r.t);
  await pide(JEFE, "/panel/ofertas/comun", { method: "PUT", datos: of });
  const l = async c => JSON.parse((await pide(c, "/panel/ofertas")).t).map(o => `${o.id}${o.ajena ? "*" : ""}`).sort();
  assert.deepEqual(await l(CANAL), ["comun*", "mia"]); assert.deepEqual(await l(OTRO), ["comun*"]); assert.deepEqual(await l(JEFE), ["comun"]);
  await pide(CANAL, "/panel/ofertas/comun", { method: "DELETE" }); assert.deepEqual(await l(JEFE), ["comun"]);
  const c = JSON.stringify({ nombre: "Alguien", oferta: "Cia, T", anual: 100, fecha: "2026-12-28", hasta: null, campos: { s: "hogar", k: "luz", compania: "Cia", tarifa: "T" } });
  assert.equal((await pide(SUB, `/panel/comparativas/${id}`, { method: "PUT", datos: c })).estado, 200);
  await pide(JEFE, `/panel/comparativas/${id}`, { method: "PUT", datos: c }); // guardarla otra vez no cambia de quién es
  assert.equal(db.prepare("SELECT canal FROM comparativas WHERE id = ?").get(id).canal, UUID(2)); assert.equal(db.prepare("SELECT canal FROM resultados WHERE ref = ?").get(id).canal, UUID(2));
});

test("ver el panel de otro, quitar a alguien y el equipo inventado", async () => {
  const { pide, db } = await monta(), { galleta } = await pide(JEFE, `/panel/equipo/${UUID(1)}/ver`, { method: "POST", datos: { x: "1" } });
  const v = await pide(JEFE, "/panel", { galleta }); assert.match(v.t, /Estás viendo el panel de Canal Uno/); assert.ok(!v.t.includes("Persona0") && v.t.includes("Persona2") && !v.t.includes("Facturas"));
  assert.equal((await pide(JEFE, "/panel/sol0", { galleta })).estado, 404);
  const e = await pide(JEFE, "/panel/estudio", { galleta }); assert.match(e.t, /<body data-equipo>/); assert.ok(!e.t.includes("/panel/facturas"));
  assert.ok((await pide(JEFE, "/panel/facturas")).t.includes("/panel/equipo"));
  await pide(JEFE, `/panel/equipo/${UUID(1)}/quitar`, { method: "POST", datos: { x: "1" } });
  assert.equal(db.prepare("SELECT canal FROM solicitudes WHERE id = 'sol1'").get().canal, null); assert.equal(db.prepare("SELECT padre FROM miembros WHERE id = ?").get(UUID(2)).padre, null); assert.equal((await pide(CANAL, "/panel")).estado, 403);
  await pide(JEFE, "/panel/equipo/inventar", { method: "POST", datos: { x: "1" } }); assert.equal(db.prepare("SELECT count(*) n FROM miembros WHERE inventado = 1").get().n, 4); assert.equal(db.prepare("SELECT count(*) n FROM solicitudes").get().n, 7);
  await pide(JEFE, "/panel/equipo/quitar-inventados", { method: "POST", datos: { x: "1" } }); assert.equal(db.prepare("SELECT count(*) n FROM miembros").get().n, 2); assert.equal(db.prepare("SELECT count(*) n FROM solicitudes").get().n, 4);
});

test("el código postal de una llamada dice a quién le toca", async () => {
  const { pide, db, env } = await monta(); env.LIMITE = { limit: async () => ({ success: true }) };
  db.exec(`UPDATE miembros SET zona = '332, 333' WHERE id = '${UUID(3)}'`);
  const manda = cp => pide(null, "/api/solicitudes", { method: "POST", datos: JSON.stringify({ tipo: "llamada", oferta: "X", nombre: "Ana", telefono: "600000009", cp, acepta: true }) });
  assert.equal((await manda("99999")).estado, 400); const r = await manda("33203"); assert.equal(r.estado, 201, r.t);
  const { id } = JSON.parse(r.t); db.prepare("UPDATE solicitudes SET estado = 'nueva' WHERE id = ?").run(id);
  const { t } = await pide(JEFE, `/panel/${id}`); assert.match(t, /33203 Asturias/); assert.match(t, /Canal Dos \(332, 333\), es su zona/);
});

test("añadir debajo de cualquiera, a cualquier nivel", async () => {
  const { pide, db } = await monta(), sel = t => /<option value="([^"]*)" selected>/.exec(t)[1], id = c => db.prepare("SELECT id FROM miembros WHERE correo = ?").get(c).id;
  let sobre = UUID(2); // un subcanal: los nuevos van por debajo, uno de otro
  for (const n of [3, 4, 5]) {
    const u = `/panel/equipo/nuevo?debajo=${sobre}`; assert.equal(sel((await pide(JEFE, u)).t), sobre);
    await pide(JEFE, u, { datos: { nombre: `Nivel${n}`, correo: `n${n}@example.com`, zona: "", padre: sobre } }); assert.equal(db.prepare("SELECT padre FROM miembros WHERE id = ?").get(id(`n${n}@example.com`)).padre, sobre); sobre = id(`n${n}@example.com`);
  }
  const { t } = await pide(JEFE, "/panel/equipo"); for (const x of ["Canal Uno", "Sub Uno", "Nivel3", "Nivel4", "Nivel5", "Subcanal de nivel 4"]) assert.ok(t.includes(x), x);
  assert.equal(sel((await pide(CANAL, `/panel/equipo/nuevo?debajo=${UUID(2)}`)).t), UUID(2)); assert.equal(sel((await pide(CANAL, `/panel/equipo/nuevo?debajo=${UUID(3)}`)).t), UUID(1)); // el de otro no vale
  await pide(CANAL, "/panel/equipo/nuevo", { datos: { nombre: "Pedido", correo: "pedido@example.com", zona: "", padre: UUID(2) } }); assert.equal(db.prepare("SELECT estado FROM miembros WHERE correo = 'pedido@example.com'").get().estado, "pedido");
});

test("sin origen propio no se cambia nada", async () => { const { pide } = await monta(); assert.equal((await pide(JEFE, "/panel/equipo/inventar", { method: "POST", datos: { x: "1" }, origin: "https://malo.es" })).estado, 403); });
