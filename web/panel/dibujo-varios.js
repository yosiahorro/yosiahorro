// El estudio de un cliente con varios suministros: portada con el ahorro total y, después, una hoja con las cuentas de cada suministro.
// Mismo estilo y mismas piezas que el de uno solo, que sigue en dibujo.js.
import { bloqueCondiciones, CORAL, DA, ent, ficha, G, hojaCuentas, MA, pagina, pie, pincel, RAYA, SOL, SUAVE, TEXTO, TINTA, titular, cadaMes, VIVO } from "./dibujo.js";

const euros = n => `${ent(n)}\u00a0€`, TONOS = [VIVO, SOL, CORAL, "#c9ee8f", "#7fe9bd", RAYA];
// Las hojas del PDF y de «Ver», sea un suministro o varios. Cada una es una función que la dibuja: con 50 suministros no caben todas en memoria
export const hojas = d => d.varios ? [e => portada(d, e), ...d.varios.map(x => e => hojaCuentas(x, e))] : [e => pagina(d, e), e => hojaCuentas(d, e)];
export const dice = (d, i) => !i ? "" : d.varios ? `Hoja ${i + 1}, ${d.varios[i - 1].nombre}` : "Segunda hoja, con las cuentas";
// Pone las hojas en caja y devuelve cómo soltarlas. Con varios suministros, solo están dibujadas las que se ven y las de al lado
export function cuelga(caja, d, nombre, raiz = null) {
  const l = hojas(d), rotula = (c, i) => { c.setAttribute("role", "img"); c.setAttribute("aria-label", [nombre, dice(d, i)][i ? 1 : 0]); return c; }, vacia = i => rotula(Object.assign(document.createElement("canvas"), { width: 2480, height: 3508 }), i);
  if (!d.varios) { const c = l.map((f, i) => rotula(f(), i)); caja.append(...c); return () => { for (const x of c) x.width = x.height = 0; }; }
  const puestas = l.map((_, i) => vacia(i)), hechas = new Set(), ojo = new IntersectionObserver(es => { for (const e of es) { const i = puestas.indexOf(e.target); if (i < 0 || hechas.has(i) === e.isIntersecting) continue; const n = e.isIntersecting ? rotula(l[i](), i) : vacia(i), v = puestas[i]; hechas[e.isIntersecting ? "add" : "delete"](i); puestas[i] = n; ojo.unobserve(v); v.replaceWith(n); v.width = v.height = 0; ojo.observe(n); } }, { root: raiz, rootMargin: "700px" });
  caja.append(...puestas); for (const c of puestas) ojo.observe(c); return () => { ojo.disconnect(); for (const c of puestas) c.width = c.height = 0; };
}

