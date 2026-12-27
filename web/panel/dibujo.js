// Dibuja el estudio: una página A4 para el PDF y una imagen vertical para el móvil. Las dos salen de los mismos datos.
const VIVO = "#1fe082", TINTA = "#052a1b", HONDO = "#06402a", SUAVE = "#4a6458", CLARO = "#e3fbee", RAYA = "#cfe0d7", SOL = "#ffe27a", CORAL = "#ff8f7d", TEXTO = "#087a45";
export const nf = (n, d = 2) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
export const eur = n => `${nf(n)}\u00a0€`;
export const ent = n => nf(Math.round(n), 0);
const G = "Gabarito,Figtree,sans-serif", F = "Figtree,sans-serif";

export function medios() { return Promise.all([document.fonts.load(`700 40px Gabarito`), ...[400, 500, 600, 700].map(w => document.fonts.load(`${w} 20px Figtree`))]); }
export function imagen(src) { return new Promise((si, no) => { const i = new Image(); i.onload = () => si(i); i.onerror = () => no(new Error("imagen")); i.src = src; }); }

function pincel(ancho, alto, escala) {
  const c = document.createElement("canvas"); c.width = ancho * escala; c.height = alto * escala;
  const g = c.getContext("2d"); g.scale(escala, escala);
  const letra = (z, w, f) => { g.font = `${w} ${z}px ${f}`; };
  // Escribe una línea. Si no cabe en max, reduce la letra; como último recurso, recorta.
  const t = (s, x, y, { z = 24, w = 500, f = F, c: col = TINTA, a = "left", max = Infinity, min = z * .45 } = {}) => {
    s = String(s); letra(z, w, f); while (g.measureText(s).width > max && z > min) letra(--z, w, f);
    if (g.measureText(s).width > max) { while (s && g.measureText(s + "…").width > max) s = s.slice(0, -1); s = s.trimEnd() + "…"; }
    g.fillStyle = col; g.textAlign = a; g.fillText(s, x, y); return g.measureText(s).width;
  };
  // Escribe un párrafo y devuelve la línea base siguiente
  const p = (s, x, y, max, { z = 24, w = 500, f = F, c: col = TINTA, alto: h = z * 1.4, lineas = 9 } = {}) => {
    letra(z, w, f); const ls = [""];
    for (const pal of String(s).split(/ +/)) { const n = ls.at(-1) ? `${ls.at(-1)} ${pal}` : pal; if (g.measureText(n).width <= max || !ls.at(-1)) ls[ls.length - 1] = n; else ls.push(pal); }
    const cabe = ls.slice(0, lineas); if (ls.length > lineas) cabe[lineas - 1] += "…";
    for (const l of cabe) { t(l, x, y, { z, w, f, c: col, max }); y += h; } return y;
  };
  // Cifra grande en euros, con el símbolo más cerca que un espacio normal
  const cifra = (n, x, y, z, max, col, a = "left") => {
    let e, w1, w2; do { letra(z, 700, G); e = z * .11; w1 = g.measureText(n).width; w2 = g.measureText("€").width; } while (w1 + e + w2 > max && (z -= 2) > 30);
    const x0 = a === "right" ? x - w1 - e - w2 : x; g.fillStyle = col; g.textAlign = "left"; g.fillText(n, x0, y); g.fillText("€", x0 + w1 + e, y);
  };
  const caja = (x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  // Un tique: recto por arriba, con el borde de sierra por abajo
  const tique = (x, y, w, h, col) => { const n = Math.round(w / 22), d = w / n; g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - 11); for (let i = n; i > 0; i--) { g.lineTo(x + (i - .5) * d, y + h); g.lineTo(x + (i - 1) * d, y + h - 11); } g.fill(); };
  const encaja = (im, x, y, w, h, izq) => { const k = Math.min(w / im.width, h / im.height), a = im.width * k, b = im.height * k; g.drawImage(im, izq ? x : x + (w - a) / 2, y + (h - b) / 2, a, b); };
  return { c, g, t, p, cifra, caja, tique, encaja };
}
// Ficha con el logotipo. Los logotipos blancos van sobre fondo oscuro.
function ficha(P, l, x, y, w, h, r) {
  P.caja(x, y, w, h, r, l.claro ? TINTA : "#fff"); P.encaja(l.im, x + w * .1, y + h * .17, w * .8, h * .66);
}
const condiciones = d => [["Permanencia", d.o.permanencia ? `${nf(d.o.permanencia, 0)} meses` : "Ninguna", d.o.permanencia ? "" : "Te vas cuando quieras"], ["Tipo de factura", d.o.factura, ""], ["Precio fijo", d.o.duracion ? `${nf(d.o.duracion, 0)} meses` : "No", d.o.duracion ? "Mismo precio de la energía" : "El precio puede variar"], ["Duración de la oferta", d.plazo.corto, `Hasta el ${d.plazo.fecha}`]];

