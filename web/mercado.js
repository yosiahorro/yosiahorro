"use strict";
{
const $ = i => document.getElementById(i), nf = (n, d = 2) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const suma = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const f = (d, o) => new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", ...o }).format(new Date(d));
const corta = d => f(d, { day: "numeric", month: "short" }), larga = d => f(d, { weekday: "long", day: "numeric", month: "long" }), mayus = s => s[0].toUpperCase() + s.slice(1);
const hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date()), manana = suma(hoy, 1);
const NOMBRE = { luz: "Luz", gas: "Gas" }, HORA = { luz: "13:00", gas: "18:00" }, U = "€/MWh";
let D, dia, meses = 6;

const el = (t, a = {}, ...h) => { const e = t.startsWith("s:") ? document.createElementNS("http://www.w3.org/2000/svg", t.slice(2)) : document.createElement(t); for (const k in a) e.setAttribute(k, a[k]); e.append(...h); return e; };
const signo = p => Math.abs(p) < .05 ? "Igual" : `${p > 0 ? "▲" : "▼"} ${nf(Math.abs(p), 1)} %`;
const cambio = (a, b) => b > 0 ? (a / b - 1) * 100 : null; // con cero o negativos, un porcentaje engaña

function precios(k) {
  const m = D.mapa[k], h = m.get(hoy), x = m.get(manana), ult = [...m.keys()].filter(d => d < hoy).at(-1);
  const caja = (t, v, ...pie) => el("div", {}, el("span", {}, t), v, ...pie.map(p => el("small", {}, p)));
  const c = h && x ? cambio(x[1], h[1]) : null;
  $("p-" + k).replaceChildren(
    h ? caja("Hoy, " + corta(hoy), el("b", {}, nf(h[1])), U) : caja("Hoy, " + corta(hoy), el("b", { class: "no" }, "Sin dato todavía"), ult ? `El último es del ${corta(ult)}: ${nf(m.get(ult)[1])} ${U}` : ""),
    x ? caja("Mañana, " + corta(manana), el("b", {}, nf(x[1])), U + (c === null ? "" : Math.abs(c) < .05 ? ", igual que hoy" : `, ${signo(c)} frente a hoy`)) : caja("Mañana, " + corta(manana), el("b", { class: "no" }, "Aún sin publicar"), `Suele salir hacia las ${HORA[k]}`));
}

// Escala limpia: marcas redondas que cubren los datos
function escala(a, b) {
  const bruto = (b - a) / 4 || 1, e = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 5, 10].find(x => x * e >= bruto) * e, r = [];
  for (let v = Math.floor(a / paso) * paso; v < b + paso; v += paso) r.push(Math.round(v * 100) / 100);
  return r;
}

