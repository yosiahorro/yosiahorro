// Las cuentas están en web/panel/calculo.js, que también usa el estudio del panel. web/app.js lleva su propia copia.
export { anual, cabe, slug } from "../web/panel/calculo.js";

export const anualFactura = c => c.total ? c.total * 365 / c.dias : null;

const LIMITES = { luz: { p1: [.1, 15], p2: [.1, 15], c1: [0, 20000], c2: [0, 20000], c3: [0, 20000], dias: [1, 400], total: [0, 20000] }, gas: { fijo: [0, 1000], kwh: [1, 50000], dias: [1, 400], total: [0, 20000] } };
export function consumoValido(k, c) {
  if (!Object.hasOwn(LIMITES, k) || !c || typeof c !== "object") return null;
  const r = {};
  for (const [i, [lo, hi]] of Object.entries(LIMITES[k])) { const v = Number(c[i] ?? 0); if (!(v >= lo && v <= hi)) return null; r[i] = v; }
  if (k === "luz") { if (!(r.c1 + r.c2 + r.c3 > 0)) return null; r.uno = !!c.uno; }
  else { if (!/^RL\.[1-5]$/.test(c.peaje)) return null; r.peaje = c.peaje; }
  return r;
}
