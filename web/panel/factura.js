// Cuentas y dibujo de una factura. Lo usan la página del panel (vista previa) y el servidor (el PDF que se guarda).
// Los importes van en céntimos, para que las sumas salgan exactas.
import { ANCHOS, LOGO } from "./factura-piezas.js";

export const IVA = 21, IRPF = [15, 7, 0];
const VIVO = "#1fe082", HONDO = "#06402a", TINTA = "#052a1b", SUAVE = "#4a6458", RAYA = "#cfe0d7", CLARO = "#e3fbee", TEXTO = "#087a45";

// "1.261,60", "-234,33 €", "64" o "64.5" en céntimos. null si no es un importe
export function centimos(v) {
  let s = String(v ?? "").replace(/[\s€]/g, "").replace(/[−–]/g, "-");
  if (s.includes(",")) { if (!/^-?(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})$/.test(s)) return null; s = s.replace(/\./g, "").replace(",", "."); }
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  else if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100) || 0;
  return Math.abs(n) <= 1e9 ? n : null;
}
export const importe = c => `${c < 0 ? "-" : ""}${String(Math.floor(Math.abs(c) / 100)).replace(/\B(?=(\d{3})+$)/g, ".")},${String(Math.abs(c) % 100).padStart(2, "0")}`;
export const euros = c => `${importe(c)} €`;
const parte = (c, por) => Math.sign(c) * Math.round(Math.abs(c) * por / 100) || 0;
export function cuentas(lineas, irpf) {
  const base = lineas.reduce((t, l) => t + l.importe, 0), cuotaIva = parte(base, IVA), cuotaIrpf = parte(base, irpf);
  return { base, cuotaIva, cuotaIrpf, total: base + cuotaIva - cuotaIrpf };
}
export const numeroDe = (serie, n) => `${serie ? `${serie}-` : ""}${String(n).padStart(3, "0")}`;
// Cada año empieza en el 1, y el año va en el número. Las de 2026 siguen la cuenta que llevaba el titular, sin año
export const serieDe = (fecha, rectifica) => `${rectifica ? "R" : ""}${fecha < "2027" ? "" : fecha.slice(0, 4)}`;
export const fechaLarga = f => { const [a, m, d] = f.split("-").map(Number); return `${d} de ${["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][m - 1]} de ${a}`; };
export const ibanClaro = v => v.replace(/(.{4})(?=.)/g, "$1 ");

// La misma comprobación que servidor/crm.js, para avisar al escribir
export function cupsBien(v) {
  const m = /^ES(\d{16})([A-Z]{2})(\d[FPRCXYZ])?$/.exec(v), L = "TRWAGMYFPDXBNJZSQVHLCKE"; if (!m) return false;
  const n = Number(BigInt(m[1]) % 529n); return m[2] === L[Math.floor(n / 23)] + L[n % 23];
}

// ---------- Texto ----------
const CP = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
const byte = c => { const n = c.codePointAt(0); if ((n >= 32 && n < 127) || (n >= 160 && n < 256)) return n; const i = CP.indexOf(c); return i >= 0 ? 128 + i : 0; };
// Las letras que no existen en la letra del PDF se escriben sin su acento
const limpio = s => [...String(s ?? "").normalize("NFC")].map(c => byte(c) ? c : [...c.normalize("NFD")].filter(byte).join("") || "?").join("");
const ancho = (s, z, w) => [...limpio(s)].reduce((t, c) => t + ANCHOS[w][byte(c) - 32], 0) * z / 1000;
function parrafo(s, z, w, max) {
  const ls = [""];
  for (let pal of limpio(s).split(/\s+/)) {
    if (ls.at(-1) && ancho(`${ls.at(-1)} ${pal}`, z, w) <= max) { ls[ls.length - 1] += ` ${pal}`; continue; }
    if (ls.at(-1)) ls.push("");
    while (ancho(pal, z, w) > max) { let n = pal.length; while (ancho(pal.slice(0, n), z, w) > max) n--; ls[ls.length - 1] = pal.slice(0, n); ls.push(""); pal = pal.slice(n); }
    ls[ls.length - 1] = pal;
  }
  return ls;
}