// Gráfica de líneas. series: [{c, n, v:[número|null]}]; ejeX: [[índice, texto]]; rotulo(i): título del aviso
function lineas(caja, { series, ejeX, rotulo, alto, escalon, marcas = [], nombre }) {
  const W = caja.clientWidth, H = alto, I = 40, R = W - (escalon ? 6 : 14), T = 26, B = H - 28, n = series[0].v.length, todos = series.flatMap(s => s.v).filter(v => v !== null);
  const ys = escala(Math.min(0, ...todos), Math.max(...todos)), y0 = ys[0], y1 = ys.at(-1), X = i => I + (R - I) * i / (escalon ? n : Math.max(1, n - 1)), Y = v => B - (B - T) * (v - y0) / (y1 - y0);
  const s = el("s:svg", { viewBox: `0 0 ${W} ${H}`, height: H, tabindex: 0, role: "img", "aria-label": nombre });
  for (const v of ys) s.append(el("s:line", { x1: I, x2: R, y1: Y(v), y2: Y(v), stroke: v === 0 ? "var(--field)" : "var(--line)" }), el("s:text", { x: I - 8, y: Y(v) + 4, "text-anchor": "end" }, nf(v, 0)));
  for (const [i, t] of ejeX) s.append(el("s:text", { x: X(i), y: H - 6, "text-anchor": i === 0 ? "start" : X(i) > R - 20 ? "end" : "middle" }, t));
  for (const q of series) {
    let d = "", dentro = false, ini = 0; // donde falta un dato, la línea se corta
    const tramos = [];
    q.v.forEach((v, i) => {
      if (v === null) { if (dentro) tramos.push([d, ini, i - 1]); d = ""; dentro = false; return; }
      if (!dentro) { ini = i; d = `M${X(i)} ${Y(v)}`; } else d += escalon ? `V${Y(v)}` : `L${X(i)} ${Y(v)}`;
      if (escalon) d += `H${X(i + 1)}`; dentro = true;
    });
    if (dentro) tramos.push([d, ini, n - 1]);
    for (const [p, a, b] of tramos) {
      if (escalon) s.append(el("s:path", { d: `${p}V${Y(0)}H${X(a)}Z`, fill: q.c, opacity: .12 }));
      s.append(a === b && !escalon ? el("s:circle", { cx: X(a), cy: Y(q.v[a]), r: 2, fill: q.c }) : el("s:path", { d: p, fill: "none", stroke: q.c, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    }
  }
  for (const [i, v, t, c, abajo] of marcas) {
    const x = X(i + (escalon ? .5 : 0)), ancho = t.length * 3.6;
    s.append(el("s:circle", { cx: x, cy: Y(v), r: 5, fill: c, stroke: "var(--bg)", "stroke-width": 2 }), el("s:text", { class: "f", x: Math.min(R - ancho, Math.max(I + ancho, x)), y: Y(v) + (abajo && Y(v) + 26 < B ? 21 : -11), "text-anchor": "middle" }, t));
  }
  const guia = el("s:line", { y1: T, y2: B, stroke: "var(--field)", visibility: "hidden" }), puntos = series.map(q => el("s:circle", { r: 4.5, fill: q.c, stroke: "var(--panel)", "stroke-width": 2, visibility: "hidden" })), tip = el("div", { class: "tip", "aria-live": "polite" });
  s.append(guia, ...puntos); tip.hidden = true;
  let act = n - 1;
  const ve = i => {
    act = Math.max(0, Math.min(n - 1, i)); const x = X(act + (escalon ? .5 : 0));
    guia.setAttribute("x1", x); guia.setAttribute("x2", x); guia.setAttribute("visibility", "visible");
    tip.replaceChildren(el("small", {}, rotulo(act)), ...series.map((q, j) => {
      const v = q.v[act]; puntos[j].setAttribute("visibility", v === null ? "hidden" : "visible");
      if (v !== null) { puntos[j].setAttribute("cx", x); puntos[j].setAttribute("cy", Y(v)); }
      return el("div", { style: `--c:${q.c}` }, el("i"), el("b", {}, v === null ? "Sin dato" : nf(v)), el("span", {}, q.n));
    }));
    tip.hidden = false; tip.style.transform = `translate(${x > W / 2 ? x - tip.offsetWidth - 14 : x + 14}px,${T}px)`;
  }, fuera = () => { tip.hidden = true; for (const e of [guia, ...puntos]) e.setAttribute("visibility", "hidden"); };
  const raton = e => { const x = e.clientX - s.getBoundingClientRect().left; ve(Math[escalon ? "floor" : "round"]((x - I) / (R - I) * (escalon ? n : n - 1))); };
  s.addEventListener("pointermove", raton); s.addEventListener("pointerdown", raton);
  s.addEventListener("pointerleave", fuera); s.addEventListener("blur", fuera);
  s.addEventListener("focus", () => s.matches(":focus-visible") && ve(act));
  s.addEventListener("keydown", e => { const p = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key]; if (p) { e.preventDefault(); ve(act + p); } });
  caja.replaceChildren(s, tip);
}

function horas() {
  const v = D.horas[dia], ini = Date.parse(dia) - (new Date(Date.parse(dia)).toLocaleString("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }) * 36e5);
  const hf = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), h = i => hf.format(ini + i * 9e5);
  const mn = v.indexOf(Math.min(...v)), mx = v.indexOf(Math.max(...v)), paso = $("g-dia").clientWidth < 560 ? 6 : 3, eje = [];
  v.forEach((_, i) => { const t = h(i); if (t.endsWith(":00") && +t.slice(0, 2) % paso === 0 && !eje.some(e => e[1] === t)) eje.push([i, t]); });
  $("ht").textContent = `${mayus(larga(dia))}. Lo más barato, a las ${h(mn)}. Lo más caro, a las ${h(mx)}.`;
  lineas($("g-dia"), { series: [{ c: "var(--luz)", n: U, v }], ejeX: eje, rotulo: i => `De ${h(i)} a ${h(i + 1)}`, alto: 320, escalon: true, marcas: [[mx, v[mx], nf(v[mx]), "var(--luz)"], [mn, v[mn], nf(v[mn]), "var(--luz)", true]], nombre: `Precio de la luz por cuartos de hora, ${larga(dia)}. Mínimo ${nf(v[mn])} a las ${h(mn)}, máximo ${nf(v[mx])} a las ${h(mx)}, en euros por megavatio hora.` });
}

const mesesAntes = (d, n) => { const [a, m, x] = d.split("-").map(Number), fin = new Date(Date.UTC(a, m - n, 0)).getUTCDate(); return new Date(Date.UTC(a, m - 1 - n, Math.min(x, fin))).toISOString().slice(0, 10); };
function evolucion() {
  const ult = ["luz", "gas"].some(k => D.mapa[k].has(manana)) ? manana : hoy, primero = [D.luz[0]?.[0], D.gas[0]?.[0]].filter(Boolean).sort()[0], pide = mesesAntes(hoy, meses), ini = pide > primero ? pide : primero, dias = [];
  for (let d = ini; d <= ult; d = suma(d, 1)) dias.push(d);
  const serie = k => dias.map(d => D.mapa[k].get(d)?.[1] ?? null), series = ["luz", "gas"].map(k => ({ c: `var(--${k})`, n: NOMBRE[k], v: serie(k) })), eje = [], salto = Math.ceil(dias.length / ($("g-evo").clientWidth < 560 ? 4 : 8));
  dias.forEach((d, i) => { if (meses > 1 ? d.endsWith("-01") : i % salto === 0) eje.push([i, meses > 1 ? f(d, { month: "short" }) : corta(d)]); });
  lineas($("g-evo"), { series, ejeX: eje, rotulo: i => mayus(f(dias[i], { weekday: "short", day: "numeric", month: "short" })) + (dias[i] === manana ? " (mañana)" : ""), alto: 380, nombre: `Precio diario de la luz y el gas del ${corta(ini)} al ${corta(ult)}. Los valores están en la tabla de abajo.` });
  $("datos").replaceChildren(...["luz", "gas"].flatMap(k => {
    const v = dias.filter(d => D.mapa[k].has(d)).map(d => D.mapa[k].get(d)).sort((a, b) => a[1] - b[1]);
    return v.length ? [["más barato", v[0]], ["más caro", v.at(-1)]].map(([t, x]) => el("div", { style: `--c:var(--${k})` }, el("dt", {}, `${NOMBRE[k]}, día ${t}`), el("dd", {}, el("b", {}, nf(x[1])), el("small", {}, `${U}, ${f(x[0], { weekday: "long" })} ${corta(x[0])}`)))) : [];
  }));
  $("tb").replaceChildren(...dias.toReversed().map(d => el("tr", {}, el("td", {}, corta(d)), ...["luz", "gas"].map(k => el("td", {}, D.mapa[k].has(d) ? nf(D.mapa[k].get(d)[1]) : "Sin dato")))));
}

function mensual(k) {
  const g = {};
  for (const x of D[k]) if (x[0] <= hoy) (g[x[0].slice(0, 7)] ??= []).push(x[1]);
  const este = hoy.slice(0, 7), r = Object.keys(g).sort().map(m => { const v = g[m], [a, b] = m.split("-").map(Number); return { m, n: v.length, tocan: m === este ? +hoy.slice(8) : new Date(Date.UTC(a, b, 0)).getUTCDate(), media: v.reduce((x, y) => x + y, 0) / v.length, min: Math.min(...v), max: Math.max(...v) }; });
  const seis = r.slice(-6), lo = Math.min(...seis.map(x => x.min)), top = Math.max(...seis.map(x => x.max)), pc = v => (v - lo) / (top - lo || 1) * 100;
  const filas = seis.toReversed().map(x => {
    const ant = r[r.indexOf(x) - 1], c = ant && cambio(x.media, ant.media), nota = [x.m === este ? "hasta hoy" : "", x.n < x.tocan ? `${x.n} de ${x.tocan} días` : ""].filter(Boolean).join(", ");
    const b = el("span", { class: "rango", role: "img", "aria-label": `De ${nf(x.min)} a ${nf(x.max)}` }, el("i", { style: `left:${pc(x.min)}%;width:${pc(x.max) - pc(x.min)}%` }), el("u", { style: `left:${pc(x.media)}%` }));
    return el("tr", {}, el("td", {}, mayus(f(x.m + "-01", { month: "long" })), ...(nota ? [el("small", {}, nota)] : [])), el("td", {}, el("b", {}, nf(x.media)), ...(typeof c === "number" ? [el("small", {}, signo(c))] : [])), el("td", { class: "r" }, b, el("small", {}, `${nf(x.min, 0)} a ${nf(x.max, 0)}`)));
  });
  $("m-" + k).replaceChildren(el("table", {}, el("caption", {}, `${NOMBRE[k]}, ${U}`), el("thead", {}, el("tr", {}, ...["Mes", "Media y cambio", "Mínimo y máximo"].map(t => el("th", { scope: "col" }, t)))), el("tbody", {}, ...filas)));
}

function mandos(id, ops, sel, al) {
  $(id).replaceChildren(...ops.map(([v, t, no]) => { const i = el("input", { type: "radio", name: id, value: v }); i.checked = v === sel; i.disabled = !!no; i.addEventListener("change", () => al(v)); return el("label", {}, i, el("span", {}, t)); }));
}

fetch("/api/mercado").then(r => { if (!r.ok) throw r.status; return r.json(); }).then(j => {
  D = j; D.mapa = { luz: new Map(j.luz.map(x => [x[0], x])), gas: new Map(j.gas.map(x => [x[0], x])) };
  if (!j.luz.length && !j.gas.length) throw 0;
  $("todo").hidden = false; precios("luz"); precios("gas"); mensual("luz"); mensual("gas");
  const dd = Object.keys(j.horas).sort(); dia = dd.includes(hoy) ? hoy : dd.at(-1);
  const nom = d => d === hoy ? "Hoy" : d === manana ? "Mañana" : corta(d);
  mandos("sd", [...dd.map(d => [d, nom(d)]), ...(dd.includes(manana) ? [] : [["", "Mañana", true]])], dia, v => { dia = v; horas(); });
  mandos("sp", [[1, "1 mes"], [3, "3 meses"], [6, "6 meses"]], meses, v => { meses = v; evolucion(); });
  const u = k => j[k].length ? corta(j[k].at(-1)[0]) : "ninguno";
  $("ult").textContent = `Último precio publicado: luz, ${u("luz")}; gas, ${u("gas")}. La página se actualiza sola cada día.`;
  const pinta = () => { if (dia) horas(); evolucion(); }; let an = 0;
  new ResizeObserver(() => { const w = $("g-evo").clientWidth; if (w !== an) { an = w; pinta(); } }).observe($("g-evo"));
}).catch(e => { console.error("mercado", e); $("todo").hidden = true; for (const k of ["luz", "gas"]) $("p-" + k).replaceChildren(el("p", {}, "Ahora mismo no podemos mostrar los precios. Vuelve a entrar en unos minutos.")); });
}
