// Estudio personalizado del panel. Todo se calcula y se dibuja en este navegador; al servidor solo van los logotipos, las ofertas que se guardan, la firma y una copia de cada estudio descargado, durante 7 días.
import { cabe, desglose, HIDPRO, kwhAnual, REP, sinIVA, slug } from "./calculo.js";
import { abreContrato, olvidaContrato } from "./contratar.js";
import { ofertasDe } from "/contrato.js";
import { ensena } from "./ensena.js";
import { selector } from "./ofertas.js";
import { bytes, ent, eur, imagen, medios, movil, nf, pdf } from "./dibujo.js";
import { cuelga, hojas } from "./dibujo-varios.js";
import { creaVarios } from "./varios.js";

const DIAS = 3; // duración de la oferta: siempre 3 días, salvo que la tarifa venza antes
const $ = i => document.getElementById(i), todos = s => document.querySelectorAll(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const k = () => document.querySelector("[name=k]:checked").value, vista = () => document.querySelector("[name=v]:checked").value;
const neg = () => document.querySelector("[name=s]:checked").value === "negocio", seis = () => neg() && k() === "luz" && $("peaje").value !== "2", SEIS = [1, 2, 3, 4, 5, 6], PEAJE = { 2: "2.0TD", 3: "3.0TD", 6: "6.1TD" };
const clase = () => `${neg() ? "negocio" : "hogar"}-${k()}${neg() && k() === "luz" ? $("peaje").value : ""}`; // el mismo tipo que valida el servidor
const num = i => { let s = $(i).value.trim().replace(/[€\s]/g, ""); if (!s) return null; if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); return /^\d+(\.\d+)?$/.test(s) ? +s : NaN; };
const pon = (i, v) => { $(i).value = v == null ? "" : String(v).replace(".", ","); };
const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const larga = d => d.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }), corta = d => d.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
const marca = c => slug({ compania: c, tarifa: "" });

let T = {}, LOGOS = {}, MIAS = [], dibujos = {}, elegida = null, aMano = false, hasta = null, varia = null, abierta = null, copia = null, D = null, lienzos = [], suelta = () => { }, fijas = null, turno = 0, paso = 1, sucio = false, suministro = "", solicitud = "", COM = {}, sola = null; // sola: la oferta que se ha elegido sin que nadie la toque
class Falta extends Error { constructor(i, m) { super(m); this.i = i; } }
// Peaje de gas: el que se elige o, si no, el que toca por el consumo de la factura llevado a un año. Tramos de la CNMC, en kWh al año
const TRAMOS = [["RL.1", 5000], ["RL.2", 15000], ["RL.3", 50000], ["RL.4", 300000], ["RL.5", 1500000]];
function rl() { if (k() !== "gas") return null; if ($("rl").value) return $("rl").value; const a = num("kwh") * 365 / num("dias"); return a > 0 && a < Infinity ? TRAMOS.find(t => a <= t[1])?.[0] ?? null : null; }
// Tarifas del Excel que valen para este cliente y, después, las ofertas guardadas a mano
const delExcel = () => (T[clase()] || []).filter(o => (!o.hasta || o.hasta >= iso(new Date())) && (!o.peaje || !rl() || o.peaje === rl())).map(o => ({ ...o, id: slug({ compania: slug(o), tarifa: o.peaje || "" }) }));
const vivas = () => [...delExcel(), ...MIAS.filter(o => o.tipo === clase() && (!o.peaje || !rl() || o.peaje === rl()))];
// Hogar: manda la lista del panel, salvo que la web tenga una más nueva
function reparte(web, panel) {
  const h = panel.luz && panel.actualizado >= web.actualizado ? panel : web, n = panel.negocio || {};
  return { "hogar-luz": h.luz, "hogar-gas": h.gas, "negocio-luz2": n.luz2, "negocio-luz3": n.luz3, "negocio-luz6": n.luz6, "negocio-gas": n.gas };
}

function dato(i, lo, hi, n, opcional) {
  const v = num(i); if (v === null) { if (opcional) return null; throw new Falta(null, `Falta ${n}.`); }
  if (!(v >= lo && v <= hi)) throw new Falta(i, `Revisa ${n}: debe estar entre ${nf(lo, lo % 1 ? 1 : 0)} y ${nf(hi, 0)}.`); return v;
}
// Seis periodos. Con solo P1 relleno, vale para todos. vacio: lo que cuenta un periodo sin rellenar
function periodos(pre, lo, hi, n, vacio) {
  const v = SEIS.map(i => dato(pre + i, lo, hi, `${n} P${i}`, true)); if (v.every(x => x === null)) throw new Falta(null, `Falta ${n}.`);
  if (vacio === undefined && v.slice(1).every(x => x === null)) return SEIS.map(() => v[0]);
  return v.map((x, i) => x ?? vacio ?? (() => { throw new Falta(pre + (i + 1), `Falta ${n} P${i + 1}. Rellena los seis periodos, o solo P1 si son iguales.`); })());
}
function factura() {
  const fin = c => { c.dias = dato("dias", 1, 400, "el número de días"); c.total = dato("total", 1, neg() ? 500000 : 20000, "el total de la factura"); return c; };
  if (seis()) {
    const c = { kw: periodos("kw", .1, 5000, "la potencia"), kwh: periodos("kh", 0, 1000000, "el consumo", 0) }; if (!c.kwh.some(x => x > 0)) throw new Falta("kh1", "El consumo no puede ser cero.");
    fin(c); c.exc = dato("exc", 0, 100000, "el importe de excesos de potencia, o 0"); c.rea = dato("rea", 0, 100000, "el importe de reactiva, o 0"); c.cont = dato("cont", 0, 5000, "el alquiler del contador, o 0"); c.extra = c.exc + c.rea; return c;
  }
  const c = k() === "luz" ? { p1: dato("p1", .1, 15, "la potencia P1"), p2: dato("p2", .1, 15, "la potencia P2"), uno: $("uno").checked } : { fijo: 0, kwh: dato("kwh", 1, neg() ? 5000000 : 50000, "el consumo"), ...neg() && $("pro").checked ? { hid: HIDPRO } : {} };
  if (k() === "luz") { c.c1 = dato("c1", 0, 20000, c.uno ? "el consumo" : "el consumo P1"); c.c2 = c.uno ? 0 : dato("c2", 0, 20000, "el consumo P2"); c.c3 = c.uno ? 0 : dato("c3", 0, 20000, "el consumo P3"); if (!(c.c1 + c.c2 + c.c3)) throw new Falta("c1", "El consumo no puede ser cero."); }
  return fin(c);
}
function oferta() {
  const o = { compania: $("compania").value.trim(), tarifa: $("tarifa").value.trim(), factura: $("factura").value, duracion: dato("duracion", 0, 60, "los meses de precio fijo", true) ?? 0, permanencia: dato("permanencia", 0, 60, "la permanencia", true) ?? 0 };
  if (!o.compania) throw new Falta(null, "Falta elegir la oferta.");
  if (k() === "gas") return { ...o, fijo: dato("ofijo", 0, 5000, "el coste fijo de la oferta"), consumo: dato("ocon", 0, 2, "el precio de la energía") };
  if (seis()) return { ...o, potencia: periodos("op_", 0, 2, "el precio de la potencia"), consumo: periodos("oc_", 0, 2, "el precio de la energía") };
  const e = [dato("oc1", 0, 2, "el precio de la energía"), dato("oc2", 0, 2, "el precio de la energía P2", true), dato("oc3", 0, 2, "el precio de la energía P3", true)];
  if ((e[1] === null) !== (e[2] === null)) throw new Falta(e[1] === null ? "oc2" : "oc3", "Pon la energía en P1, P2 y P3, o solo en P1.");
  return { ...o, potencia: [dato("op1", 0, 2, "el precio de la potencia P1"), dato("op2", 0, 2, "el precio de la potencia P2")], consumo: e[1] === null ? [e[0]] : e };
}