// ---------- Dibujo: una lista de piezas por hoja, en puntos y con el origen arriba ----------
const W = 595.28, H = 841.89, IZQ = 48, DER = W - 48;
export function dibuja(f) {
  const hojas = []; let h, y;
  const t = (s, x, yy, { z = 9.5, w = "normal", c = TINTA, a = "izq" } = {}) => { s = limpio(s); h.push({ s, x: a === "der" ? x - ancho(s, z, w) : x, y: yy, z, w, c }); };
  const caja = (x, yy, an, al, c) => h.push({ caja: [x, yy, an, al], c }), raya = (x1, x2, yy, c = RAYA) => caja(x1, yy, x2 - x1, .8, c);
  const textos = (s, x, yy, max, o = {}) => { const { z = 9.5, w = "normal" } = o; for (const l of parrafo(s, z, w, max)) { t(l, x, yy, o); yy += z * 1.42; } return yy; };
  const hoja = () => { h = []; hojas.push(h); };
  const cabeza = () => { caja(IZQ, y, DER - IZQ, 26, HONDO); const o = { z: 9, w: "negrita", c: "#ffffff" }; t("Descripción", IZQ + 10, y + 17, o); t("CUPS", 340, y + 17, o); t("Importe", DER - 10, y + 17, { ...o, a: "der" }); y += 26; };

  hoja();
  caja(0, 0, W, 118, CLARO); caja(0, 0, W, 8, VIVO);
  h.push({ logo: [IZQ, 45, 190] });
  t(f.muestra ? "Muestra de factura" : f.rectifica ? "Factura rectificativa" : "Factura", DER, 58, { z: f.muestra || f.rectifica ? 20 : 30, w: "negrita", a: "der" });
  t(f.muestra ? "Sin número" : `N.º ${f.numero}`, DER, 79, { z: 13, w: "negrita", c: TEXTO, a: "der" }); t(fechaLarga(f.fecha), DER, 96, { a: "der", c: SUAVE });

  const datos = (titulo, p, x, max) => { t(titulo, x, 152, { z: 9, w: "negrita", c: TEXTO }); let v = textos(p.nombre, x, 169, max, { z: 12, w: "negrita" }) + 1; v = textos(`NIF ${p.nif}`, x, v, max); for (const l of p.direccion.split("\n")) v = textos(l, x, v, max); return p.correo ? textos(p.correo, x, v, max) : v; };
  let yo = datos("De", f.emisor, IZQ, 250); const para = datos("Para", f.cliente, 330, DER - 330);
  // La cuenta, junto a los datos de quien cobra
  yo += 2; caja(IZQ, yo, 250, 42, CLARO); t("Pago por transferencia a esta cuenta", IZQ + 12, yo + 16, { z: 8.5, c: SUAVE }); t(ibanClaro(f.emisor.iban), IZQ + 12, yo + 32, { z: 11.5, w: "negrita" });
  y = Math.max(yo + 42, para) + 20;

  if (f.rectifica) {
    const r = f.rectifica, ls = parrafo(`Rectifica y sustituye a la factura N.º ${r.numero}, del ${fechaLarga(r.fecha)}. Motivo: ${r.motivo}`, 9.5, "normal", DER - IZQ - 28);
    caja(IZQ, y, DER - IZQ, ls.length * 13.5 + 16, CLARO); ls.forEach((l, i) => t(l, IZQ + 14, y + 18 + i * 13.5)); y += ls.length * 13.5 + 34;
  }
  if (f.concepto) y = textos(f.concepto, IZQ, y + 8, DER - IZQ, { z: 11, w: "negrita" }) + 4;

  cabeza();
  for (const l of f.lineas) {
    const ls = parrafo(l.texto, 9.5, "normal", l.cups ? 272 : 390), alto = ls.length * 13 + 15;
    if (y + alto > H - 70) { hoja(); y = 48; cabeza(); }
    ls.forEach((s, i) => t(s, IZQ + 10, y + 17 + i * 13)); if (l.cups) t(l.cups, 340, y + 17, { z: 9 });
    t(euros(l.importe), DER - 10, y + 17, { a: "der" }); y += alto; raya(IZQ, DER, y - .8);
  }

  const c = { base: f.base, cuotaIva: f.cuotaIva, cuotaIrpf: f.cuotaIrpf, total: f.total };
  if (y + (f.rectifica ? 250 : 130) > H - 60) { hoja(); y = 48; }
  y += 24; const arriba = y, X = 340;
  const fila = (a, b) => { t(a, X, y, { c: SUAVE }); t(b, DER - 10, y, { a: "der" }); y += 17; };
  fila("Base imponible", euros(c.base)); fila(`IVA ${IVA} %`, euros(c.cuotaIva)); if (f.irpf) fila(`Retención IRPF ${f.irpf} %`, euros(-c.cuotaIrpf));
  caja(X - 12, y - 4, DER - X + 12, 42, HONDO); t("Total", X, y + 22, { z: 13, w: "negrita", c: "#ffffff" }); t(euros(c.total), DER - 10, y + 23.5, { z: 19, w: "negrita", c: VIVO, a: "der" }); y += 38;
  t("Gracias por su confianza.", IZQ, arriba, { z: 11, w: "negrita", c: TEXTO });

  // El reglamento obliga a decir cuánto cambia cuando la rectificativa enseña los importes ya corregidos
  if (f.rectifica) {
    const r = f.rectifica, cols = [330, 440, DER - 10]; y += 34;
    t("Importe de la rectificación", IZQ, y, { z: 11, w: "negrita" }); y += 18;
    ["Factura anterior", "Factura corregida", "Diferencia"].forEach((s, i) => t(s, cols[i], y, { z: 8.5, w: "negrita", c: TEXTO, a: "der" })); y += 7; raya(IZQ, DER, y); y += 14;
    for (const [n, k, s] of [["Base imponible", "base", 1], ["IVA", "cuotaIva", 1], ["Retención IRPF", "cuotaIrpf", -1], ["Total", "total", 1]]) { const w = k === "total" ? "negrita" : "normal"; t(n, IZQ, y, { w }); [r[k], c[k], c[k] - r[k]].forEach((v, i) => t(euros(s * v || 0), cols[i], y, { a: "der", w })); y += 16; }
  }
  hojas.forEach((x, i) => { h = x; if (f.muestra) { caja(0, 0, W, 24, "#ffe27a"); t("MUESTRA SIN VALIDEZ. NO ES UNA FACTURA.", IZQ, 16, { z: 10, w: "negrita" }); } raya(IZQ, DER, H - 44); t(f.muestra ? "Muestra sin validez" : `Factura ${f.numero}`, IZQ, H - 29, { z: 8, c: SUAVE }); t(`Página ${i + 1} de ${hojas.length}`, DER, H - 29, { z: 8, c: SUAVE, a: "der" }); });
  return hojas;
}