// Piezas comunes de las hojas A4 (1240 × 1754, con márgenes de 76)
const MA = 76, DA = 1240 - MA;
function bloqueCondiciones({ g, t, caja }, d) {
  const yc = 1330, hc = 150, cols = [218, 258, 266], total = DA - MA; let x = MA;
  caja(MA, yc, total, hc, 20, HONDO);
  condiciones(d).forEach(([n, v, s], i) => {
    const w = cols[i] ?? DA - x, ult = i === 3, col = ult ? TINTA : "#fff";
    if (ult) caja(x, yc, w, hc, 20, SOL); else if (i) { g.fillStyle = "#2c6a4e"; g.fillRect(x, yc + 28, 2, hc - 56); }
    t(n, x + 26, yc + 45, { z: 21, w: 600, c: ult ? TINTA : "#b9dccb", max: w - 44 });
    t(v, x + 26, yc + 91, { z: ult ? 46 : 33, w: 700, f: G, c: col, max: w - 44 }); if (s) t(s, x + 26, yc + 123, { z: 19, w: 500, c: ult ? TINTA : "#b9dccb", max: w - 44 }); x += w;
  });
}
// Lo que hace suyo este estudio: cómo gasta y la nota del gestor
function bloqueUso({ g, t, p, caja }, d) {
  const y = 1534, total = DA - MA, X = 632;
  if (d.reparto) {
    t(d.negocio ? "Así usa la luz tu negocio" : "Así usas tú la luz", MA, y, { z: 23, w: 700 });
    const col = { Punta: CORAL, Llano: SOL, Valle: VIVO, P1: CORAL, P2: "#ffb98a", P3: SOL, P4: "#c9ee8f", P5: "#7fe9bd", P6: VIVO }, tot = d.reparto.reduce((s, r) => s + r.kwh, 0), an = d.nota ? 500 : total, corto = d.nota && d.reparto.length > 3; let q = MA;
    g.save(); g.beginPath(); g.roundRect(MA, y + 15, an, 34, 8); g.clip();
    d.reparto.forEach(r => { const w = r.kwh / tot * an; g.fillStyle = col[r.n]; g.fillRect(q, y + 15, w, 34); if (w > 58) t(`${ent(r.kwh / tot * 100)} %`, q + w / 2, y + 39, { z: 19, w: 700, a: "center" }); q += w; }); g.restore();
    q = MA; d.reparto.forEach(r => { caja(q, y + 65, 15, 15, 4, col[r.n]); q += 23 + t(`${r.n}, ${nf(r.kwh, r.kwh % 1 ? 1 : 0)}${corto ? "" : " kWh"}`, q + 23, y + 79, { z: corto ? 16 : 18, c: SUAVE }) + (corto ? 9 : 24); });
  }
  if (d.nota) { const xn = d.reparto ? X : MA, an = DA - xn; t(`Nota de ${d.gestor || "YoSíAhorro"}`, xn, y, { z: 23, w: 700, max: an }); p(d.nota, xn, y + 34, an, { z: 22, lineas: 2, alto: 30 }); }
}
function pie(P, d, letra) {
  const { g, t, p } = P;
  g.fillStyle = CLARO; g.fillRect(0, 1646, 1240, 108);
  P.encaja(d.cerdito, MA, 1669, 60, 60);
  t(d.gestor ? `Preparado por ${d.gestor}` : "Preparado por YoSíAhorro", MA + 78, 1694, { z: 24, w: 700, max: 400 }); t(d.telefono || "yosiahorro.com", MA + 78, 1724, { z: 23, w: 600, c: TEXTO });
  p(letra, 590, 1679, DA - 590, { z: 16.5, c: SUAVE, alto: 22, lineas: 3 });
}