// Una comparativa reabierta conserva su fecha hasta que se cambia algo
const dia = () => abierta ? new Date(`${abierta.fecha}T12:00:00`) : new Date();
function plazo() {
  const h = dia(); h.setHours(12, 0, 0, 0); const f = new Date(h); f.setDate(f.getDate() + DIAS);
  if (hasta && hasta < iso(f)) f.setTime(new Date(`${hasta}T12:00:00`).getTime());
  const n = Math.round((f - h) / 864e5); return { corto: n > 1 ? `${n} días` : n === 1 ? "1 día" : "Solo hoy", fecha: corta(f), n };
}
function reune() {
  const nombre = $("nombre").value.trim().replace(/\s+/g, " "); if (!nombre) throw new Falta(null, neg() && !V.hay() ? "Falta el nombre del negocio." : "Falta el nombre del cliente.");
  const c = factura(), o = oferta(), luz = k() === "luz", nuevo = desglose(k(), c, o), pz = plazo(), s6 = seis();
  const total = c.total, anual = (total - nuevo.tot) * 365 / c.dias;
  const kwh = s6 ? c.kwh.reduce((a, b) => a + b, 0) : luz ? c.c1 + c.c2 + c.c3 : c.kwh, extra = nuevo.extra, ip = dato("ipot", 0, 500000, luz ? "el importe de potencia" : "el importe del término fijo", true), ic = dato("icon", 0, 500000, "el importe de energía", true), antes = ip !== null && ic !== null;
  if (antes && ip + ic + extra >= sinIVA(c.total)) throw new Falta("ipot", "Los importes de potencia y energía no cuadran con el total. Ponlos sin impuestos.");
  const kv = v => nf(v, 4).replace(/(,\d\d)0+$/, "$1"), kw = v => nf(v, 2).replace(/,?0+$/, ""), est = luz && c.uno && o.consumo.length > 1, pot = s6 ? (Math.min(...c.kw) === Math.max(...c.kw) ? kw(c.kw[0]) : `de ${kw(Math.min(...c.kw))} a ${kw(Math.max(...c.kw))}`) : luz ? (c.p1 === c.p2 ? kw(c.p1) : `${kw(c.p1)} y ${kw(c.p2)}`) : "";
  // El último concepto cuadra los céntimos, para que la suma de la cuenta dé el total que se ve
  const c2 = v => Math.round(v * 100) / 100, resto = (tot, ...x) => eur(c2(tot) - x.reduce((s, v) => s + c2(v), 0));
  const cons = nf(kwh, kwh % 1 ? 1 : 0), lineas = [
    { n: luz ? "Potencia" : "Término fijo", sub: luz ? `${pot} kW durante ${c.dias} días` : `${eur(o.fijo)} al mes`, v: eur(nuevo.pot), antes: antes && eur(ip) },
    { n: "Energía", sub: s6 ? `${cons} kWh en ${c.kwh.filter(x => x > 0).length} periodos` : o.consumo.length > 1 ? `${o.consumo.map(kv).join(" / ")} €/kWh` : `${cons} kWh a ${kv([].concat(o.consumo)[0])} €`, v: eur(nuevo.con), antes: antes && eur(ic) },
    ...extra ? [{ n: c.exc && c.rea ? "Excesos y reactiva" : c.exc ? "Excesos de potencia" : "Energía reactiva", sub: "Igual que en tu factura", v: eur(extra), antes: antes && eur(extra) }] : [],
    ...antes ? [{ n: "Impuestos y otros", v: resto(nuevo.tot, nuevo.pot, nuevo.con, extra), antes: resto(total, ip, ic, extra) }]
      : [{ n: luz ? "Contador y bono social" : "Alquiler del contador", v: eur(nuevo.cont + nuevo.bono) }, { n: luz ? "Impuesto eléctrico" : "Impuesto de hidrocarburos", v: eur(nuevo.esp) }, { n: "IVA del 21 %", v: resto(nuevo.tot, nuevo.pot, nuevo.con, extra, nuevo.cont + nuevo.bono, nuevo.esp) }]];
  // Precio variable: de qué mes son los precios y si cambian cada mes. Escrita a mano, son los de hoy
  const vt = aMano ? null : varia, mp = vt?.mesPrecio && new Date(`${vt.mesPrecio}-15T12:00:00`), variable = !o.duracion && { cada: vt?.cambia === "mensual", de: mp ? mp.toLocaleDateString("es-ES", { month: "long" }) : "hoy", largo: mp ? mp.toLocaleDateString("es-ES", { month: "long", year: "numeric" }) : "hoy" };
  const lista = vivas().find(x => x.id === elegida), rebaja = !aMano && lista?.descuento ? ` La potencia lleva un ${nf(lista.descuento, 0)} % de descuento solo el primer año.` : "";
  return { nombre, o, nuevo, variable, dias: c.dias, estimado: est, rebaja: !!rebaja, hoy_: larga(dia()), aviso: lista?.aviso, cuentas: cuentas(c, o, nuevo, { variable, luz, s6, kwh, ip, ic, antes, kw, resto }), total, anual, negocio: neg(), iva: neg() ? ", IVA incluido" : "", mensual: anual / 12, plazo: pz, hoy: larga(dia()), antes, lineas, logo: dibujos[marca(o.compania)], ...fijas,
    base: `Calculado con los datos de tu factura: ${cons} kWh en ${c.dias} días${luz ? ` y ${pot} kW contratados` : ""}.`,
    reparto: s6 ? (c.kwh.filter(x => x > 0).length > 1 ? c.kwh.map((v, i) => ({ n: `P${i + 1}`, kwh: v })).filter(r => r.kwh > 0) : null) : luz && !c.uno ? [["Punta", c.c1], ["Llano", c.c2], ["Valle", c.c3]].map(([n, v]) => ({ n, kwh: v })) : null,
    nota: $("nota").value.trim(), gestor: $("gestor").value.trim(), telefono: $("telefono").value.trim(),
    letraCorta: variable ? `El precio ${variable.cada ? "cambia cada mes según el mercado" : "es variable"}: ahorro estimado con los de ${variable.largo}. Impuestos incluidos.` : `Ahorro estimado si gastas lo mismo todo el año. ${neg() ? "IVA y demás impuestos incluidos." : "Impuestos incluidos."}${rebaja}`,
    letra: variable ? `${variable.cada ? "El precio cambia cada mes según el mercado" : "Precio variable: puede subir o bajar"}, y el ahorro no está garantizado. Estimado con ${luz ? "una factura y " : ""}los precios de ${variable.largo}, ${neg() ? "IVA y demás impuestos incluidos" : "impuestos incluidos"}${luz ? "" : "; si la factura es de invierno, será menor"}.${est ? " Reparto de horas estimado." : ""} Válido hasta el ${pz.fecha}.` : `Ahorro estimado${s6 ? ` a partir de una factura: en ${PEAJE[$("peaje").value]}, los periodos cambian según el mes` : " si gastas lo mismo todo el año"}${luz ? "" : "; con una factura de invierno, el ahorro real será menor"}.${est ? " Reparto de horas estimado." : ""} ${neg() ? "IVA y demás impuestos de hoy incluidos." : "Impuestos de hoy incluidos."}${rebaja} Después del ${pz.fecha}, este estudio se vuelve a calcular con los precios de ese día.` };
}