// ---------- Vista previa ----------
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`), n2 = n => +n.toFixed(2);
const pieza = o => o.logo ? `<g transform="translate(${o.logo[0]} ${o.logo[1]}) scale(${o.logo[2] / 978})">${LOGO.map(([d, c, g]) => `<path d="${d}" ${g ? `fill="none" stroke="${c}" stroke-width="${g}" stroke-linecap="round"` : `fill="${c}"`}/>`).join("")}</g>`
  : o.caja ? `<rect x="${n2(o.caja[0])}" y="${n2(o.caja[1])}" width="${n2(o.caja[2])}" height="${n2(o.caja[3])}" fill="${o.c}"/>`
  : o.s ? `<text x="${n2(o.x)}" y="${n2(o.y)}" font-size="${o.z}" fill="${o.c}" textLength="${n2(ancho(o.s, o.z, o.w))}" lengthAdjust="spacingAndGlyphs"${o.w === "negrita" ? ' font-weight="700"' : ""}>${esc(o.s)}</text>` : "";
export const enSvg = hojas => hojas.map((h, i) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Helvetica,Arial,sans-serif" role="img" aria-label="Hoja ${i + 1} de la factura">${h.map(pieza).join("")}</svg>`).join("");

// ---------- PDF ----------
export function enPdf(hojas, titulo) {
  const col = c => [1, 3, 5].map(i => n2(parseInt(c.slice(i, i + 2), 16) / 255)).join(" ");
  const cad = s => `(${[...s].map(c => { const b = byte(c); return b === 40 || b === 41 || b === 92 ? `\\${c}` : b < 127 ? c : `\\${b.toString(8)}`; }).join("")})`;
  const logo = LOGO.map(([d, c, g]) => { const ops = d.replace(/([MLCZ])([^MLCZ]*)/g, (_, k, a) => `${a.trim().split(/[\s,]+/).join(" ")} ${{ M: "m", L: "l", C: "c", Z: "h" }[k]}\n`); return g ? `${col(c)} RG ${g} w 1 J\n${ops}S` : `${col(c)} rg\n${ops}f`; }).join("\n");
  const op = o => o.logo ? `q ${o.logo[2] / 978} 0 0 ${-o.logo[2] / 978} ${o.logo[0]} ${n2(H - o.logo[1])} cm\n${logo}\nQ`
    : o.caja ? `${col(o.c)} rg ${n2(o.caja[0])} ${n2(H - o.caja[1] - o.caja[3])} ${n2(o.caja[2])} ${n2(o.caja[3])} re f`
    : o.s ? `BT ${col(o.c)} rg /${o.w === "negrita" ? "B" : "N"} ${o.z} Tf ${n2(o.x)} ${n2(H - o.y)} Td ${cad(o.s)} Tj ET` : "";
  const hex = `FEFF${titulo.split("").map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("")}`, letra = n => `<</Type/Font/Subtype/Type1/BaseFont/${n}/Encoding/WinAnsiEncoding>>`;
  const obj = ["<</Type/Catalog/Pages 2 0 R/Lang(es-ES)/ViewerPreferences<</DisplayDocTitle true>>>>", `<</Type/Pages/Kids[${hojas.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}]/Count ${hojas.length}>>`, `<</Title<${hex}>>>`, letra("Helvetica"), letra("Helvetica-Bold"),
    ...hojas.flatMap((h, i) => { const c = h.map(op).join("\n"); return [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</N 4 0 R/B 5 0 R>>>>/Contents ${7 + i * 2} 0 R>>`, `<</Length ${c.length}>>stream\n${c}\nendstream`]; })];
  // Todo lo escrito es ASCII, así que una letra es un byte
  let s = "%PDF-1.4\n"; const pos = obj.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return `${s}xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map(p => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${obj.length + 1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`;
}