function portada(d, escala = 2) {
  const W = 1240, H = 1754, M = MA, D = DA, P = pincel(W, H, escala), { g, t, cifra, caja } = P;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = VIVO; g.fillRect(0, 0, W, 736);
  P.encaja(d.marca, M, 56, 330, 68, true);
  t("Estudio personalizado", D, 84, { z: 27, w: 700, a: "right" }); t(d.hoy, D, 117, { z: 23, a: "right" });
  t("Hecho a medida para", M, 214, { z: 32, w: 600 }); t(d.nombre, M - 3, 298, { z: 90, w: 700, f: G, max: D - M }); t(d.base, M, 352, { z: 26, max: D - M }); if (d.quedan) t(d.quedan, M, 386, { z: 22, max: D - M });
  t(`${titular(d)}${d.iva}`, M, 446, { z: 32, w: 700, max: 690 }); cifra(ent(d.anual), M - 10, 672, 276, 690, TINTA);
  caja(796, 412, D - 796, 264, 22, TINTA); t("Cada mes", 834, 468, { z: 32, w: 700, c: "#fff" }); cifra(ent(d.mensual), 828, 592, 140, D - 862, VIVO);
  t(d.variable ? cadaMes(d) : "menos entre todas tus facturas", 834, 640, { z: 25, w: 600, c: "#fff", max: D - 868 });

  // Dos tiques, como en el estudio de una factura, con lo que cuestan todas en un año
  const x1 = M, wT = 226, x2 = M + wT + 26, y0 = 838, hT = 420, h2 = Math.max(112, hT * d.nuevo.tot / d.total), hueco = hT - h2;
  t(`Todas tus facturas en un año${d.iva}`, M, 802, { z: 32, w: 700, f: G, max: 520 });
  P.tique(x1, y0, wT, hT, CORAL); P.tique(x2, y0, wT, h2, VIVO);
  t("Hoy pagas", x1 + 22, y0 + 42, { z: 23, w: 600 }); t(euros(d.total), x1 + 22, y0 + 88, { z: 42, w: 700, f: G, max: wT - 40 });
  t("Pagarías", x2 + 22, y0 + 42, { z: 23, w: 600 }); t(euros(d.nuevo.tot), x2 + 22, y0 + 88, { z: 42, w: 700, f: G, max: wT - 40 });
  if (hueco > 26) {
    g.strokeStyle = TEXTO; g.lineWidth = 2.5; g.setLineDash([9, 8]); g.beginPath(); g.moveTo(x2 + 2, y0 + h2 + 4); g.lineTo(x2 + 2, y0 + hT - 2); g.lineTo(x2 + wT - 2, y0 + hT - 2); g.lineTo(x2 + wT - 2, y0 + h2 + 4); g.stroke(); g.setLineDash([]);
    if (hueco > 62) { const m = y0 + h2 + hueco / 2; t(`−${euros(d.anual)}`, x2 + wT / 2, m + (hueco > 96 ? 3 : 12), { z: 36, w: 700, f: G, c: TEXTO, a: "center", max: wT - 30 }); if (hueco > 96) t("al año", x2 + wT / 2, m + 32, { z: 21, w: 600, c: TEXTO, a: "center" }); }
  }

  // La compañía y la cuenta de cada suministro o, si son muchos, por tipos
  const X = 632, A = D - X, xt = d.logo ? X + 276 : X, at = D - xt, cA = D - 142, L = d.filas, hf = Math.min(62, 296 / L.length);
  if (d.logo) { g.strokeStyle = RAYA; g.lineWidth = 2; g.beginPath(); g.roundRect(X, 774, 250, 122, 16); g.stroke(); ficha(P, d.logo, X + 1, 775, 248, 120, 15); }
  t(d.companias.length > 1 ? "Tus nuevas compañías" : "Tu nueva compañía", xt, 808, { z: 23, c: SUAVE }); t(d.o.compania, xt, d.logo ? 847 : 852, { z: d.logo ? 33 : 46, w: 700, f: G, max: at }); t(d.o.tarifa, xt, d.logo ? 881 : 888, { z: 24, w: 600, max: at });
  let y = 946; t("Así sale la cuenta, al año", X, y, { z: 23, w: 700 }); t("Hoy", cA, y, { z: 23, w: 700, a: "right" }); t("Nueva", D, y, { z: 23, w: 700, a: "right" }); y += 14;
  for (const l of L) {
    g.fillStyle = RAYA; g.fillRect(X, y, A, 1.5); const b = y + (hf < 48 ? 18 : hf * .44);
    t(l.n, X, b, { z: 23, w: 600, max: A - 270 }); t(l.sub, X, b + (hf < 48 ? 18 : 23), { z: hf < 48 ? 16 : 18, c: SUAVE, max: A - 270 }); t(euros(l.hoy), cA, b, { z: 23, c: SUAVE, a: "right" }); t(euros(l.nueva), D, b, { z: 23, w: 600, a: "right" }); y += hf;
  }
  g.fillStyle = TINTA; g.fillRect(X, y, A, 3); t("Total con impuestos", X, y + 38, { z: 25, w: 700, max: A - 290 }); t(euros(d.total), cA, y + 38, { z: 24, w: 600, c: SUAVE, a: "right" }); t(euros(d.nuevo.tot), D, y + 38, { z: 30, w: 700, f: G, c: TEXTO, a: "right", max: 134 });

  bloqueCondiciones(P, d); bloqueAhorro(P, d); pie(P, d, d.letra);
  return P.c;
}
// De qué suministros sale el ahorro, y la nota del gestor
function bloqueAhorro({ g, t, p, caja }, d) {
  const y = 1534, X = 632, an = d.nota ? 500 : DA - MA, max = d.nota ? 3 : 5, l = [...d.varios].sort((a, b) => b.anual - a.anual), r = l.slice(0, l.length > max + 1 ? max : max + 1).map(x => [x.sum, x.anual]), resto = l.slice(r.length);
  if (resto.length) r.push([`Otros ${resto.length}`, resto.reduce((s, x) => s + x.anual, 0)]);
  t("De dónde sale tu ahorro", MA, y, { z: 23, w: 700 }); g.save(); g.beginPath(); g.roundRect(MA, y + 15, an, 34, 8); g.clip(); let q = MA;
  r.forEach(([, v], i) => { const w = v / d.anual * an; g.fillStyle = TONOS[i]; g.fillRect(q, y + 15, w, 34); if (w > 58) t(`${ent(v / d.anual * 100)} %`, q + w / 2, y + 39, { z: 19, w: 700, a: "center" }); q += w; }); g.restore();
  const hueco = (an - 23 * r.length) / r.length; q = MA; r.forEach(([n], i) => { caja(q, y + 65, 15, 15, 4, TONOS[i]); q += 23 + Math.min(hueco, t(n, q + 23, y + 79, { z: d.nota ? 16 : 18, c: SUAVE, max: hueco - 14, min: 14 }) + 24); });
  if (d.nota) { t(`Nota de ${d.gestor || "YoSíAhorro"}`, X, y, { z: 23, w: 700, max: DA - X }); p(d.nota, X, y + 34, DA - X, { z: 22, lineas: 2, alto: 30 }); }
}