// Cada línea de la factura nueva, los precios medios de hoy y lo que mueve cada céntimo
function cuentas(c, o, nuevo, { variable, luz, s6, kwh, ip, ic, antes, kw, resto }) {
  const kv = v => precio6(v), q = v => `${nf(v, v % 1 ? 1 : 0)} kWh`, uso = [], est = luz && c.uno && o.consumo.length > 1;
  if (!luz) uso.push({ n: "Término fijo", q: `${c.dias} días`, p: `${eur(o.fijo)} al mes`, v: eur(nuevo.pot) }, { n: "Energía", q: q(kwh), p: `${kv(o.consumo)} €/kWh`, v: eur(nuevo.con) });
  else {
    const pots = s6 ? c.kw : [c.p1, c.p2], cons = s6 ? c.kwh : o.consumo.length === 1 ? [kwh] : est ? REP.map(x => x * kwh) : [c.c1, c.c2, c.c3];
    pots.forEach((p, i) => uso.push({ n: `Potencia P${i + 1}`, q: `${kw(p)} kW × ${c.dias} días`, p: `${kv(o.potencia[i])} €/kW`, v: eur(p * o.potencia[i] * c.dias) }));
    cons.forEach((x, i) => { if (x > 0) uso.push({ n: cons.length === 1 ? "Energía 24 h" : `Energía P${i + 1}`, q: q(x), p: `${kv(o.consumo[i])} €/kWh`, v: eur(x * o.consumo[i]) }); });
  }
  const re = [...nuevo.extra ? [{ n: "Excesos y reactiva", q: "igual que en tu factura", v: eur(nuevo.extra) }] : [], ...luz ? [{ n: "Bono social", q: "importe regulado", v: eur(nuevo.bono) }] : [], { n: "Alquiler del contador", q: s6 ? "igual que en tu factura" : "importe habitual", v: eur(nuevo.cont) },
    { n: luz ? "Impuesto eléctrico" : "Hidrocarburos", q: luz ? `5,11 % de ${eur(nuevo.pot + nuevo.con + nuevo.extra + nuevo.bono)}` : `${nf(c.hid || .00234, 5)} € por kWh`, v: eur(nuevo.esp) }, { n: "IVA", q: `21 % de ${eur(nuevo.base)}`, v: resto(nuevo.tot, nuevo.pot, nuevo.con, nuevo.extra, nuevo.cont + nuevo.bono, nuevo.esp) }];
  const kwd = luz ? (s6 ? c.kw.reduce((a, b) => a + b, 0) : c.p1 + c.p2) * c.dias : 0, media = [{ n: "Cada kWh", u: "con todo incluido", hoy: c.total / kwh, nueva: nuevo.tot / kwh, dec: 3 }];
  if (antes && ic > 0) media.push({ n: "Energía", u: "precio medio por kWh, sin impuestos", hoy: ic / kwh, nueva: nuevo.con / kwh, dec: 3 });
  if (antes && ip > 0) media.push(luz ? { n: "Potencia", u: "precio medio por kW y día, sin impuestos", hoy: ip / kwd, nueva: nuevo.pot / kwd, dec: 3 } : { n: "Término fijo", u: "por mes, sin impuestos", hoy: ip / c.dias * 365 / 12, nueva: o.fijo, dec: 2 });
  const sube = x => (desglose(k(), c, x).tot - desglose(k(), c, o).tot) * 365 / c.dias, mas = (l, v) => [].concat(l).map(x => x + v);
  const centimo = [{ t: "1 céntimo menos por kWh", v: sube({ ...o, consumo: luz ? mas(o.consumo, .01) : o.consumo + .01 }) }, luz ? { t: "1 céntimo menos por kW y día", v: sube({ ...o, potencia: mas(o.potencia, .01) }) } : { t: "1 € menos de fijo al mes", v: sube({ ...o, fijo: o.fijo + 1 }) }];
  const en = nuevo.con >= nuevo.pot, parte = Math.round(Math.max(nuevo.con, nuevo.pot) / (nuevo.base + 0) * 100);
  return { uso, resto: re, media, centimo, peso: { t: "Lo que más pesa", v: en ? "La energía" : luz ? "La potencia" : "El término fijo", s: `${parte} % de tu factura sin IVA` },
    explica: `Es el total de la factura dividido entre los ${nf(kwh, kwh % 1 ? 1 : 0)} kWh que has gastado. Así comparas los dos precios con todo dentro: ${luz ? "potencia, energía" : "término fijo, energía"}, contador e impuestos.`,
    letra: `${o.duracion ? "Precios de la tarifa sin impuestos; los impuestos van en sus líneas" : `Precios de ${variable.largo}, sin impuestos, que ${variable.cada ? "cambian cada mes" : "pueden cambiar"}`}.${est ? " El reparto del consumo por horas es estimado." : ""} Cada línea se redondea y la suma puede variar algún céntimo. Los importes al año suponen que gastas lo mismo todo el año.` };
}
const precio6 = v => nf(v, 6).replace(/(,\d{4}\d*?)0+$/, "$1");

// Las ofertas que valen para este suministro, con lo que ahorra cada una al año. com: la comisión de quien mira, si hay
function opciones() {
  let c = null; try { c = factura(); } catch { }
  const com = o => { const x = !o.guardada && COM[`${clase()}:${slug(o)}${o.peaje ? `:${o.peaje}` : ""}`]; return !x || (x.mwh && !c) ? null : x.fijo + (x.mwh ? x.mwh * kwhAnual(k(), c) / 1000 : 0); };
  return vivas().filter(o => !c || cabe(k(), c, o)).map(o => ({ o, id: o.id, ah: c && (c.total - desglose(k(), c, o).tot) * 365 / c.dias, com: com(o) }));
}
const logoDe = n => { const m = marca(n), d = dibujos[m]; return `<i class="${d?.claro ? "os" : ""}">${d ? `<img alt="" src="${LOGOS[m]}">` : esc(n)}</i>`; };
const lista = selector($("ofertas"), { logo: logoDe, elige: id => { sola = null; V.propia(); elige(id); tocado(); pinta(); }, cambia: () => { const antes = elegida; ofertas(); if (elegida !== antes) { tocado(); pinta(); } } });
function ofertas() {
  const l = opciones();
  // Al cambiar el peaje de gas, se pasa a la misma tarifa en el peaje nuevo. Lo escrito a mano no se toca
  if (elegida && elegida !== "*" && !l.some(x => x.id === elegida)) { if (aMano || abierta) elegida = "*"; else { const n = marca($("compania").value + " " + $("tarifa").value), x = l.find(x => slug(x.o) === n), era = sola === elegida; elegida = null; elige(x?.id ?? null); elegida = x?.id ?? null; sola = era ? elegida : null; } }
  // Mientras nadie elija otra, va siempre puesta la más barata para el cliente, dentro de los filtros
  // Con varios suministros, la pone varios.js: la mejor de la compañía elegida para todos
  if (!V.hay() && (!elegida || (elegida === sola && !aMano && !abierta))) { const m = lista.mejor(l); if (m) { if (m.id !== elegida) elige(m.id); sola = m.id; } }
  lista.pinta(l, elegida);
  const nada = !delExcel().length, que = k() === "gas" ? `gas${rl() ? ` ${rl()}` : ""} de ${neg() ? "negocio" : "hogar"}` : neg() ? PEAJE[$("peaje").value] : "luz de hogar"; $("sinexcel").hidden = !nada; if (nada) $("sinexcel").textContent = `No hay tarifas de ${que} en tu Excel. Elige «Otra oferta» y escribe los precios.`;
  $("trl").textContent = $("rl").value ? "" : rl() ? `Por el consumo de esta factura sale ${rl()}. Compruébalo en la factura: en gas cambia mucho de invierno a verano.` : "Viene en la factura. Si no lo eliges, se calcula con el consumo y los días.";
}
const tocado = () => { abierta = null; sucio = true; $("tit").textContent = "Nuevo estudio"; $("ep").hidden = true; };
function elige(id) {
  elegida = id; aMano = false; const o = vivas().find(x => x.id === id);
  hasta = o?.hasta || null; varia = o?.cambia || o?.mesPrecio ? { cambia: o.cambia, mesPrecio: o.mesPrecio } : null; for (const i of ["compania", "tarifa"]) $(i).value = o?.[i] || "";
  if (seis()) SEIS.forEach(i => { pon(`op_${i}`, o?.potencia[i - 1]); pon(`oc_${i}`, o?.consumo[i - 1]); });
  else if (k() === "luz") { [0, 1].forEach(i => pon(`op${i + 1}`, o?.potencia[i])); [0, 1, 2].forEach(i => pon(`oc${i + 1}`, o?.consumo[i])); } else { pon("ofijo", o?.fijo); pon("ocon", o?.consumo); }
  pon("duracion", o?.variable ? 0 : o?.duracion ?? 12); pon("permanencia", o?.permanencia ?? 0); $("factura").value = [...$("factura").options].some(x => x.value === o?.factura) ? o.factura : "Electrónica o papel";
  if (id === "*") $("ajuste").open = true;
}
function tipo() {
  if (!neg()) $("peaje").value = "2"; $("ntp").hidden = true; const m = V.mezcla(), v = k() === "gas" ? "gas" : $("peaje").value, marcado = (n, x) => { document.querySelector(`[name=${n}][value="${x}"]`).checked = true; };
  marcado("tp", v); marcado("tm", `${neg() ? "negocio" : "hogar"}-${v}`); marcado("q", m ? "varios" : neg() ? "negocio" : "hogar"); $("ttp").hidden = m; $("ttm").hidden = !m; $("ej").parentElement.hidden = V.hay(); todos(".solon").forEach(e => { e.hidden = !neg(); }); $("ttp").classList.toggle("dos", !neg()); // los botones enseñan lo que hay
  const l = k() === "luz", n = neg(), t = seis(), u = $("uno").checked, ve = (c, si) => todos(c).forEach(e => e.hidden = !si);
  ve(".luz", l && !t); ve(".tres", t); ve(".gas", !l); ve(".negg", n && !l); if (l && !t) ve(".c23", !u);
  $("bc1").className = `${u ? "w" : "t"} luz`; $("tc1").textContent = u ? "Consumo total (kWh)" : "Consumo P1 (kWh)"; $("tip").textContent = l ? "Importe de potencia (€)" : "Importe del término fijo (€)"; $("tn").textContent = n && !V.hay() ? "Nombre del negocio" : "Nombre del cliente";
}
function zonaLogo() {
  const n = $("compania").value.trim(), m = marca(n); const no = !m || "equipo" in document.body.dataset; $("blogo").hidden = no; if (no) return; const hay = !!LOGOS[m];
  $("tlogo").textContent = hay ? `El logotipo de ${n} está guardado.` : `Falta el logotipo de ${n}. Mientras tanto, el estudio lleva solo su nombre.`; $("lsube").textContent = hay ? "Cambiar" : "Subir logotipo"; $("lquita").hidden = !hay;
}

