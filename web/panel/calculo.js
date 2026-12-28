// El cálculo de una factura. Lo usan el estudio del panel y el servidor (servidor/calculo.js).
// web/app.js lleva su propia copia: si cambian los impuestos, hay que cambiarlos en los dos sitios.
const IEE = .0511269632, IVA = .21, HID = .00234, BONO = .024688, CONT = { luz: .81 * 12 / 365, gas: 1.10 * 12 / 365 };
export const REP = [.3, .25, .45]; // reparto por periodos cuando solo se sabe el consumo total

export const HIDPRO = .00054; // impuesto de hidrocarburos del gas con uso profesional acreditado
export const sinIVA = v => v / (1 + IVA);

// pot: importe de potencia (luz) o del término fijo (gas). con: importe del consumo. Todo sin impuestos.
// En negocios, c puede traer extra (excesos de potencia y reactiva), cont (alquiler del contador en la factura) y hid (tipo de hidrocarburos).
function partes(k, pot, con, dias, kwh, { extra = 0, cont = CONT[k] * dias, hid = HID } = {}) {
  const luz = k === "luz", bono = luz ? BONO * dias : 0, esp = luz ? (pot + con + extra + bono) * IEE : hid * kwh, base = pot + con + extra + cont + esp + bono, iva = base * IVA;
  return { pot, con, extra, cont, bono, esp, iva, base, tot: base + iva };
}

// c luz: {p1, p2, c1, c2, c3, dias, total, uno}; c gas: {fijo, kwh, dias, total, peaje}; c luz 3.0TD: {kw: [6], kwh: [6], dias, total, extra, cont}
export function desglose(k, c, o) {
  if (k === "gas") return partes("gas", o.fijo * 12 / 365 * c.dias, c.kwh * o.consumo, c.dias, c.kwh, c);
  const suma = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  if (c.kw) return partes("luz", suma(c.kw, o.potencia) * c.dias, suma(c.kwh, o.consumo), c.dias, 0, c);
  const cs = [c.c1, c.c2, c.c3], kwh = cs.reduce((a, b) => a + b, 0), tres = o.consumo.length > 1, q = c.uno && tres ? REP.map(x => x * kwh) : cs;
  return partes("luz", (c.p1 * o.potencia[0] + c.p2 * o.potencia[1]) * c.dias, tres ? q.reduce((s, x, i) => s + x * o.consumo[i], 0) : kwh * o.consumo[0], c.dias, kwh);
}
// Algunas tarifas solo valen hasta un consumo máximo al año (o.maximo, en kWh)
export const kwhAnual = (k, c) => (k === "gas" ? c.kwh : c.kw ? c.kwh.reduce((a, b) => a + b, 0) : c.c1 + c.c2 + c.c3) * 365 / c.dias;
export const cabe = (k, c, o) => !o.maximo || kwhAnual(k, c) <= o.maximo;
export const anual = (k, c, o) => desglose(k, c, o).tot * 365 / c.dias;
export const slug = o => (o.compania + " " + o.tarifa).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
