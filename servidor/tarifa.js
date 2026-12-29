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

// La oferta de un estudio. Si está en las tarifas del panel o de la web con los mismos precios, vale esa. Si no, es una escrita a mano y no va sola al CRM
export const fuentes = (env, origen) => Promise.all([env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'tarifas:panel'").first().then(r => JSON.parse(r?.valor || "{}")), env.ASSETS.fetch(`${origen}/tarifas.json`).then(r => r.json())]);
// de: las tarifas ya leídas, cuando se miran varias
export async function tarifaDeEstudio(env, origen, e, anual, hoy = hoyES(), de = null) {
  const x = e?.datos, n = (v, max) => typeof v === "number" && v >= 0 && v <= max, precio = v => v === undefined || n(v, 5000) || (Array.isArray(v) && v.length > 0 && v.length <= 6 && v.every(y => n(y, 5000))), txt = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
  const luz = e?.energia !== "gas", o = x && { compania: txt(x.compania, 40), tarifa: txt(x.tarifa, 60), factura: txt(x.factura, 40), duracion: x.duracion, permanencia: x.permanencia, consumo: x.consumo, ...(luz ? { potencia: x.potencia } : { fijo: x.fijo }) };
  if (!o?.compania || !n(o.duracion, 60) || !n(o.permanencia, 60) || ![o.consumo, luz ? o.potencia : o.fijo].every(v => v !== undefined && precio(v)) || Array.isArray(o.consumo) !== luz || (luz ? !Array.isArray(o.potencia) || o.potencia.length < 2 : Array.isArray(o.fijo))) return null;
  const negocio = e.ambito === "negocio", energia = luz ? "luz" : "gas", peaje = /^(2\.0TD|3\.0TD|6\.1TD|RL\.[1-5])$/.test(e.peaje) ? e.peaje : "", [panel, web] = await (de || fuentes(env, origen));
  const lista = negocio ? panel.negocio?.[luz ? { "2.0TD": "luz2", "3.0TD": "luz3", "6.1TD": "luz6" }[peaje] : "gas"] || [] : [...panel[energia] || [], ...web[energia] || []], plano = v => [v.potencia ?? v.fijo, v.consumo].flat(), a = plano(o);
  const suya = e.mano === true ? null : lista.find(t => slug(t) === slug(o) && (!t.peaje || t.peaje === peaje) && (!t.hasta || t.hasta >= hoy) && plano(t).length === a.length && plano(t).every((v, i) => Math.abs(v - a[i]) < 1e-9));
  const { mes, motivo, comentario, aviso, ...datos } = suya || { ...o, ...(o.duracion ? {} : { variable: true, ...(/^\d{4}-\d\d$/.test(e.mesPrecio) ? { mesPrecio: e.mesPrecio } : {}) }) }, r = v => Math.round(v * 100) / 100;
  return { ambito: negocio ? "negocio" : "hogar", energia, peaje, dia: hoy, datos, ...(suya ? {} : { mano: true }), ...(n(anual?.antes, 1e8) && n(anual?.despues, 1e8) ? { anual: { antes: r(anual.antes), despues: r(anual.despues) } } : {}) };
}

export const titulo = t => `${t.energia === "luz" ? "Luz" : "Gas"}${t.ambito === "negocio" ? " negocio" : ""}${t.peaje ? " " + t.peaje : ""}: ${t.datos.compania}, ${t.datos.tarifa}`;

// Un contrato con varios suministros: «7 suministros con Compañía Uno»
export const tituloVarios = l => { const c = [...new Set(l.map(s => s.tarifa.datos.compania))]; return `${l.length === 1 ? "1 suministro" : `${l.length} suministros`} con ${c.length > 3 ? `${c.length} compañías` : c.join(", ").replace(/, ([^,]*)$/, " y $1")}`; };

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