async function pinta() {
  const yo = ++turno; if (V.hay()) V.calcula(); ofertas(); V.dibuja(); zonaLogo(); $("borra").hidden = !MIAS.some(o => o.id === elegida && !o.ajena); todos("[aria-invalid]").forEach(e => e.removeAttribute("aria-invalid")); $("e").hidden = true; $("nota-est").hidden = true;
  let d = null, t1 = "Aquí verás el estudio", t2 = "";
  try { d = V.hay() ? V.total() : reune(); if (d.anual < 1 && V.hay()) { t1 = "Con esta compañía no ahorra"; t2 = "Ningún suministro pagaría menos. Prueba con otra."; d = null; } else if (d.anual < 1) { t1 = "Con esta oferta no ahorra"; t2 = d.anual <= -1 ? `Pagaría unos ${ent(-d.anual)} € más al año. Prueba con otra oferta.` : "Pagaría lo mismo que ahora. Prueba con otra oferta."; d = null; } }
  catch (x) { if (!(x instanceof Falta)) throw x; t2 = x.message; if (x.i) { $(x.i).setAttribute("aria-invalid", "true"); $("e").textContent = x.message; $("e").hidden = false; } }
  await listo; if (yo !== turno) return;
  D = d; marcaPasos(); $("tira").hidden = !d; if (d) $("tira1").textContent = `${ent(d.anual)} €`; $("baja").disabled = $("comparte").disabled = $("ensena1").disabled = !d; $("baja").textContent = vista() === "pdf" ? "Descargar PDF" : "Descargar imagen"; todos("#hoja canvas").forEach(c => c.remove()); $("vacio").hidden = !!d;
  if (!d) { suelta(); lienzos = []; $("v1").textContent = t1; $("v2").textContent = t2; return; }
  suelta(); for (const l of lienzos) l.width = l.height = 0; // cada hoja ocupa mucha memoria: en el móvil hay que soltarla
  const rot = `Estudio para ${d.nombre}: ahorra ${ent(d.anual)} € al año y ${ent(d.mensual)} € al mes con ${d.o.compania} ${d.o.tarifa}.`;
  if (vista() === "pdf") { suelta = cuelga($("hoja"), d, rot); lienzos = todos("#hoja canvas"); } else { lienzos = [movil(d)]; lienzos[0].setAttribute("role", "img"); lienzos[0].setAttribute("aria-label", rot); $("hoja").append(lienzos[0]); }
  const av = [abierta && `Comparativa guardada el ${corta(dia())}. Si cambias algo, pasa a ser una nueva con fecha de hoy.`, V.hay() && fueraDe(V.fuera()), d.plazo.n < DIAS && `Esta tarifa vence el ${d.plazo.fecha}, así que la oferta dura menos de ${DIAS} días.`, d.aviso && `Antes de enviarlo: ${d.aviso.toLowerCase()}.`, aMano && !V.hay() && "Has cambiado a mano los precios o las condiciones de la oferta."].filter(Boolean); $("nota-est").textContent = av.join(" "); $("nota-est").hidden = !av.length;
}
const fueraDe = ({ no, sin }) => [no.length && `No ahorra${no.length > 1 ? "n" : ""} y no entra${no.length > 1 ? "n" : ""} en el estudio: ${no.join(", ")}.`, sin.length && `Sin tarifa de esa compañía, así que no entra${sin.length > 1 ? "n" : ""}: ${sin.join(", ")}. Puedes ponerle${sin.length > 1 ? "s" : ""} otra oferta.`].filter(Boolean).join(" ");
let espera; const luego = () => { clearTimeout(espera); espera = setTimeout(pinta, 180); };

// Logotipos: se recortan los márgenes y se guardan como PNG
function claro(im) {
  const c = document.createElement("canvas"); c.width = 80; c.height = 40; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, 80, 40); const p = g.getImageData(0, 0, 80, 40).data; let n = 0, s = 0, vacio = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 128) { n++; s += .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2]; } else vacio++; return n > 0 && vacio > 100 && s / n > 225;
}
async function carga(m) { const im = await imagen(LOGOS[m]); dibujos[m] = { im, claro: claro(im) }; }
async function prepara(f) {
  const u = URL.createObjectURL(f);
  try {
    const im = await imagen(u), w0 = im.naturalWidth || 900, h0 = im.naturalHeight || 450, e = 1200 / Math.max(w0, h0), k1 = f.type === "image/svg+xml" ? e : Math.min(1, e), c = document.createElement("canvas"), W = c.width = Math.max(1, Math.round(w0 * k1)), H = c.height = Math.max(1, Math.round(h0 * k1)), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H);
    const p = g.getImageData(0, 0, W, H).data, f0 = [...p.slice(0, 4)]; let a = W, b = H, x = -1, y = -1;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = (j * W + i) * 4; if (f0[3] < 10 ? p[q + 3] > 12 : Math.abs(p[q] - f0[0]) + Math.abs(p[q + 1] - f0[1]) + Math.abs(p[q + 2] - f0[2]) > 30) { if (i < a) a = i; if (i > x) x = i; if (j < b) b = j; if (j > y) y = j; } }
    if (x < 0) throw new Error("El logotipo está en blanco."); // solo se recortan márgenes transparentes o blancos
    if (f0[3] >= 10 && Math.min(f0[0], f0[1], f0[2]) < 240) { a = b = 0; x = W - 1; y = H - 1; }
    for (const max of [800, 520, 320]) { const w = x - a + 1, h = y - b + 1, r = Math.min(1, max / Math.max(w, h)), d = document.createElement("canvas"); d.width = Math.max(1, w * r); d.height = Math.max(1, h * r); d.getContext("2d").drawImage(c, a, b, w, h, 0, 0, d.width, d.height); const s = d.toDataURL("image/png"); if (s.length < 380000) return s; }
    throw new Error("El logotipo pesa demasiado. Prueba con otro archivo.");
  } finally { URL.revokeObjectURL(u); }
}
async function pide(m, o) { let r; try { r = await fetch(`/panel/${m}`, o); } catch { throw new Error("No hay conexión. Inténtalo otra vez."); } if (!r.ok || r.redirected) throw new Error((await r.json().catch(() => ({}))).error || "No se ha podido guardar. Recarga la página e inténtalo otra vez."); }
async function conLogo(fn) { const n = $("compania").value.trim(), m = marca(n); let mal = ""; try { await fn(m); } catch (x) { mal = x.message === "imagen" ? "No se puede abrir ese archivo. Usa un PNG, JPG o SVG." : x.message; } await pinta(); if (mal) { $("tlogo").textContent = mal; } }
$("logo").addEventListener("change", () => { const f = $("logo").files[0]; $("logo").value = ""; if (f) conLogo(async m => { const s = await prepara(f); await pide(`logos/${m}`, { method: "PUT", body: s }); LOGOS[m] = s; await carga(m); }); });
$("lquita").onclick = () => conLogo(async m => { await pide(`logos/${m}`, { method: "DELETE" }); delete LOGOS[m]; delete dibujos[m]; });