export function pagina(d, escala = 2) {
  const W = 1240, H = 1754, M = 76, D = W - M, P = pincel(W, H, escala), { g, t, p, cifra, caja } = P;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = VIVO; g.fillRect(0, 0, W, 736);
  P.encaja(d.marca, M, 56, 330, 68, true);
  t("Estudio personalizado", D, 84, { z: 27, w: 700, a: "right" }); t(d.hoy, D, 117, { z: 23, a: "right" });
  t("Hecho a medida para", M, 214, { z: 32, w: 600 });
  t(d.nombre, M - 3, 298, { z: 90, w: 700, f: G, max: D - M });
  t(d.base, M, 352, { z: 26, max: D - M });

  // El ahorro
  t(`Tu ahorro al año${d.iva}`, M, 446, { z: 32, w: 700 });
  cifra(ent(d.anual), M - 10, 672, 276, 690, TINTA);
  caja(796, 412, D - 796, 264, 22, TINTA);
  t("Cada mes", 834, 468, { z: 32, w: 700, c: "#fff" });
  cifra(ent(d.mensual), 828, 592, 140, D - 862, VIVO);
  t("menos en tu factura", 834, 640, { z: 25, w: 600, c: "#fff" });

  // Dos tiques: su largo es lo que cuesta cada factura
  const x1 = M, wT = 226, x2 = M + wT + 26, y0 = 838, hT = 420, k = d.nuevo.tot / d.total, h2 = Math.max(112, hT * k);
  t(`Esta misma factura${d.iva}`, M, 802, { z: 32, w: 700, f: G });
  P.tique(x1, y0, wT, hT, CORAL); P.tique(x2, y0, wT, h2, VIVO);
  t("Hoy pagas", x1 + 22, y0 + 42, { z: 23, w: 600 }); t(eur(d.total), x1 + 22, y0 + 88, { z: 42, w: 700, f: G, max: wT - 40 });
  t("Pagarías", x2 + 22, y0 + 42, { z: 23, w: 600 }); t(eur(d.nuevo.tot), x2 + 22, y0 + 88, { z: 42, w: 700, f: G, max: wT - 40 });
  const hueco = hT - h2;
  if (hueco > 26) {
    g.strokeStyle = TEXTO; g.lineWidth = 2.5; g.setLineDash([9, 8]); g.beginPath(); g.moveTo(x2 + 2, y0 + h2 + 4); g.lineTo(x2 + 2, y0 + hT - 2); g.lineTo(x2 + wT - 2, y0 + hT - 2); g.lineTo(x2 + wT - 2, y0 + h2 + 4); g.stroke(); g.setLineDash([]);
    if (hueco > 62) { const m = y0 + h2 + hueco / 2; t(`−${eur(d.total - d.nuevo.tot)}`, x2 + wT / 2, m + (hueco > 96 ? 3 : 12), { z: 36, w: 700, f: G, c: TEXTO, a: "center", max: wT - 30 }); if (hueco > 96) t("en esta factura", x2 + wT / 2, m + 32, { z: 21, w: 600, c: TEXTO, a: "center" }); }
  }

  // La compañía y la cuenta
  const X = 632, A = D - X;
  const xt = d.logo ? X + 276 : X, at = D - xt;
  if (d.logo) { g.strokeStyle = RAYA; g.lineWidth = 2; g.beginPath(); g.roundRect(X, 774, 250, 122, 16); g.stroke(); ficha(P, d.logo, X + 1, 775, 248, 120, 15); }
  t("Tu nueva tarifa", xt, 808, { z: 23, c: SUAVE }); t(d.o.compania, xt, d.logo ? 847 : 852, { z: d.logo ? 33 : 46, w: 700, f: G, max: at }); t(d.o.tarifa, xt, d.logo ? 881 : 888, { z: 24, w: 600, max: at });
  const antes = d.antes, cA = D - 142, L = d.lineas, hf = Math.min(62, 296 / L.length);
  let y = 946;
  t("Así sale la cuenta", X, y, { z: 23, w: 700 }); if (antes) t("Hoy", cA, y, { z: 23, w: 700, a: "right" }); t("Nueva", D, y, { z: 23, w: 700, a: "right" });
  y += 14;
  for (const l of L) {
    g.fillStyle = RAYA; g.fillRect(X, y, A, 1.5);
    const b = y + (l.sub ? (hf < 48 ? 18 : hf * .44) : hf * .62);
    t(l.n, X, b, { z: 23, w: 600, max: antes ? A - 262 : A - 150 }); if (l.sub) t(l.sub, X, b + (hf < 48 ? 18 : 23), { z: hf < 48 ? 16 : 18, c: SUAVE, max: antes ? A - 262 : A - 150 });
    if (antes) t(l.antes, cA, b, { z: 23, c: SUAVE, a: "right" }); t(l.v, D, b, { z: 23, w: 600, a: "right" }); y += hf;
  }
  g.fillStyle = TINTA; g.fillRect(X, y, A, 3);
  // No puede pisar el recuadro de condiciones (empieza en 1330)
  t(d.iva ? "Total sin IVA" : "Total con impuestos", X, y + 38, { z: 25, w: 700 }); if (antes) t(eur(d.total), cA, y + 38, { z: 24, w: 600, c: SUAVE, a: "right" }); t(eur(d.nuevo.tot), D, y + 38, { z: 30, w: 700, f: G, c: TEXTO, a: "right" });

  bloqueCondiciones(P, d); bloqueUso(P, d); pie(P, d, d.letra);
  return P.c;
}

