// La tarifa que elige cada persona. Se busca en las tarifas publicadas y se guarda una copia con la solicitud:
// así Pablo ve los precios de ese día aunque después cambien.
import { slug } from "./calculo.js";
import { diaES, euros, hoyES, mesDe } from "./correo.js";
import { esc } from "./pagina.js";

// Lo que no puede cambiar entre que se elige y se envía. Igual que huellaDe() en web/app.js
export const huellaDe = o => JSON.stringify([o.potencia ?? null, o.consumo ?? null, o.fijo ?? null, o.duracion ?? null, o.permanencia ?? null, !!o.variable, o.mesPrecio ?? null]);
const NEGOCIO = { "2.0TD": "luz2", "3.0TD": "luz3" };
const nf = (n, d) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });

// Devuelve { tarifa } o { motivo: "falta" | "cambio" }
export function buscaTarifa(publicadas, e, hoy = hoyES()) {
  if (!e || typeof e !== "object" || typeof e.id !== "string") return { motivo: "falta" };
  const negocio = e.ambito === "negocio", energia = e.energia === "gas" ? "gas" : "luz", peaje = typeof e.peaje === "string" ? e.peaje : "";
  const lista = negocio ? energia === "luz" && Object.hasOwn(NEGOCIO, peaje) ? publicadas.negocio?.[NEGOCIO[peaje]] : [] : publicadas[energia];
  const o = (lista || []).find(x => slug(x) === e.id && (negocio || (x.peaje || "") === peaje) && (!x.hasta || x.hasta >= hoy));
  if (!o) return { motivo: "falta" };
  if (e.huella !== huellaDe(o)) return { motivo: "cambio" };
  const { mes, motivo, comentario, ...datos } = o, importe = v => typeof v === "number" && v >= 0 && v < 1e8 ? Math.round(v * 100) / 100 : null;
  const antes = importe(e.anual?.antes), despues = importe(e.anual?.despues);
  return { tarifa: { ambito: negocio ? "negocio" : "hogar", energia, peaje, dia: hoy, datos, ...(antes !== null && despues !== null ? { anual: { antes, despues } } : {}) } };
}

export const titulo = t => `${t.energia === "luz" ? "Luz" : "Gas"}${t.ambito === "negocio" ? " negocio" : ""}${t.peaje ? " " + t.peaje : ""}: ${t.datos.compania}, ${t.datos.tarifa}`;

// Pares [nombre, valor] para el correo y el panel
export function detalle(t) {
  const o = t.datos, x = v => nf(v, 4), igual = o.consumo?.every?.(v => v === o.consumo[0]), varios = l => l.map((v, i) => `P${i + 1} ${x(v)}`).join(" · ");
  const ahorro = t.anual && t.anual.antes - t.anual.despues;
  return [
    ["Compañía", o.compania], ["Tarifa", o.tarifa], ["Para", `${t.energia === "luz" ? "Luz" : "Gas"}, ${t.ambito}${t.peaje ? ", " + t.peaje : ""}`],
    ...(t.energia === "luz" ? [["Potencia (€/kW día)", varios(o.potencia)], ["Consumo (€/kWh)", igual ? `${x(o.consumo[0])} a todas horas` : varios(o.consumo)]] : [["Coste fijo", `${nf(o.fijo, 2)} €/mes`], ["Consumo", `${x(o.consumo)} €/kWh`]]),
    ["Precio", o.variable ? `Variable, cambia cada mes. Precios de ${mesDe(o)}` : `Fijo ${o.duracion} meses`], ["Permanencia", o.permanencia ? `${o.permanencia} meses` : "Sin permanencia"],
    ["Factura", o.factura], ...(o.maximo ? [["Consumo máximo", `${nf(o.maximo, 0)} kWh al año`]] : []), ...(o.descuento ? [["Descuento en potencia", `${nf(o.descuento, 0)} %, solo el primer año`]] : []), ...(o.hasta ? [["Disponible hasta", diaES(o.hasta)]] : []), ["Precios del día", diaES(t.dia)],
    ["Ahorro estimado", ahorro === undefined ? "Sin comparar con su factura" : Math.abs(ahorro) < 1 ? "Pagaría casi lo mismo" : `${euros(Math.abs(ahorro))} ${ahorro > 0 ? "menos" : "más"} al año: de ${euros(t.anual.antes)} a ${euros(t.anual.despues)}${o.variable ? ", con los precios de ese mes" : ""}`],
  ];
}
export const enTexto = t => detalle(t).map(([a, b]) => `${a}: ${b}`).join("\n");
export const enHtml = t => `<h2>Tarifa elegida</h2><dl>${detalle(t).map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl><p class="s">Copia guardada al recibir la solicitud. No cambia aunque cambien los precios de la web.</p>`;