// Copias de los estudios hechos. Se guarda lo escrito en el formulario, no el dibujo
const campos = () => [...todos("#f input[id], #f select[id], #f textarea[id]")].filter(e => e.type !== "file");
// Lo de cada suministro y lo de todos. foto() y ponFoto() cambian el que está en el formulario
const COMUN = ["nombre", "gestor", "telefono", "nota", "sn"];
const foto = () => ({ s: neg() ? "negocio" : "hogar", k: k(), o: elegida || "", mano: aMano ? "1" : "", cambia: varia?.cambia || "", mesprecio: varia?.mesPrecio || "", hasta: hasta || "", ...Object.fromEntries(campos().filter(e => !COMUN.includes(e.id)).map(e => [e.id, e.type === "checkbox" ? (e.checked ? "1" : "") : e.value])) });
function ponFoto(c) {
  if (c.s) document.querySelector(`[name=s][value="${c.s === "negocio" ? "negocio" : "hogar"}"]`).checked = true; // las copias de antes no lo llevan en cada uno
  document.querySelector(`[name=k][value="${c.k === "gas" ? "gas" : "luz"}"]`).checked = true; for (const e of campos()) if (!COMUN.includes(e.id)) { const v = c[e.id] || ""; if (e.type === "checkbox") e.checked = v === "1"; else if (e.value !== v) e.value = v; }
  hasta = c.hasta || null; aMano = c.mano === "1"; varia = c.cambia || c.mesprecio ? { cambia: c.cambia, mesPrecio: c.mesprecio } : null; elegida = c.o || null; sola = null; tipo();
}
const comunes = () => { const { comp, fija } = V.copia(); return { s: D.negocio ? "negocio" : "hogar", k: "varios", compania: D.companias.length > 1 ? "Varias compañías" : D.o.compania, tarifa: D.o.tarifa, comp, fija: fija ? "1" : "", multi: V.mezcla() ? "1" : "", suministro, solicitud, ...Object.fromEntries(COMUN.slice(0, 4).map(i => [i, $(i).value])) }; };
async function guardaCopia() {
  if (abierta) return; // ya está guardada
  const c = { nombre: D.nombre, oferta: [D.o.compania, D.o.tarifa].filter(Boolean).join(", "), anual: D.anual, fecha: iso(new Date()), hasta: V.hay() ? V.incluidos().map(x => x.e.hasta).filter(Boolean).sort()[0] || null : hasta, campos: V.hay() ? comunes() : { s: neg() ? "negocio" : "hogar", k: k(), o: elegida || "*", mano: aMano ? "1" : "", cambia: varia?.cambia || "", mesprecio: varia?.mesPrecio || "", suministro, solicitud, ...Object.fromEntries(campos().map(e => [e.id, e.type === "checkbox" ? (e.checked ? "1" : "") : e.value])) }, ...V.hay() ? { suministros: V.copia().lista } : {} };
  // La misma comparativa descargada dos veces, en PDF y en imagen, se guarda una sola vez
  const firma = JSON.stringify(c); if (copia?.firma === firma) return; const id = crypto.randomUUID(); copia = { firma, id };
  try { await pide(`comparativas/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: firma }); sucio = false; $("copia").textContent = "Copia guardada en tu panel durante 7 días, o 30 si contrata."; }
  catch (x) { copia = null; $("copia").textContent = `El estudio está hecho, pero la copia no se ha guardado. ${x.message}`; }
}
function abre(h) {
  vacia(); sola = null; const c = h.campos; if (h.suministros) return abreVarios(h); suministro = c.suministro || ""; solicitud = c.solicitud || ""; document.querySelector(`[name=s][value="${c.s === "negocio" ? "negocio" : "hogar"}"]`).checked = true; document.querySelector(`[name=k][value="${c.k === "gas" ? "gas" : "luz"}"]`).checked = true;
  for (const e of campos()) if (typeof c[e.id] === "string") { if (e.type === "checkbox") e.checked = c[e.id] === "1"; else e.value = c[e.id]; }
  hasta = h.hasta; aMano = c.mano === "1"; abierta = h; varia = c.cambia || c.mesprecio ? { cambia: c.cambia, mesPrecio: c.mesprecio } : null;
  // Se abre con los precios que se guardaron. Si la tarifa ya no está o ha cambiado de precio, sale como «Otra oferta»
  const v = vivas().find(o => o.id === c.o), pr = o => JSON.stringify([o.potencia, o.consumo, o.fijo]); let igual = aMano; try { igual ||= v && pr(v) === pr(oferta()); } catch { } elegida = v && igual ? c.o : "*"; tipo();
}
function abreVarios(h) {
  const c = h.campos; suministro = c.suministro || ""; solicitud = c.solicitud || ""; document.querySelector(`[name=s][value="${c.s === "negocio" ? "negocio" : "hogar"}"]`).checked = true; for (const i of COMUN) if (typeof c[i] === "string") $(i).value = c[i]; abierta = h;
  // Como en los de uno: si la tarifa ya no está o ha cambiado de precio, sale como «Otra oferta», con los precios guardados
  const pr = o => JSON.stringify([o.potencia, o.consumo, o.fijo]); for (const s of h.suministros) { ponFoto(s.e); const v = vivas().find(o => o.id === s.e.o); let igual = aMano; try { igual ||= v && pr(v) === pr(oferta()); } catch { } if (elegida && !(v && igual)) s.e.o = "*"; }
  V.abre(h.suministros, c);
}
// Ofertas escritas a mano: se guardan sin ningún dato del cliente
const aviso = t => { $("tguarda").textContent = t; };
$("guarda").onclick = async () => {
  try {
    const o = oferta(); if (!o.tarifa) throw new Falta("tarifa", "Falta el nombre de la tarifa.");
    o.tipo = clase(); o.guardada = iso(new Date()); if (rl()) o.peaje = rl(); const id = `${o.tipo}-${o.peaje ? `${slug({ compania: o.peaje, tarifa: "" })}-` : ""}${slug(o)}`; await pide(`ofertas/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });
    MIAS = [...MIAS.filter(x => x.id !== id), { ...o, id }]; elegida = id; sola = null; aMano = false; hasta = null; V.repasa(); await pinta(); aviso("Oferta guardada. Ya sale en la lista.");
  } catch (x) { aviso(x.message); }
};
$("borra").onclick = async () => { const id = elegida; try { await pide(`ofertas/${id}`, { method: "DELETE" }); MIAS = MIAS.filter(o => o.id !== id); elegida = null; elige(null); elegida = null; V.ajena(); V.repasa(); await pinta(); aviso("Oferta borrada."); } catch (x) { aviso(x.message); } };

// Firma: se guarda en el panel, para tenerla en cualquier aparato. La que quedaba en este navegador se pasa una vez, y solo a quien lleva la web
let esperaFirma;
const guardaFirma = () => { clearTimeout(esperaFirma); esperaFirma = setTimeout(() => pide("firma", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ gestor: $("gestor").value, telefono: $("telefono").value }) }).catch(() => { }), 600); };
function ponFirma(f) {
  const suya = !("equipo" in document.body.dataset) && f.gestor === undefined, v = i => { if (!suya) return f[i] || ""; try { return localStorage.getItem(`ys-${i}`) || ""; } catch { return ""; } };
  for (const i of ["gestor", "telefono"]) if (!$(i).value) $(i).value = v(i).slice(0, i === "gestor" ? 40 : 20);
  if (suya && ($("gestor").value || $("telefono").value)) guardaFirma(); $("firma").open = !$("gestor").value;
}

