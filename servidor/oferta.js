// Página que se comparte de una oferta: /oferta/luz-1150-904-246-plenitude-tarifa-24-h#ver-...
// Aquí solo llegan los totales anuales y su diferencia, que ya enseña la imagen. El consumo y la factura van detrás de la almohadilla,
// que el navegador no manda al servidor. La vista previa (imagen y texto) se calcula con esos totales.

import { slug } from "./calculo.js";
import { mesDe } from "./correo.js";

const ANCHO = 1200, ALTO = 630, CORTE = 398;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const entero = n => String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, ".");

export async function leeOferta(env, origen, codigo) {
  const m = /^(luz|gas)-(\d{1,6})-(\d{1,6})-(\d{1,6})-([a-z0-9-]{1,120})$/.exec(codigo);
  if (!m) return null;
  const tarifas = await (await env.ASSETS.fetch(`${origen}/tarifas.json`)).json(), o = (tarifas[m[1]] || []).find(x => slug(x) === m[5]);
  if (!o) return null; // solo se dibujan ofertas que existen
  const ahora = Number(m[2]), oferta = Number(m[3]), dif = Math.sign(ahora - oferta) * Number(m[4]);
  if (Math.abs(ahora - oferta - dif) > 1) return null; // la diferencia va aparte porque los totales ya vienen redondeados
  return {
    nombre: `${o.compania}, ${o.tarifa}`, dif,
    antes: dif > 0 ? (o.variable ? "Podríamos ahorrar" : "Podemos ahorrar") : "Pagaríamos", numero: dif ? `${entero(dif)} €` : "",
    despues: dif > 0 ? `al año en ${m[1]}` : dif < 0 ? "más al año" : "lo mismo que ahora", totales: `${entero(oferta)} € al año en vez de ${entero(ahora)} €`,
    condiciones: `${o.variable ? `Precio variable, a precios de ${mesDe(o)}` : `Precio fijo ${Number(o.duracion)} meses`}. ${o.permanencia ? `Permanencia de ${Number(o.permanencia)} meses` : "Sin permanencia"}.`,
    // En la imagen cabe menos texto
    pie: o.variable && `Precio variable, cálculo con precios de ${(o.mesPrecio || "").split("-").reverse().join("/") || "este mes"}. ${o.permanencia ? `Permanencia de ${Number(o.permanencia)} meses` : "Sin permanencia"}.`,
  };
}

export function paginaOferta(origen, codigo, d) {
  const titulo = [d.antes, d.numero, d.despues].filter(Boolean).join(" "), texto = `${d.nombre}. ${d.totales}. ${d.condiciones}`, u = `${origen}/oferta/${codigo}`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title>
<meta name="description" content="${esc(texto)}"><meta property="og:type" content="website"><meta property="og:locale" content="es_ES"><meta property="og:site_name" content="YoSíAhorro">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(texto)}"><meta property="og:url" content="${esc(u)}">
<meta property="og:image" content="${esc(u)}.png"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="${ANCHO}"><meta property="og:image:height" content="${ALTO}"><meta property="og:image:alt" content="${esc(titulo)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1fe082;color:#052a1b;font:600 20px/1.4 system-ui,sans-serif}a{color:inherit}</style><script src="/ir.js"></script></head><body><a href="/">Ver la oferta en YoSíAhorro</a></body></html>`;
}

let letras;
async function cargaLetras(env, origen) {
  const b = await (await env.ASSETS.fetch(`${origen}/letras/imagen.bin`)).arrayBuffer(), n = new DataView(b).getUint32(0, true);
  return { indice: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), puntos: new Uint8Array(b, 4 + n) };
}

const TINTAS = [["1fe082", "052a1b"], ["06402a", "ffffff"], ["06402a", "1fe082"], ["06402a", "b9dccb"]]; // fondo y letra
const PALETA = new Uint8Array(TINTAS.flatMap(([f, l]) => Array.from({ length: 16 }, (_, i) => [0, 2, 4].map(k => { const a = parseInt(f.slice(k, k + 2), 16), b = parseInt(l.slice(k, k + 2), 16); return Math.round(a + (b - a) * i / 15); }))).flat());
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });

function trozo(tipo, datos) {
  const r = new Uint8Array(datos.length + 12), v = new DataView(r.buffer);
  v.setUint32(0, datos.length); for (let i = 0; i < 4; i++) r[4 + i] = tipo.charCodeAt(i); r.set(datos, 8);
  let c = 0xffffffff; for (let i = 4; i < r.length - 4; i++) c = TABLA[(c ^ r[i]) & 255] ^ (c >>> 8);
  v.setUint32(r.length - 4, (c ^ 0xffffffff) >>> 0);
  return r;
}

export async function imagenOferta(env, origen, d) {
  const { indice, puntos } = letras ??= await cargaLetras(env, origen);
  const F = ANCHO + 1, px = new Uint8Array(F * ALTO); // cada fila empieza con un 0: PNG sin filtro
  for (let y = CORTE; y < ALTO; y++) px.fill(16, y * F + 1, (y + 1) * F);
  const pega = ([, ox, oy, w, h, ini], x, y, tinta) => {
    for (let j = 0; j < h; j++) for (let i = 0, q = (y + oy + j) * F + 1 + x + ox, s = ini + j * w; i < w; i++, q++, s++) { const v = puntos[s]; if (v) px[q] = Math.max(px[q], tinta * 16 + v); }
  };
  const mide = (t, k) => [...t].reduce((s, c) => s + (indice[k][c] || indice[k]["?"])[0], 0);
  // Prueba los tamaños de mayor a menor; si no cabe ni en el último, recorta
  const texto = (t, x, y, tinta, tamanos, max = ANCHO - x - 60) => {
    const k = tamanos.find(z => mide(t, z) <= max) || tamanos.at(-1);
    if (mide(t, k) > max) { while (t && mide(t + "…", k) > max) t = t.slice(0, -1); t += "…"; }
    let a = x; for (const c of t) { const g = indice[k][c] || indice[k]["?"]; if (g[3]) pega(g, Math.round(a), y, tinta); a += g[0]; }
    return a;
  };
  pega(indice.logo, 60, 40, 0);
  texto("yosiahorro.com", 1140 - Math.ceil(mide("yosiahorro.com", "p")), 92, 0, ["p"], 600);
  if (d.numero) { const a = texto(d.numero, 54, 350, 0, ["g", "m"], 860); texto(d.antes, 60, 178, 0, ["m"]); texto(d.despues, Math.round(a) + 24, 350, 0, ["m", "p", "n"]); }
  else { texto(d.antes, 60, 230, 0, ["m"]); texto(d.despues, 60, 306, 0, ["m"]); }
  texto(d.nombre, 60, 474, 1, ["m", "p", "n"]); texto(d.totales, 60, 538, 2, ["p", "n"]); texto(d.pie || `${d.condiciones} Cálculo anual estimado.`, 60, 592, 3, ["n"]);
  const cab = new Uint8Array(13), v = new DataView(cab.buffer); v.setUint32(0, ANCHO); v.setUint32(4, ALTO); cab[8] = 8; cab[9] = 3;
  const idat = new Uint8Array(await new Response(new Blob([px]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), trozo("IHDR", cab), trozo("PLTE", PALETA), trozo("IDAT", idat), trozo("IEND", new Uint8Array(0))]).arrayBuffer();
}
