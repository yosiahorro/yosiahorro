// Precios del mercado mayorista: OMIE (luz, España) y MIBGAS (gas, PVB). Se leen de sus webs oficiales.
// Nunca se estima un dato: si una fuente falla o no ha publicado, ese día se queda sin fila.

const FUENTE = {
  omie: d => `https://www.omie.es/es/file-download?parents=marginalpdbc&filename=marginalpdbc_${d.replaceAll("-", "")}.1`,
  mibgasDia: d => `https://www.mibgas.es/es/ajax/table/daily-price/pvb/export?date=${d.split("-").reverse().join("/")}`,
  mibgasAnual: a => `https://www.mibgas.es/es/file-access/MIBGAS_Data_${a}.csv?path=AGNO_${a}/XLS`,
};
const REPASO = 10; // días hacia atrás que se vuelven a pedir si faltan
const reloj = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" });
export const suma = (dia, n) => new Date(Date.parse(dia) + n * 864e5).toISOString().slice(0, 10);
const redondea = n => Math.round(n * 100) / 100;
const precioValido = n => Number.isFinite(n) && n > -1000 && n < 10000;

// Fichero marginalpdbc: año;mes;día;periodo;precio Portugal;precio España;
export function leeOmie(texto, dia) {
  if (!texto.startsWith("MARGINALPDBC")) throw new Error("OMIE: formato inesperado");
  const p = [];
  for (const l of texto.split("\n")) {
    const c = l.trim().split(";");
    if (c.length < 6) continue;
    if (`${c[0]}-${c[1].padStart(2, "0")}-${c[2].padStart(2, "0")}` !== dia || Number(c[3]) !== p.length + 1 || c[5] === "" || !precioValido(Number(c[5]))) throw new Error("OMIE: datos incoherentes");
    p.push(Number(c[5]));
  }
  // 96 cuartos de hora; 92 y 100 los días de cambio de hora
  if (![92, 96, 100].includes(p.length)) throw new Error(`OMIE: ${p.length} periodos`);
  return { mercado: "luz", dia, precio: redondea(p.reduce((a, b) => a + b, 0) / p.length), minimo: Math.min(...p), maximo: Math.max(...p), detalle: JSON.stringify(p) };
}

const gas = (dia, precio) => ({ mercado: "gas", dia, precio, minimo: null, maximo: null, detalle: null });

// Fichero anual de MIBGAS: el producto GDAES_D+1 es el gas que se entrega al día siguiente
export function leeMibgasAnual(texto) {
  if (!texto.includes("MIBGAS Daily Price")) throw new Error("MIBGAS: formato inesperado");
  return [...texto.matchAll(/;GDAES_D\+1;PVB;ES;(\d\d)\/(\d\d)\/(\d{4});[^;]*;(-?[\d.]+);/g)]
    .map(m => gas(`${m[3]}-${m[2]}-${m[1]}`, Number(m[4]))).filter(f => precioValido(f.precio));
}

// Tabla del día en la web de MIBGAS: sale antes que el fichero anual. La fila es: Diario,28/12,"63,00"
export function leeMibgasDia(texto, manana) {
  if (!texto.includes("Product,Delivery")) throw new Error("MIBGAS: formato inesperado");
  const [, m, d] = manana.split("-"), f = texto.match(new RegExp(`^Diario,"?${d}/${m}"?,"?(-?\\d+(?:,\\d+)?)"?\\s*$`, "m"));
  return f ? gas(manana, Number(f[1].replace(",", "."))) : null;
}

async function baja(u) {
  const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 (compatible; comparador-tarifas)" }, signal: AbortSignal.timeout(20000) });
  if (r.status === 404) { await r.body?.cancel(); return null; } // todavía sin publicar
  if (!r.ok) throw new Error(`${new URL(u).hostname} respondió ${r.status}`);
  return r.text();
}

async function guarda(env, filas) {
  if (!filas.length) return;
  const q = env.DB.prepare(`INSERT INTO mercado (mercado, dia, precio, minimo, maximo, detalle, leida) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (mercado, dia) DO UPDATE SET precio = excluded.precio, minimo = excluded.minimo, maximo = excluded.maximo, detalle = excluded.detalle, leida = excluded.leida WHERE precio <> excluded.precio`);
  await env.DB.batch(filas.map(f => q.bind(f.mercado, f.dia, f.precio, f.minimo, f.maximo, f.detalle, Date.now())));
}

// Cada hora pide solo lo que falta. El precio de mañana sale hacia las 13:00 (luz) y las 18:00 (gas).
export async function actualizaMercado(env, ahora = new Date()) {
  const [hoy, h] = reloj.format(ahora).split(" "), hora = Number(h.slice(0, 2)), manana = suma(hoy, 1), desde = suma(hoy, -REPASO);
  const { results } = await env.DB.prepare("SELECT mercado, dia FROM mercado WHERE dia >= ?").bind(desde).all();
  const hay = new Set(results.map(r => r.mercado + r.dia)), dias = [...Array(REPASO + 1).keys()].map(i => suma(desde, i));
  const intenta = async (que, f) => { try { await f(); } catch (e) { console.error("mercado", que, e.message); } };

  for (const d of [...dias, ...(hora >= 12 ? [manana] : [])]) if (!hay.has("luz" + d)) await intenta(`luz ${d}`, async () => {
    const t = await baja(FUENTE.omie(d));
    if (t) await guarda(env, [leeOmie(t, d)]);
  });

  if (hora >= 17 && !hay.has("gas" + manana)) await intenta(`gas ${manana}`, async () => {
    const t = await baja(FUENTE.mibgasDia(hoy)), f = t && leeMibgasDia(t, manana);
    if (f) await guarda(env, [f]);
  });
  // Una vez al día, y siempre que falte algo, se contrasta con el fichero anual por si MIBGAS ha corregido un precio
  if (hora === 11 || dias.some(d => !hay.has("gas" + d))) for (const a of new Set([suma(desde, -1).slice(0, 4), hoy.slice(0, 4)])) await intenta(`gas ${a}`, async () => {
    const t = await baja(FUENTE.mibgasAnual(a));
    if (t) await guarda(env, leeMibgasAnual(t).filter(f => f.dia >= desde && f.dia <= manana));
  });
}

// Lo que lee la web: desde el día 1 de hace seis meses, y el detalle horario de los dos últimos días
export async function datosMercado(env, ahora = new Date()) {
  const [a, m] = reloj.format(ahora).split("-").map(Number), desde = new Date(Date.UTC(a, m - 7, 1)).toISOString().slice(0, 10);
  const [filas, detalle] = await env.DB.batch([
    env.DB.prepare("SELECT mercado, dia, precio, minimo, maximo FROM mercado WHERE dia >= ? ORDER BY dia").bind(desde),
    env.DB.prepare("SELECT dia, detalle FROM mercado WHERE mercado = 'luz' ORDER BY dia DESC LIMIT 2"),
  ]);
  return {
    luz: filas.results.filter(f => f.mercado === "luz").map(f => [f.dia, f.precio, f.minimo, f.maximo]),
    gas: filas.results.filter(f => f.mercado === "gas").map(f => [f.dia, f.precio]),
    horas: Object.fromEntries(detalle.results.map(f => [f.dia, JSON.parse(f.detalle)])),
  };
}