// ---------- Pasos ----------
const bien = f => { try { f(); return true; } catch (x) { if (!(x instanceof Falta)) throw x; return x; } };
const FALTA = { 1: () => { if (!$("nombre").value.trim()) throw new Falta("nombre", neg() && !V.hay() ? "Falta el nombre del negocio." : "Falta el nombre del cliente."); }, 2: () => { if (!V.hay()) return factura(); const f = V.falta(); if (f) throw Object.assign(new Falta(f.x.i, f.x.message), { j: f.j }); }, 3: () => { if (!V.hay()) return oferta(); if (!V.incluidos().length) throw new Falta(null, "Ningún suministro ahorra con esta compañía. Prueba con otra."); }, 4: () => { throw new Falta(null, ""); } };
function marcaPasos() { todos("[data-paso]").forEach(b => { const n = +b.dataset.paso, ok = bien(FALTA[n]) === true; b.classList.toggle("ok", ok); b.firstChild.textContent = ok && n !== paso ? "✓" : n; if (n === paso) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); }); }
function irA(n, foco) {
  paso = n; for (const i of [1, 2, 3]) $(`paso${i}`).hidden = i !== n; $("fc").hidden = n !== 4; $("pie2").hidden = n === 4; $("editor").classList.toggle("con", n === 4); $("ep").hidden = true; if (n === 4) { marcaPasos(); if (foco) document.querySelector(".pasos").scrollIntoView({ block: "nearest" }); return; } $("atras").hidden = n === 1; $("sig").textContent = n === 3 ? "Contratar" : "Siguiente"; $("sig").classList.toggle("ens", n === 3); marcaPasos();
  if (foco) { document.querySelector(".pasos").scrollIntoView({ block: "nearest" }); $(`paso${n}`).querySelector("input:not([type=radio],[type=checkbox]),input:checked")?.focus({ preventScroll: true }); }
}
const verEstudio = () => document.querySelector(".ver").scrollIntoView({ behavior: "smooth" });
// ---------- Contratar ----------
// Necesita el estudio entero, con ahorro: la autorización que firma el cliente nombra esa oferta
let clave = 0, contacto = {};
const tarifaDe = () => { const l = vivas().find(x => x.id === elegida); return { ambito: neg() ? "negocio" : "hogar", energia: k(), peaje: k() === "gas" ? l?.peaje || rl() || "" : neg() ? PEAJE[$("peaje").value] : "", mano: aMano || !l || !!l.guardada, mesPrecio: varia?.mesPrecio || "", datos: oferta() }; };
async function contratar() {
  const mal = [1, 2, 3].find(n => bien(FALTA[n]) !== true), no = (n, t) => { irA(n, true); $("ep").textContent = t; $("ep").hidden = false; };
  if (mal) return no(mal, bien(FALTA[mal]).message);
  await pinta(); if (!D) return no(3, "Con esta oferta no ahorra. Elige otra para contratar.");
  if (/\bde ejemplo$/i.test(D.nombre)) return no(1, "Es el estudio de ejemplo. Pon el nombre del cliente para contratar.");
  let e; try { e = await fetch("/api/estado").then(r => r.json()); } catch { return no(3, "No hay conexión. Inténtalo otra vez."); }
  if (!["prueba", "real"].includes(e.modo)) return no(3, "Los contratos están cerrados ahora mismo.");
  const potencia = () => $("p1").value && !seis() && Math.max(num("p1"), num("p2")) > 10 ? "mas10" : "hasta10", vaSola = t => !t.mano && e.crm.includes([t.ambito, t.energia, t.peaje, slug(t.datos)].join("|")), d = D;
  const l = V.hay() && V.cada(s => ({ nombre: s.nombre, tarifa: tarifaDe(), potencia: potencia(), anual: { antes: s.d.total * 365 / s.d.dias, despues: s.d.total * 365 / s.d.dias - s.d.anual } })), t = !l && tarifaDe(), pot = !l && potencia(), solos = l ? l.filter(s => vaSola(s.tarifa)).length : 0;
  abreContrato($("fc"), { clave, estudio: abierta?.id || copia?.id || "", negocio: d.negocio, casa: !!l && l.some(s => s.tarifa.ambito === "hogar"), nombre: d.nombre, oferta: l ? ofertasDe(l.map(s => ({ nombre: s.nombre, ...s.tarifa.datos, tarifa: s.tarifa.datos.tarifa || "sin nombre" }))) : `${d.o.compania}, ${d.o.tarifa || "sin nombre"}`, ...l ? { suministros: l.map(s => ({ nombre: s.nombre, oferta: `${s.tarifa.datos.compania}, ${s.tarifa.datos.tarifa}${vaSola(s.tarifa) ? "" : ". Se tramita a mano"}` })), solos } : {}, prueba: e.modo === "prueba", auto: l ? solos > 0 : vaSola(t), contacto: { nombre: d.nombre, ...contacto },
    datos: () => l ? { suministros: l } : ({ tarifa: t, potencia: pot, anual: { antes: d.total * 365 / factura().dias, despues: d.total * 365 / factura().dias - d.anual } }),
    guarda: async () => { await guardaCopia(); const id = abierta?.id || copia?.id; if (!id) throw new Error("No se ha podido guardar el estudio. Inténtalo otra vez."); return id; }, atras: () => irA(3, true), hecho: id => { solicitud = id; if (abierta) abierta.campos.solicitud = id; sucio = false; }, nuevo: () => empieza() });
  irA(4, true);
}
todos("[data-paso]").forEach(b => b.onclick = () => +b.dataset.paso === 4 ? contratar() : irA(+b.dataset.paso, true));
$("atras").onclick = () => irA(paso - 1, true); $("tira2").onclick = verEstudio;
$("ensena1").onclick = $("ensena2").onclick = () => { if (D) ensena(D); };
$("sig").onclick = () => { const x = bien(FALTA[paso]); if (x !== true) { if (x.j != null) { V.va(x.j); pinta(); } $("ep").textContent = x.message; $("ep").hidden = false; if (x.i) $(x.i).focus(); return; } if (paso === 3) contratar(); else irA(paso + 1, true); };
$("f").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input:not([type=radio],[type=checkbox])")) $("sig").click(); });

// ---------- Portada: estudios guardados ----------
let HAY = null, vuelta = 0, seguro = 0, tab = "lista";
const FILTROS = { q: "fq", k: "fk", s: "fs", r: "fr", de: "fde", orden: "forden" }, dinero = n => `${ent(n)} €`;
const trae = async u => { let r; try { r = await fetch(`/panel/${u}`); } catch { throw new Error("No hay conexión. Inténtalo otra vez."); } const d = await r.json().catch(() => null); if (!r.ok || r.redirected || !d) throw new Error(d?.error || "No se ha podido cargar. Recarga la página."); return d; };
async function busca(mas) {
  const yo = ++vuelta, q = new URLSearchParams(Object.entries(FILTROS).map(([k, i]) => [k, $(i).value]).filter(([, v]) => v)); if (mas) q.set("p", HAY.p + 1);
  try { const d = await trae(`comparativas?${q}`); if (yo !== vuelta) return; if (mas) { const ya = new Set(HAY.lista.map(x => x.id)); d.lista = [...HAY.lista, ...d.lista.filter(x => !ya.has(x.id))]; } HAY = d; dibuja(); }
  catch (x) { if (yo === vuelta) $("cuantos").textContent = x.message; }
}
const RES = { pendiente: "¿Contrató?", firma: "Enviado a firma", contratado: "Contratado", perdido: "Perdido", excluido: "No cuenta" };
function tarjeta(h) {
  const m = marca(h.compania), d = dibujos[m], fin = new Date(`${h.fecha}T12:00:00`); fin.setDate(fin.getDate() + DIAS); const f = h.hasta && h.hasta < iso(fin) ? new Date(`${h.hasta}T12:00:00`) : fin, viva = iso(f) >= iso(new Date());
  return `<li class="tj ${h.resultado || ""}"><div class="a"><i class="${d?.claro ? "os" : ""}">${d ? `<img alt="${esc(h.compania)}" src="${LOGOS[m]}">` : esc(h.compania)}</i><span>${h.n ? `<span class="et">${h.n} ${h.n === 1 ? "suministro" : "suministros"}</span>` : `<span class="et ${h.k}">${h.k === "gas" ? "Gas" : "Luz"}</span>`} ${h.s === "negocio" ? `<span class="et">Negocio</span>` : ""}${h.espera ? ` <span class="et luz">Esperando firma</span>` : ""}</span></div>
<div><h3>${esc(h.nombre)}</h3><p>${esc(h.tarifa || h.oferta)}${h.de ? `<br><b>${esc(h.de)}</b>` : ""}</p></div><div class="ahr">${dinero(h.anual)} <small>menos al año</small></div>
<p class="fe">${["firma", "contratado", "perdido", "excluido"].includes(h.resultado) ? "" : viva ? `Oferta válida hasta el <b>${corta(f)}</b><br>` : `<b class="no">La oferta venció el ${corta(f)}</b><br>`}Se borra el ${corta(new Date(h.caduca))}</p>
<div class="bs"><button type="button" class="p" data-abre="${h.id}" aria-label="Abrir el de ${esc(h.nombre)}">Abrir</button>${h.resultado ? `<select data-marca="${h.id}" aria-label="En qué acabó el de ${esc(h.nombre)}">${Object.entries(RES).map(([v, t]) => `<option value="${v}"${v === h.resultado ? " selected" : ""}>${t}</option>`).join("")}</select>` : `<span class="s" style="align-self:center">No suma en las cifras</span>`}<button type="button" class="lk" data-dupla="${h.id}" aria-label="Duplicar el de ${esc(h.nombre)}">Duplicar</button><button type="button" class="lk" style="justify-self:end" data-quita="${h.id}" aria-label="Borrar el de ${esc(h.nombre)}">Borrar</button></div></li>`;
}
function dibuja() {
  const { resumen: r, gente, n, lista } = HAY, filtra = ["q", "k", "s", "r", "de"].some(k => $(FILTROS[k]).value); $("cif").hidden = !r.n; $("n1").textContent = nf(r.n, 0); $("n2").textContent = dinero(r.media); $("n3").textContent = nf(r.contratados, 0); $("n4").textContent = nf(r.firma, 0);
  $("lde").hidden = !gente.length; $("fil").classList.toggle("solo", !gente.length); $("teq").textContent = gente.length ? "Mi equipo" : "Cómo voy"; const v = $("fde").value; $("fde").innerHTML = gente.map(([a, b]) => `<option value="${esc(a)}">${esc(b)}</option>`).join(""); $("fde").value = gente.some(g => g[0] === v) ? v : "";
  $("fil").hidden = !r.n; $("cuantos").innerHTML = r.n ? `<span>${n === 1 ? "1 estudio" : `${nf(n, 0)} estudios`}</span>${filtra ? `<button type="button" id="limpia">Quitar filtros</button>` : ""}` : "";
  $("tarj").innerHTML = lista.map(tarjeta).join(""); $("nada").hidden = !!lista.length; $("nad1").textContent = r.n ? "Ninguno coincide" : "Todavía no hay estudios"; $("nad2").textContent = r.n ? "Prueba con otra palabra o quita algún filtro." : "Pulsa «Nuevo estudio» y en un minuto lo tienes."; $("masw").hidden = HAY.p >= HAY.paginas;
}
let esperaBusca; $("fq").addEventListener("input", () => { clearTimeout(esperaBusca); esperaBusca = setTimeout(busca, 250); });
$("fil").addEventListener("change", e => { if (e.target.id !== "fq") busca(); }); $("fil").addEventListener("submit", e => { e.preventDefault(); clearTimeout(esperaBusca); busca(); }); $("mas").onclick = () => busca(true);
$("cuantos").addEventListener("click", e => { if (e.target.id !== "limpia") return; for (const k of ["q", "k", "s", "r", "de"]) $(FILTROS[k]).value = ""; busca(); });
const falla = x => { $("cuantos").textContent = x.message; $("cuantos").scrollIntoView({ block: "center" }); };
$("tarj").addEventListener("change", async e => { const id = e.target.dataset.marca, r = e.target.value; if (!id) return; try { await pide(`comparativas/${id}/resultado`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ r }) }); await busca(); if (r === "contratado") window.celebra?.(); } catch (x) { await busca(); falla(x); } });
$("tarj").addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const { abre: a, dupla, quita } = b.dataset;
  if (quita && !b.classList.contains("seg2")) { b.classList.add("seg2"); b.textContent = "Sí, borrar"; clearTimeout(seguro); seguro = setTimeout(() => { b.classList.remove("seg2"); b.textContent = "Borrar"; }, 4000); return; }
  b.disabled = true;
  try {
    if (quita) { await pide(`comparativas/${quita}`, { method: "DELETE" }); if (copia?.id === quita) copia = null; if (abierta?.id === quita) vacia(); return await busca(); }
    const h = await trae(`comparativas/${a || dupla}`); await listo; abre(h);
    if (dupla && h.suministros) { abierta = null; solicitud = ""; suministro = crypto.randomUUID().slice(0, 8); $("deson").textContent = `Copia del estudio de ${h.nombre}, con sus ${h.suministros.length} suministros. Cambia lo que necesites.`; $("deson").hidden = false; }
    else if (dupla) { // el mismo cliente y la misma oferta, para otro suministro: cuenta aparte
      abierta = null; solicitud = ""; suministro = crypto.randomUUID().slice(0, 8); for (const i of CLIENTE) if (!["nombre", "nota"].includes(i)) $(i).value = ""; $("rl").value = ""; $("uno").checked = false; tipo(); $("deson").textContent = `Copia del estudio de ${h.nombre}. Pon la factura del otro suministro.`; $("deson").hidden = false;
    } else $("tit").textContent = h.nombre;
    muestra(dupla ? 2 : 3);
  } catch (x) { b.disabled = false; falla(x); }
});