// ---------- Precios y cálculos a la vista ----------
const precio = (v, n) => `${nf(v, n)} €`;
function barras({ t, caja }, m, x, y, w) {
  const k = Math.max(m.hoy, m.nueva), b = w - 128;
  t(m.n, x, y, { z: 25, w: 700, max: w }); t(m.u, x, y + 28, { z: 19, c: SUAVE, max: w });
  [[m.hoy, CORAL, "hoy"], [m.nueva, VIVO, "nueva"]].forEach(([v, c, n], i) => { const yy = y + 46 + i * 50; caja(x, yy, Math.max(6, b * v / k), 42, [0, 8, 8, 0], c); if (b * v / k > 90) t(n === "hoy" ? "Hoy" : "Nueva", x + 14, yy + 28, { z: 20, w: 600 }); t(precio(v, m.dec), x + w, yy + 30, { z: 25, w: 700, f: G, a: "right", max: 124 }); });
}
// Segunda hoja: de dónde sale cada importe y qué cambia con cada precio
export function hojaCuentas(d, escala = 2) {
  const W = 1240, H = 1754, M = MA, D = DA, P = pincel(W, H, escala), { g, t, caja } = P, c = d.cuentas;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = VIVO; g.fillRect(0, 0, W, 316);
  P.encaja(d.marca, M, 50, 290, 60, true); t(d.nombre, D, 78, { z: 25, w: 700, a: "right", max: 620 }); t(d.hoy, D, 108, { z: 21, a: "right" });
  t("Las cuentas, a la vista", M - 2, 216, { z: 78, w: 700, f: G }); t(`Con ${d.o.compania} ${d.o.tarifa}, esta factura baja de ${eur(d.total)} a ${eur(d.nuevo.tot)}${d.iva}.`, M, 268, { z: 26, max: D - M });

  t("Lo que pagas hoy y lo que pagarías", M, 378, { z: 32, w: 700, f: G });
  const wm = (D - M - 72) / 3; c.media.forEach((m, i) => barras(P, m, M + i * (wm + 36), 424, wm));
  if (c.media.length === 1) P.p(c.explica, M + wm + 72, 462, D - M - wm - 72, { z: 25, alto: 36, lineas: 4 });

  t("Tu factura nueva, línea a línea", M, 636, { z: 32, w: 700, f: G });
  const L = [...c.uso, ...c.resto], y0 = 688, h = Math.min(64, 676 / (L.length + 1)), xq = 640, xp = 900, z = h < 40 ? 21 : 23;
  t("Tu consumo", xq, y0 - 12, { z: 20, w: 600, c: SUAVE, a: "right" }); t("Precio", xp, y0 - 12, { z: 20, w: 600, c: SUAVE, a: "right" }); t("Importe", D, y0 - 12, { z: 20, w: 600, c: SUAVE, a: "right" });
  L.forEach((l, i) => { const y = y0 + i * h, b = y + h * .5 + z * .35; g.fillStyle = i === c.uso.length ? "#789186" : RAYA; g.fillRect(M, y, D - M, 1.5); t(l.n, M, b, { z, w: 600, max: 330 }); if (l.p) { t(l.q, xq, b, { z, a: "right", max: 230 }); t(l.p, xp, b, { z, a: "right", max: 240 }); } else if (l.q) t(l.q, xp, b, { z, c: SUAVE, a: "right", max: 470 }); t(l.v, D, b, { z, w: 600, a: "right" }); });
  const yt = y0 + L.length * h; g.fillStyle = TINTA; g.fillRect(M, yt, D - M, 3); t("Total con impuestos", M, yt + 38, { z: 27, w: 700 }); t(eur(d.nuevo.tot), D, yt + 39, { z: 34, w: 700, f: G, c: TEXTO, a: "right" });

  t("Qué mueve tu factura", M, 1466, { z: 32, w: 700, f: G });
  const ws = (D - M - 40) / 3; [...c.centimo.map(x => [x.t, `${ent(x.v)} €`, "menos al año", HONDO]), [c.peso.t, c.peso.v, c.peso.s, SOL]].forEach(([a, b, s, col], i) => { const x = M + i * (ws + 20), os = col === HONDO; caja(x, 1490, ws, 134, 18, col); t(a, x + 22, 1525, { z: 20, w: 600, c: os ? "#b9dccb" : TINTA, max: ws - 40 }); t(b, x + 22, 1575, { z: 44, w: 700, f: G, c: os ? VIVO : TINTA, max: ws - 40 }); t(s, x + 22, 1605, { z: 19, c: os ? "#fff" : TINTA, max: ws - 40 }); });
  pie(P, d, c.letra);
  return P.c;
}
// Todo en una hoja: la portada más pequeña y la cuenta completa en dos columnas
export function hojaUnica(d, escala = 2) {
  const W = 1240, H = 1754, M = MA, D = DA, P = pincel(W, H, escala), { g, t, cifra, caja } = P, c = d.cuentas;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = VIVO; g.fillRect(0, 0, W, 556);
  P.encaja(d.marca, M, 44, 290, 60, true); t("Estudio personalizado", D, 70, { z: 25, w: 700, a: "right" }); t(d.hoy, D, 100, { z: 21, a: "right" });
  t("Hecho a medida para", M, 172, { z: 26, w: 600 }); t(d.nombre, M - 2, 236, { z: 70, w: 700, f: G, max: D - M }); t(d.base, M, 278, { z: 23, max: D - M });
  t(`Tu ahorro al año${d.iva}`, M, 350, { z: 27, w: 700 }); cifra(ent(d.anual), M - 7, 510, 196, 640, TINTA);
  caja(796, 318, D - 796, 200, 20, TINTA); t("Cada mes", 828, 362, { z: 27, w: 700, c: "#fff" }); cifra(ent(d.mensual), 824, 458, 104, D - 852, VIVO); t("menos en tu factura", 828, 496, { z: 22, w: 600, c: "#fff" });

  const xt = d.logo ? M + 236 : M; if (d.logo) { g.strokeStyle = RAYA; g.lineWidth = 2; g.beginPath(); g.roundRect(M, 592, 212, 104, 14); g.stroke(); ficha(P, d.logo, M + 1, 593, 210, 102, 13); }
  t("Tu nueva tarifa", xt, 620, { z: 21, c: SUAVE }); t(d.o.compania, xt, 658, { z: 36, w: 700, f: G, max: 592 - xt }); t(d.o.tarifa, xt, 689, { z: 22, w: 600, max: 592 - xt });
  [["Hoy", d.total, CORAL], ["Nueva", d.nuevo.tot, VIVO]].forEach(([n, v, col], i) => { const y = 594 + i * 54, b = 296; t(n, 632, y + 31, { z: 22, w: 600 }); caja(712, y, b * v / d.total, 46, [0, 8, 8, 0], col); t(eur(v), D, y + 33, { z: 28, w: 700, f: G, a: "right", max: 150 }); });

  t("Así sale la cuenta", M, 762, { z: 29, w: 700, f: G });
  const col = (L, x, w, h, y0) => L.forEach((l, i) => { const y = y0 + i * h, b = y + h * .5 + 7; g.fillStyle = RAYA; g.fillRect(x, y, w, 1.5); const wn = t(l.n, x, b, { z: 20, w: 600, max: w * .5 }); if (l.q) t(l.p ? `${l.q} × ${l.p}` : l.q, x + w - 104, b, { z: 18, c: SUAVE, a: "right", max: w - 122 - wn }); t(l.v, x + w, b, { z: 20, w: 600, a: "right" }); });
  const wc = 516, xr = D - wc, y0 = 784, h = Math.min(50, 510 / Math.max(c.uso.length, c.resto.length + 5));
  col(c.uso, M, wc, h, y0); col(c.resto, xr, wc, h, y0);
  let y = y0 + c.resto.length * h; g.fillStyle = TINTA; g.fillRect(xr, y, wc, 3); t("Total con impuestos", xr, y + 34, { z: 23, w: 700 }); t(eur(d.nuevo.tot), D, y + 35, { z: 28, w: 700, f: G, c: TEXTO, a: "right" });
  // Los precios, debajo de la columna que tenga más sitio
  const izq = c.uso.length < c.resto.length + 1, xx = izq ? M : xr; y = izq ? y0 + c.uso.length * h + 18 : y + 56; const N = [...c.media.map(m => [`${m.n}, ${m.u}`, `${precio(m.hoy, m.dec)} → ${precio(m.nueva, m.dec)}`]), ...c.centimo.map(x => [x.t, `−${ent(x.v)} € al año`])], hn = Math.min(34, (1300 - y) / N.length);
  caja(xx, y, wc, N.length * hn + 16, 12, CLARO); N.forEach(([a, b], i) => { const yy = y + 8 + i * hn + hn * .5 + 6; const w2 = t(b, xx + wc - 16, yy, { z: 18, w: 700, c: TEXTO, a: "right" }); t(a, xx + 16, yy, { z: 17, w: 600, max: wc - 48 - w2 }); });
  bloqueCondiciones(P, d); bloqueUso(P, d); pie(P, d, d.letra);
  return P.c;
}

