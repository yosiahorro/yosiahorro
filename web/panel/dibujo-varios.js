// El estudio de un cliente con varios suministros: primera hoja con el ahorro total y, después, una fila por suministro.
// Mismo estilo y mismas piezas que el de uno solo, que sigue en dibujo.js.
import { bloqueCondiciones, CORAL, DA, ent, eur, ficha, G, hojaCuentas, MA, pagina, pie, pincel, RAYA, SOL, SUAVE, TEXTO, TINTA, titular, cadaMes, VIVO } from "./dibujo.js";

const euros = n => `${ent(n)}\u00a0€`, TONOS = [VIVO, SOL, CORAL, "#c9ee8f", "#7fe9bd", RAYA];
const POR_HOJA = 17, ARRIBA = 432, ABAJO = 1572;
// Las hojas del PDF y de «Enseñar al cliente», sea un suministro o varios
export const hojas = d => {
  if (!d.varios) return [pagina(d), hojaCuentas(d)];
  const l = []; for (let i = 0; i < d.varios.length; i += POR_HOJA) l.push(d.varios.slice(i, i + POR_HOJA));
  // Una hoja final con una sola fila queda pobre: se reparten las dos últimas
  if (l.length > 1 && l.at(-1).length < 5) { const j = [...l.at(-2), ...l.at(-1)], m = Math.ceil(j.length / 2); l.splice(-2, 2, j.slice(0, m), j.slice(m)); }
  let n = 0; return [portada(d), ...l.map((filas, i) => { const h = hojaSuministros(d, filas, n, i + 1, l.length); n += filas.length; return h; })];
};

function portada(d, escala = 2) {
  const W = 1240, H = 1754, M = MA, D = DA, P = pincel(W, H, escala), { g, t, cifra, caja } = P;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = VIVO; g.fillRect(0, 0, W, 736);
  P.encaja(d.marca, M, 56, 330, 68, true);
  t("Estudio personalizado", D, 84, { z: 27, w: 700, a: "right" }); t(d.hoy, D, 117, { z: 23, a: "right" });
  t("Hecho a medida para", M, 214, { z: 32, w: 600 }); t(d.nombre, M - 3, 298, { z: 90, w: 700, f: G, max: D - M }); t(d.base, M, 352, { z: 26, max: D - M });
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

  // La compañía y la cuenta por tipo de suministro
  const X = 632, A = D - X, xt = d.logo ? X + 276 : X, at = D - xt, cA = D - 142, L = d.tipos, hf = Math.min(62, 296 / L.length);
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

// Una fila por suministro: la factura de hoy, la nueva y lo que ahorra
function hojaSuministros(d, filas, antes, hoja, de, escala = 2) {
  const W = 1240, H = 1754, M = MA, D = DA, P = pincel(W, H, escala), { g, t, caja } = P, ult = hoja === de, n = d.varios.length;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = VIVO; g.fillRect(0, 0, W, 316);
  P.encaja(d.marca, M, 50, 290, 60, true); t(d.nombre, D, 78, { z: 25, w: 700, a: "right", max: 620 }); t(de > 1 ? `${d.hoy}. Hoja ${hoja} de ${de}` : d.hoy, D, 108, { z: 21, a: "right" });
  t("Suministro a suministro", M - 2, 216, { z: 78, w: 700, f: G }); t(`Con ${d.companias.length > 1 ? d.o.compania : [d.o.compania, d.unaTarifa].filter(Boolean).join(" ")}, ${n === 1 ? "tu suministro ahorra" : `tus ${n} suministros ahorran`} ${euros(d.anual)} al año${d.iva}.`, M, 268, { z: 26, max: D - M });
  const cH = 780, cN = 960, h = Math.min(204, (ABAJO - ARRIBA - (ult ? 62 + d.notas.length * 27 : 0)) / filas.length), alto = h >= 118, cuenta = h >= 172, z = h < 62 ? 21 : 24;
  t("Suministro", M, ARRIBA - 18, { z: 20, w: 600, c: SUAVE }); t("Factura de hoy", cH, ARRIBA - 18, { z: 20, w: 600, c: SUAVE, a: "right" }); t("Factura nueva", cN, ARRIBA - 18, { z: 20, w: 600, c: SUAVE, a: "right" }); t("Ahorras al año", D, ARRIBA - 18, { z: 20, w: 600, c: SUAVE, a: "right" });
  t("Lo que paga hoy y lo que pagaría cada uno", M, 372, { z: 32, w: 700, f: G }); if (cuenta) t("Debajo, los conceptos de la factura nueva", D, 371, { z: 18, c: SUAVE, a: "right" }); const mayor = Math.max(...d.varios.map(x => x.total));
  filas.forEach((x, i) => {
    const y = ARRIBA + i * h, b = y + (alto ? 38 : h * .44); g.fillStyle = i ? RAYA : "#789186"; g.fillRect(M, y, D - M, 1.5);
    t(x.sum, M, b, { z, w: 700, max: 540 }); t(x.detalle, M, b + (alto ? 27 : Math.min(25, h * .38)), { z: h < 62 ? 16 : 18, c: SUAVE, max: 545 });
    const c = alto ? b + 8 : y + h * .5 + z * .35; t(eur(x.total), cH, c, { z, a: "right" }); t(eur(x.nuevo.tot), cN, c, { z, w: 600, a: "right" }); t(euros(x.anual), D, c, { z: z + 7, w: 700, f: G, c: TEXTO, a: "right" });
    // Con pocas filas hay sitio para verlo: hoy arriba y la nueva debajo, a escala entre suministros
    if (alto) { const w = 884 / mayor; caja(M, y + 82, Math.max(6, x.total * w), 14, [0, 5, 5, 0], CORAL); caja(M, y + 99, Math.max(6, x.nuevo.tot * w), 14, [0, 5, 5, 0], VIVO); }
    // Y con menos todavía, de qué se compone la factura nueva
    if (cuenta) { const w = (D - M) / x.lineas.length; x.lineas.forEach((l, j) => { t(l.n, M + j * w, y + 139, { z: 17, c: SUAVE, max: w - 14 }); t(l.v, M + j * w, y + 161, { z: 19, w: 600, max: w - 14 }); }); }
  });
  const yt = ARRIBA + filas.length * h; g.fillStyle = TINTA; g.fillRect(M, yt, D - M, 3);
  if (ult) {
    t(n === 1 ? "Total con impuestos" : `Total de los ${n}, con impuestos`, M, yt + 40, { z: 26, w: 700, max: 420 }); t(eur(d.facturas.hoy), cH, yt + 40, { z: 24, w: 600, a: "right" }); t(eur(d.facturas.nueva), cN, yt + 40, { z: 24, w: 600, a: "right" }); t(euros(d.anual), D, yt + 42, { z: 36, w: 700, f: G, c: TEXTO, a: "right" });
    d.notas.forEach((s, i) => t(s, M, yt + 78 + i * 27, { z: 20, c: SUAVE, max: D - M, min: 15 }));
  } else t(`Sigue en la hoja siguiente: ${antes + filas.length} de ${n} suministros.`, M, yt + 38, { z: 20, c: SUAVE });
  pie(P, d, d.letraFilas);
  return P.c;
}