// ---------- Portada: cómo va cada uno ----------
async function equipo() {
  try {
    const d = await trae(`rendimiento?dias=${$("edias").value}`), t = d.total, celdas = f => [nf(f.estudios, 0), nf(f.clientes, 0), nf(f.contratados, 0), nf(f.firma, 0), nf(f.pendientes, 0), f.estudios ? dinero(f.media) : ""].map((v, i) => `<td>${v}${i === 2 ? `<span class="ba"><u style="width:${f.clientes ? f.contratados / f.clientes * 100 : 0}%"></u></span>` : ""}</td>`).join("");
    $("eqt").textContent = d.filas.length ? "Cómo va cada uno" : "Cómo voy";
    $("rk").innerHTML = `<table><thead><tr><th scope="col">${d.filas.length ? "Persona" : ""}</th><th scope="col">Estudios</th><th scope="col">Clientes</th><th scope="col">Contratados</th><th scope="col">En firma</th><th scope="col">Sin marcar</th><th scope="col">Ahorro medio al año</th></tr></thead><tbody>${d.filas.map(f => `<tr><th scope="row" style="padding-left:${f.nivel * 24}px"><button type="button" class="lk" data-de="${esc(f.id)}">${esc(f.nombre)}</button>${f.conGente ? `<br><span class="s">con su gente</span>` : ""}</th>${celdas(f)}</tr>`).join("")}</tbody><tfoot><tr><th scope="row">${d.filas.length ? "Todos" : "Tú"}</th>${celdas(t)}</tr></tfoot></table>`;
    $("eqn").innerHTML = `${d.filas.length ? "Pulsa un nombre para ver sus estudios. " : ""}La barra es la parte de clientes que ha contratado. Las cifras se conservan aunque los estudios se borren, y los que ya se borraron se pueden seguir marcando <a href="/panel/analisis/marcar">aquí</a>.`;
  } catch (x) { $("rk").textContent = x.message; }
}
function pestana(t) { tab = t; $("lis").hidden = t !== "lista"; $("eq").hidden = t !== "eq"; todos("[data-tab]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === t)); if (t === "eq") equipo(); }
$("tabs").onclick = e => { const t = e.target.dataset.tab; if (t) pestana(t); }; $("edias").onchange = equipo;
$("rk").onclick = e => { const de = e.target.dataset.de; if (!de) return; $("fde").value = de; pestana("lista"); busca(); };

// ---------- Ir de la portada al estudio y volver ----------
// La dirección solo dice dónde se está: así funciona el botón Atrás y no se pierde lo escrito
const muestra = n => { irA(n); if (location.hash === "#estudio") ruta(); else location.hash = "estudio"; pinta(); };
const empieza = () => { vacia(); muestra(1); $("nombre").focus(); };
async function desdeSolicitud(id) {
  history.replaceState(null, "", "#estudio");
  try {
    const s = await trae(`${id}/para-estudio`); await listo; vacia(); document.querySelector(`[name=s][value="${s.s}"]`).checked = true; document.querySelector(`[name=k][value="${s.k}"]`).checked = true; const p = Object.entries(PEAJE).find(([, v]) => v === s.peaje)?.[0]; if (p) $("peaje").value = p; if (/^RL\.[1-5]$/.test(s.peaje)) $("rl").value = s.peaje;
    tipo(); solicitud = s.id; contacto = s.contacto || {}; $("nombre").value = s.nombre.slice(0, 60); const c = s.consumo;
    if (c) { for (const i of ["p1", "p2", "c1", "c2", "c3", "kwh", "dias", "total"]) if (c[i]) pon(i, c[i]); if (c.uno) { $("uno").checked = true; pon("c1", c.c1); $("c2").value = $("c3").value = ""; tipo(); } if (c.peaje) $("rl").value = c.peaje; }
    const o = s.tarifa && vivas().find(x => slug(x) === slug(s.tarifa)); if (o) elige(o.id); sucio = true;
    $("deson").innerHTML = `Con los datos que dejó en su solicitud. <a href="/panel/${esc(s.id)}" target="_blank">Ver la solicitud${c ? "" : " y su factura"}</a>`; $("deson").hidden = false; muestra(c ? 3 : s.nombre ? 2 : 1);
  } catch (x) { vacia(); muestra(1); $("deson").textContent = x.message; $("deson").hidden = false; }
}
function ruta() {
  const h = location.hash.slice(1), sol = /^solicitud=([0-9a-f-]{36})$/.exec(h), uno = /^abre=([0-9a-f-]{36})$/.exec(h), ed = h === "estudio" || h === "nuevo" || !!sol; $("portada").hidden = ed; $("editor").hidden = !ed; scrollTo(0, 0);
  if (sol) return desdeSolicitud(sol[1]);
  if (uno) { history.replaceState(null, "", location.pathname); trae(`comparativas/${uno[1]}`).then(async x => { await listo; abre(x); $("tit").textContent = x.nombre; muestra(3); }).catch(falla); } // desde Clientes
  if (h === "nuevo") { history.replaceState(null, "", "#estudio"); return empieza(); }
  if (ed) return irA(paso === 4 ? 3 : paso);
  if (h === "equipo") { tab = "eq"; history.replaceState(null, "", location.pathname); }
  if (h === "sin-marcar") { $("fr").value = "pendiente"; $("forden").value = "borra"; history.replaceState(null, "", location.pathname); }
  $("medias").hidden = !(sucio && $("nombre").value.trim()); $("tmedias").textContent = `Tienes a medias el estudio de ${$("nombre").value.trim()}.`; pestana(tab); busca();
}
addEventListener("hashchange", ruta); $("nuevo").onclick = empieza; $("sigue").onclick = () => muestra(paso === 4 ? 3 : paso); $("volver").onclick = () => { location.hash = ""; };

// Archivos
function archivo() {
  const n = `Estudio de ahorro - ${D.nombre.replace(/[\\/:*?"<>|]/g, " ")}`;
  if (vista() === "pdf") return new File([pdf(D.varios ? hojas(D) : lienzos, n, D.telefono)], `${n}.pdf`, { type: "application/pdf" });
  return new File([bytes(lienzos[0], "image/png")], `${n}.png`, { type: "image/png" });
}
$("baja").onclick = () => { const f = archivo(); if (window.guardaEnIphone) { guardaCopia(); return window.guardaEnIphone(f); } const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); guardaCopia(); };
$("comparte").onclick = async () => { const f = archivo(); guardaCopia(); try { await navigator.share({ files: [f] }); } catch (x) { if (x.name !== "AbortError") { $("e").textContent = "Tu navegador no deja compartirlo desde aquí. Descárgalo y adjúntalo."; $("e").hidden = false; } } };
try { $("comparte").hidden = !navigator.canShare?.({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] }); } catch { }

