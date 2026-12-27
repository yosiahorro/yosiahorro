// El cálculo de una factura. Lo usan el estudio del panel y el servidor (servidor/calculo.js).
// web/app.js lleva su propia copia: si cambian los impuestos, hay que cambiarlos en los dos sitios.
const IEE = .0511269632, IVA = .21, HID = .00234, BONO = .024688, CONT = { luz: .81 * 12 / 365, gas: 1.10 * 12 / 365 };
export const REP = [.3, .25, .45]; // reparto por periodos cuando solo se sabe el consumo total

// pot: importe de potencia (luz) o del término fijo (gas). con: importe del consumo. Todo sin impuestos.
function partes(k, pot, con, dias, kwh) {
  const luz = k === "luz", cont = CONT[k] * dias, bono = luz ? BONO * dias : 0, esp = luz ? (pot + con + bono) * IEE : HID * kwh, base = pot + con + cont + esp + bono, iva = base * IVA;
  return { pot, con, cont, bono, esp, iva, tot: base + iva };
}

// c luz: {p1, p2, c1, c2, c3, dias, total, uno}; c gas: {fijo, kwh, dias, total, peaje}
export function desglose(k, c, o) {
  if (k === "gas") return partes("gas", o.fijo * 12 / 365 * c.dias, c.kwh * o.consumo, c.dias, c.kwh);
  const cs = [c.c1, c.c2, c.c3], kwh = cs.reduce((a, b) => a + b, 0), tres = o.consumo.length > 1, q = c.uno && tres ? REP.map(x => x * kwh) : cs;
  return partes("luz", (c.p1 * o.potencia[0] + c.p2 * o.potencia[1]) * c.dias, tres ? q.reduce((s, x, i) => s + x * o.consumo[i], 0) : kwh * o.consumo[0], c.dias, kwh);
}
export const anual = (k, c, o) => desglose(k, c, o).tot * 365 / c.dias;
export const slug = o => (o.compania + " " + o.tarifa).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
