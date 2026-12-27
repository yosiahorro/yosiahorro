// El mismo cálculo que hace web/app.js en el navegador. Si cambian los impuestos, hay que cambiarlos en los dos sitios.
const IEE = .0511269632, IVA = .21, HID = .00234, BONO = .024688, CONT = { luz: .81 * 12 / 365, gas: 1.10 * 12 / 365 }, REP = [.3, .25, .45];

export const slug = o => (o.compania + " " + o.tarifa).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function total(k, pot, con, dias, kwh) {
  const base = pot + con + CONT[k] * dias, luz = k === "luz";
  return (base + (luz ? (pot + con + BONO * dias) * IEE + BONO * dias : HID * kwh)) * (1 + IVA);
}

// c luz: {p1, p2, c1, c2, c3, dias, total, uno}; c gas: {fijo, kwh, dias, total, peaje}
export function anual(k, c, o) {
  if (k === "gas") return total("gas", o.fijo * 12 / 365 * c.dias, c.kwh * o.consumo, c.dias, c.kwh) * 365 / c.dias;
  const cs = [c.c1, c.c2, c.c3], kwh = cs.reduce((a, b) => a + b, 0), tres = o.consumo.length > 1, q = c.uno && tres ? REP.map(x => x * kwh) : cs;
  return total("luz", (c.p1 * o.potencia[0] + c.p2 * o.potencia[1]) * c.dias, tres ? q.reduce((s, x, i) => s + x * o.consumo[i], 0) : kwh * o.consumo[0], c.dias, kwh) * 365 / c.dias;
}
export const anualFactura = c => c.total ? c.total * 365 / c.dias : null;

const LIMITES = { luz: { p1: [.1, 15], p2: [.1, 15], c1: [0, 20000], c2: [0, 20000], c3: [0, 20000], dias: [1, 400], total: [0, 20000] }, gas: { fijo: [0, 1000], kwh: [1, 50000], dias: [1, 400], total: [0, 20000] } };
export function consumoValido(k, c) {
  if (!Object.hasOwn(LIMITES, k) || !c || typeof c !== "object") return null;
  const r = {};
  for (const [i, [lo, hi]] of Object.entries(LIMITES[k])) { const v = Number(c[i] ?? 0); if (!(v >= lo && v <= hi)) return null; r[i] = v; }
  if (k === "luz") { if (!(r.c1 + r.c2 + r.c3 > 0)) return null; r.uno = !!c.uno; }
  else { if (!/^RL\.[123]$/.test(c.peaje)) return null; r.peaje = c.peaje; }
  return r;
}