$("f").addEventListener("input", e => {
  if (e.target.id !== "gestor" && e.target.id !== "telefono" && e.target.id !== "logo") { abierta = null; sucio = true; $("tit").textContent = "Nuevo estudio"; } $("ep").hidden = true;
  if (["tp", "tm", "q"].includes(e.target.name) || ["logo", "peaje", "rl"].includes(e.target.id)) return;
  if (e.target.closest("#ajuste")) { V.propia(); aMano = elegida !== "*"; elegida ??= "*"; }
  if (e.target.id === "gestor" || e.target.id === "telefono") guardaFirma();
  luego();
});
// Hogar y Negocio pueden llevar varios suministros, todos de lo mismo. En Multipunto, cada uno elige el suyo entre todos los tipos de luz y gas
function tipoElegido({ name, value }) {
  const [s, v] = name === "tm" ? value.split("-") : [name === "q" ? value : "", name === "tp" ? value : ""], marcado = (n, x) => { document.querySelector(`[name=${n}][value=${x}]`).checked = true; };
  if (s) marcado("s", s); if (v) { marcado("k", v === "gas" ? "gas" : "luz"); $("peaje").value = v === "gas" ? "2" : v; }
}
function quienElegido(v) { // devuelve si hay que vaciar la factura
  if (v === "varios") { V.mezclar(); tipo(); return false; }
  if (V.cuantos() > 1) {
    if (V.todosDe(v === "hogar")) { V.separa(); tipo(); return false; }
    tipo(); $("ntp").textContent = `Este estudio tiene suministros que no son de ${v}. Elige Multipunto o quítalos en el paso Factura.`; $("ntp").hidden = false; return null;
  }
  V.vacia(); return true;
}
$("f").addEventListener("change", e => { if (["tp", "tm", "q"].includes(e.target.name)) { if (e.target.name === "q") { const q = quienElegido(e.target.value); if (!q) { if (q === false) { tocado(); pinta(); } return; } } tipoElegido(e.target); $("rl").value = ""; elegida = null; elige(null); elegida = null; for (const i of ["ipot", "icon", "total", "dias"]) $(i).value = ""; $("ajuste").open = false; V.ajena(); tipo(); pinta(); } if (e.target.id === "rl") pinta(); });
$("f").addEventListener("submit", e => e.preventDefault());
$("uno").addEventListener("change", () => { const v = ["c1", "c2", "c3"].map(num); if ($("uno").checked && v.some(x => x > 0) && !v.some(Number.isNaN)) pon("c1", +v.reduce((a, b) => a + (b || 0), 0).toFixed(2)); else if ($("c2").value || $("c3").value) $("c1").value = ""; tipo(); luego(); });
todos("[name=v]").forEach(r => r.addEventListener("change", pinta));
const CLIENTE = ["nombre", "p1", "p2", "c1", "c2", "c3", "kwh", "dias", "total", "ipot", "icon", "nota", "exc", "rea", "cont", ...SEIS.flatMap(i => [`kw${i}`, `kh${i}`])];
const vacia = () => { olvidaContrato(); lista.limpia(); sola = null; V.vacia(); clave++; contacto = {}; abierta = null; copia = null; sucio = false; suministro = ""; solicitud = ""; $("copia").textContent = ""; $("deson").hidden = true; $("tit").textContent = "Nuevo estudio"; $("pro").checked = false; $("rl").value = ""; for (const i of CLIENTE) $(i).value = ""; $("uno").checked = false; elegida = null; elige(null); elegida = null; $("ajuste").open = false; tipo(); };
$("ej").onclick = () => { vacia(); const v = seis() ? { nombre: "Restaurante de ejemplo", kw1: "20", kw2: "20", kw3: "20", kw4: "20", kw5: "20", kw6: "25", kh1: "980", kh2: "1240", kh6: "1130", dias: "31", total: "940,50", exc: "18,40", rea: "0", cont: "12,30" }
  : k() === "luz" ? { nombre: "Cliente de ejemplo", p1: "4,6", p2: "4,6", c1: "80", c2: "65", c3: "115", dias: "30", total: "94,60" } : { nombre: neg() ? "Negocio de ejemplo" : "Cliente de ejemplo", kwh: neg() ? "6000" : "900", dias: "60", total: neg() ? "610,00" : "119,50" }; for (const i in v) $(i).value = v[i]; pinta(); irA(3); };

// ---------- Varios suministros ----------
const V = creaVarios({ foto, pon: ponFoto, opciones, elige, reune, logo: logoDe, quieto: () => !!abierta, pinta, toca: () => tocado(), paso: (n, j) => { V.va(j); irA(n, true); pinta(); },
  casa: () => !neg(), tipo: () => k() === "gas" ? `Gas${rl() ? ` ${rl()}` : ""}` : neg() ? `Luz ${PEAJE[$("peaje").value]}` : "Luz", malFactura: () => { const x = bien(factura); return x === true ? null : x; },
  // Otro igual: se quedan la potencia, el contador y los días. Uno nuevo empieza en blanco
  limpia: igual => { for (const i of CLIENTE) if (!["nombre", "nota"].includes(i) && !(igual && /^(kw\d|p[12]|cont|dias)$/.test(i))) $(i).value = ""; $("uno").checked = false; $("pro").checked &&= igual; if (!igual) $("rl").value = ""; elegida = null; elige(null); elegida = null; aMano = false; $("ajuste").open = false; tipo(); } }, Falta);

const listo = (async () => {
  const [marcaV, cerdito, t, pr, l, m, fi] = await Promise.all([imagen("/marca-verde.svg"), imagen("/cerdito.svg"), fetch("/tarifas.json", { cache: "no-cache" }).then(r => r.json()), fetch("/panel/precios").then(r => r.json()), fetch("/panel/logos").then(r => r.json()), fetch("/panel/ofertas").then(r => r.json()), fetch("/panel/firma").then(r => r.json()), medios(), fetch("/panel/comisiones").then(r => r.json()).then(d => { COM = d.lista || {}; }).catch(() => { })]); // sin comisiones, el estudio funciona igual
  fijas = { marca: marcaV, cerdito }; T = reparte(t, pr); LOGOS = l; MIAS = m; ponFirma(fi); await Promise.all(Object.keys(LOGOS).map(m => carga(m).catch(() => delete LOGOS[m])));
})();
tipo(); ruta(); listo.then(() => { if (HAY) dibuja(); return pinta(); }, () => { $("v1").textContent = "No se han podido cargar los precios"; $("v2").textContent = "Recarga la página."; });