export function movil(d, escala = 1) {
  const W = 1080, H = 1920, M = 64, D = W - M, A = D - M, P = pincel(W, H, escala), { g, t, p, cifra, caja } = P;
  g.fillStyle = VIVO; g.fillRect(0, 0, W, H);
  P.encaja(d.marca, M, 64, 380, 78, true); t("Estudio personalizado", D, 114, { z: 34, w: 700, a: "right", max: 420 });
  t("Hecho a medida para", M, 246, { z: 40, w: 600 }); t(d.nombre, M - 3, 342, { z: 100, w: 700, f: G, max: A });
  t(`Tu ahorro al año${d.iva}`, M, 462, { z: 42, w: 700 }); cifra(ent(d.anual), M - 14, 756, 380, A + 14, TINTA);
  caja(M, 812, A, 186, 28, TINTA); t("Cada mes", M + 40, 892, { z: 40, w: 700, c: "#fff" }); t("menos en tu factura", M + 40, 944, { z: 35, w: 500, c: "#b9dccb" }); cifra(ent(d.mensual), D - 40, 954, 146, 470, VIVO, "right");

  // Compañía, hoy y nueva
  caja(M, 1026, A, 386, 28, "#fff"); const xt = d.logo ? M + 400 : M + 34, at = D - 34 - xt;
  if (d.logo) { g.strokeStyle = RAYA; g.lineWidth = 2; g.beginPath(); g.roundRect(M + 34, 1060, 330, 150, 18); g.stroke(); ficha(P, d.logo, M + 35, 1061, 328, 148, 17); }
  t("Tu nueva tarifa", xt, 1096, { z: 32, c: SUAVE }); t(d.o.compania, xt, d.logo ? 1148 : 1154, { z: d.logo ? 48 : 60, w: 700, f: G, max: at }); t(d.o.tarifa, xt, d.logo ? 1194 : 1202, { z: 34, w: 600, max: at });
  const an = 550, b = (y, n, v, w, col) => { t(n, M + 34, y + 42, { z: 32, w: 600 }); caja(M + 206, y, an * w, 62, [0, 10, 10, 0], col); t(eur(v), D - 34, y + 44, { z: 36, w: 700, f: G, a: "right", max: 160 }); };
  b(1244, "Hoy", d.total, 1, CORAL); b(1322, "Nueva", d.nuevo.tot, d.nuevo.tot / d.total, VIVO);

  // Condiciones, de dos en dos
  const hc = 164, wc = (A - 20) / 2;
  condiciones(d).forEach(([n, v, s], i) => { const x = M + i % 2 * (wc + 20), y = 1440 + (i >> 1) * (hc + 20), u = i === 3; caja(x, y, wc, hc, 22, u ? SOL : HONDO); t(n, x + 28, y + 48, { z: 29, w: 600, c: u ? TINTA : "#b9dccb", max: wc - 56 }); t(v, x + 28, y + 103, { z: u ? 56 : 44, w: 700, f: G, c: u ? TINTA : "#fff", max: wc - 56 }); if (s) t(s, x + 28, y + 143, { z: 27, c: u ? TINTA : "#b9dccb", max: wc - 56 }); });
  t([d.gestor, d.telefono || "yosiahorro.com"].filter(Boolean).join(", "), M, 1848, { z: 33, w: 700, max: A });
  t(d.letraCorta, M, 1888, { z: 25, w: 500, max: A });
  return P.c;
}

