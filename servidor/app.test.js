// La app instalable del panel. Todo inventado.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { entorno, JEFE, WEB } from "./entorno.prueba.js";

test("cada página del panel se puede instalar y lleva el botón de descargar la app", async () => {
  const { pide, db } = await entorno(); db.prepare("INSERT INTO miembros (id, padre, nombre, correo, estado, creado) VALUES ('m1', NULL, 'Ana', 'ana@example.com', 'activo', 1)").run();
  for (const quien of [JEFE, "ana@example.com"]) for (const u of ["", "/solicitudes", "/clientes", "/avisos", "/estudio", "/equipo", "/app", ...quien === JEFE ? ["/facturas", "/analisis"] : []]) {
    const { t, estado, r } = await pide(quien, `/panel${u}`); assert.equal(estado, 200, u);
    for (const x of ['rel="manifest" href="/app/panel.webmanifest"', 'src="/panel/app.js"', 'href="/panel/app">Descargar la app<']) assert.equal(t.split(x).length, 2, `${u} ${x}`);
    const c = r.headers.get("content-security-policy"); if (c) assert.ok(c.includes(`script-src ${WEB}/panel/app.js;`) && !/script-src[^;]*('self'|unsafe)/.test(c), u);
  }
});

test("el programa de la app no se guarda y solo lo recibe quien tiene acceso", async () => {
  const { pide } = await entorno(), r = await pide(JEFE, "/panel/app.js"); assert.equal(r.estado, 200); assert.equal(r.r.headers.get("cache-control"), "no-store"); assert.match(r.tipo, /javascript/);
  assert.equal((await pide(null, "/panel/app.js")).estado, 403); assert.equal((await pide(null, "/panel/app")).estado, 403);
});

test("la hoja de móvil solo se carga en la app, y la portada del cerdito no se repite", async () => {
  const { pide } = await entorno(), { t } = await pide(JEFE, "/panel"); assert.match(t, /href="\/app\/movil\.css" media="\(display-mode:standalone\) and \(pointer:coarse\)"/); assert.ok(t.includes('<div class="app-abre"'));
  assert.ok(!(await pide(JEFE, "/panel", { galleta: "a=1; ys-abierta=1" })).t.includes('<div class="app-abre"')); assert.equal((await pide(JEFE, "/panel/ensena.js")).estado, 200); assert.equal((await pide(null, "/panel/ensena.js")).estado, 403);
});

test("el manifiesto apunta a archivos que existen y no sale del panel", () => {
  const web = new URL("../web/", import.meta.url), m = JSON.parse(readFileSync(new URL("app/panel.webmanifest", web), "utf8"));
  assert.equal(m.display, "standalone"); for (const u of [m.start_url, m.scope, ...m.shortcuts.map(x => x.url)]) assert.ok(u.startsWith("/panel")); for (const i of m.icons) assert.ok(existsSync(new URL(i.src.slice(1), web)));
});