// toBlob puede tardar varios segundos en Chrome si la página está ocupada; toDataURL es inmediato
export const bytes = (lienzo, tipo, calidad) => Uint8Array.from(atob(lienzo.toDataURL(tipo, calidad).split(",")[1]), c => c.charCodeAt(0));

// PDF con una hoja por dibujo y, si hay teléfono, un enlace para llamar en el pie de cada una
export function pdf(lienzos, titulo, telefono) {
  const e = new TextEncoder(), W = 595.28, H = 841.89, N = lienzos.length, tel = (telefono || "").replace(/[^\d+]/g, ""), uri = tel.length >= 9 ? `tel:${tel}` : "https://yosiahorro.com/", cont = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
  const hex = "FEFF" + titulo.split("").map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("");
  // 1 catálogo, 2 hojas, 3 título, 4 enlace, 5 dibujar; después, una hoja y su imagen por cada dibujo
  const obj = [["<</Type/Catalog/Pages 2 0 R/Lang(es-ES)/ViewerPreferences<</DisplayDocTitle true>>>>"], [`<</Type/Pages/Kids[${lienzos.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}]/Count ${N}>>`], [`<</Title<${hex}>>>`], [`<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[36 8 270 46]/A<</S/URI/URI(${uri})>>>>`], [`<</Length ${cont.length}>>stream\n${cont}\nendstream`],
    ...lienzos.flatMap((l, i) => { const jpg = bytes(l, "image/jpeg", .92); return [[`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${7 + i * 2} 0 R>>>>/Contents 5 0 R/Annots[4 0 R]>>`], [`<</Type/XObject/Subtype/Image/Width ${l.width}/Height ${l.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`, jpg, "\nendstream"]]; })];
  const ps = [], pos = []; let n = 0; const pon = x => { const b = typeof x === "string" ? e.encode(x) : x; ps.push(b); n += b.length; };
  pon("%PDF-1.4\n"); obj.forEach((o, i) => { pos.push(n); pon(`${i + 1} 0 obj\n`); o.forEach(pon); pon("\nendobj\n"); });
  const x = n; pon(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map(v => `${String(v).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${obj.length + 1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(ps, { type: "application/pdf" });
}
