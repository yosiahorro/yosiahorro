// Varios suministros en un mismo estudio: la lista, la compañía para todos y la suma. Cada suministro guarda su copia del formulario;
// el que está abierto es el que se ve en los pasos 2 y 3, así que el resto del estudio trabaja siempre con uno solo.
import { ent, nf } from "./dibujo.js";

export const TOPE = 50;
const varios = (n, uno, mas) => `${nf(n, 0)} ${n === 1 ? uno : mas}`, y = l => l.length > 1 ? `${l.slice(0, -1).join(", ")} y ${l.at(-1)}` : l[0] || "";
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`), $ = i => document.getElementById(i);

// h: lo que presta estudio.js. foto() y pon(e): lo escrito del suministro abierto. limpia(): lo deja en blanco. malFactura(): qué falta, o null.
// opciones(): sus tarifas, [{ o, id, ah }]. elige(id). reune(): su estudio. tipo(): «Luz 3.0TD». quieto(): estudio guardado, no se cambia nada. pinta(). logo(compañía)
export function creaVarios(h, Falta) {
  let L = [], i = 0, comp = "", fija = false, mezcla = false, todo = false, quedoQuieto = false, cias = [];
  const hay = () => L.length > 0, act = () => L[i];
  const libre = (n, k = L.length + 1) => { while (L.some(s => s.nombre === `${n} ${k}`)) k++; return `${n} ${k}`; };
  // Si hay de hogar y de negocio, se dice de cuál es cada uno
  const tipoDe = s => new Set(L.map(x => x.casa)).size < 2 ? s.tipo : s.casa ? s.tipo.replace(/^(Luz|Gas)/, "$1 de hogar") : s.tipo.replace("Luz 2.0TD", "Luz de negocio 2.0TD").replace(/^Gas/, "Gas de empresa");
  const estado = s => s.fuera ? "fuera" : s.falta ? "falta" : s.d ? s.d.anual >= 1 ? "si" : "no" : "sin";

  // ---------- Cuentas ----------
  function mide(s) { // con s puesto en el formulario
    s.tipo = h.tipo(); s.casa = h.casa(); s.falta = h.malFactura(); s.cand = new Map();
    for (const x of h.opciones()) if (x.ah != null && !(s.cand.get(x.o.compania)?.ah >= x.ah)) s.cand.set(x.o.compania, x);
    if (!s.propia && !h.quieto()) h.elige(s.cand.get(comp)?.id ?? null);
    s.d = null; if (!s.falta) try { s.d = h.reune(); } catch (x) { if (!(x instanceof Falta)) throw x; s.mal = x; }
    s.e = h.foto();
  }
  function recorre() { act().e = h.foto(); for (const s of L) { h.pon(s.e); mide(s); } h.pon(act().e); }
  function ordena() { // lo que ahorra cada compañía en los suministros que no llevan una oferta propia
    const m = new Map(); for (const s of L) if (!s.fuera && !s.falta && !s.propia) for (const [n, x] of s.cand) { const a = m.get(n) || { n, total: 0, cuantos: 0 }; if (x.ah >= 1) { a.total += Math.round(x.ah); a.cuantos++; } m.set(n, a); }
    cias = [...m.values()].sort((a, b) => b.total - a.total); if (comp && fija && !m.has(comp)) cias.push({ n: comp, total: 0, cuantos: 0 });
    const antes = comp; if (!fija && !h.quieto() && cias[0]) comp = cias[0].n; return comp !== antes;
  }
  function calcula() {
    if (quedoQuieto && !h.quieto()) todo = true; quedoQuieto = h.quieto(); // se ha tocado uno guardado: los demás pasan a los precios de hoy
    const foco = document.activeElement, sel = foco?.selectionStart; let mueve = false;
    if (todo) { recorre(); mueve = true; } else mide(act()); todo = false; if (ordena()) { recorre(); ordena(); mueve = true; }
    if (mueve && sel != null) try { foco.setSelectionRange(sel, foco.selectionEnd); foco.selectionStart = foco.selectionEnd = sel; } catch { }
  }

  // El estudio de todos. Solo entran los que ahorran, y cada importe al año va redondeado al euro para que la suma cuadre a la vista
  function total() {
    const falta = L.filter(s => estado(s) === "falta"); if (falta.length) throw new Falta(falta.includes(act()) ? falta.find(s => s === act()).falta.i : null, falta.length > 3 ? `Faltan los datos de ${falta.length} suministros.` : falta.length > 1 ? `Faltan datos de ${y(falta.map(s => s.nombre))}.` : `${falta[0].nombre}: ${falta[0].falta.message[0].toLowerCase()}${falta[0].falta.message.slice(1)}`);
    const l = L.filter(s => estado(s) === "si"), q = L.filter(s => ["no", "sin"].includes(estado(s))); if (!l.length) return { anual: 0 };
    const nota = l[0].d.nota, V = l.map(s => { const hoy = Math.round(s.d.total * 365 / s.d.dias), anual = Math.round(s.d.anual); return { ...s.d, sum: s.nombre, tipo: tipoDe(s), hoy, anual, nueva: hoy - anual }; }), suma = f => V.reduce((a, x) => a + f(x), 0), a = V[0], unos = f => [...new Set(V.map(f))];
    const companias = unos(x => x.o.compania), tarifas = unos(x => x.o.tarifa), n = V.length, anual = suma(x => x.anual), hoy = suma(x => x.hoy), una = companias.length === 1;
    const tipos = unos(x => x.tipo.replace(/ RL\.\d$/, "")).map(t => { const g = V.filter(x => x.tipo.startsWith(t)); return { n: t, sub: varios(g.length, "suministro", "suministros"), cuantos: g.length, hoy: g.reduce((s, x) => s + x.hoy, 0), nueva: g.reduce((s, x) => s + x.nueva, 0) }; }).sort((p, r) => r.hoy - p.hoy);
    const vs = V.filter(x => x.variable), variable = vs[0]?.variable || false, pz = V.map(x => x.plazo).sort((p, r) => p.n - r.n)[0], per = unos(x => x.o.permanencia), dur = unos(x => x.o.duracion).sort((p, r) => p - r), fac = unos(x => x.o.factura), segun = "Según el suministro";
    const condiciones = [per.length > 1 ? ["Permanencia", `Hasta ${nf(Math.max(...per), 0)} meses`, segun] : ["Permanencia", per[0] ? `${nf(per[0], 0)} meses` : "Ninguna", per[0] ? "" : "Te vas cuando quieras"], ["Tipo de factura", fac.length > 1 ? "Según la tarifa" : fac[0], ""],
      vs.length === n ? ["Tipo de precio", "Variable", variable.cada ? "Cambia cada mes" : "Puede subir o bajar"] : vs.length ? ["Tipo de precio", "Fijo y variable", segun] : dur.length > 1 ? ["Precio fijo", `De ${nf(dur[0], 0)} a ${nf(dur.at(-1), 0)} meses`, segun] : ["Precio fijo", `${nf(dur[0], 0)} meses`, "Mismo precio de la energía"], ["Duración de la oferta", pz.corto, `Hasta el ${pz.fecha}`]];
    const negocio = V.some(x => x.negocio), imp = negocio ? "IVA y demás impuestos" : "Impuestos";
    const quedan = q.length ? `${q.length === 1 ? "Se queda como está, porque hoy no ahorraría" : "Se quedan como están, porque hoy no ahorrarían"}: ${q.length > 6 ? varios(q.length, "suministro", "suministros") : y(q.map(s => s.nombre))}.` : "";
    const filas = n > 6 ? tipos : V.map(x => ({ n: x.sum, sub: `${x.tipo}. ${una ? x.o.tarifa : x.o.compania}`, hoy: x.hoy, nueva: x.nueva }));
    // Cada uno lleva su hoja de cuentas, con lo que solo le toca a él
    V.forEach((x, j) => Object.assign(x, { para: x.nombre, nombre: x.sum, hoja: `Suministro ${j + 1} de ${n}`, hoy: x.hoy_,
      que: `${x.tipo}, con ${x.o.compania} ${x.o.tarifa}. ${x.o.permanencia ? `Permanencia de ${varios(x.o.permanencia, "mes", "meses")}` : "Sin permanencia"}${x.variable ? "" : ` y precio fijo durante ${varios(x.o.duracion, "mes", "meses")}`}.`,
      letra: [x.variable ? `Precios de ${x.variable.largo}, sin impuestos, que ${x.variable.cada ? "cambian cada mes" : "pueden cambiar"}: el ahorro no está garantizado.` : "Precios sin impuestos; los impuestos van en sus líneas.", x.rebaja && "El descuento en la potencia es solo el primer año.", x.estimado && "Reparto de horas estimado.", /^Gas/.test(x.tipo) ? "Ahorro estimado si gastas lo mismo todo el año; con una factura de invierno, será menor." : /[36]\.\dTD/.test(x.tipo) ? "Ahorro estimado con una factura: los periodos cambian según el mes." : "Ahorro estimado si gastas lo mismo todo el año.", "La suma puede variar algún céntimo."].filter(Boolean).join(" ") }));
    return { varios: V, companias, filas, quedan, condiciones,
      nombre: a.para, negocio, iva: negocio ? ", IVA incluido" : "", hoy: a.hoy_, nota, gestor: a.gestor, telefono: a.telefono, marca: a.marca, cerdito: a.cerdito, logo: una ? a.logo : null, variable, plazo: pz, aviso: unos(x => x.aviso).filter(Boolean).join(". "),
      o: { compania: una ? companias[0] : companias.length === 2 ? y(companias) : `${companias.length} compañías`, tarifa: n === 1 && tarifas[0] ? tarifas[0] : varios(n, "suministro", "suministros") }, anual, mensual: anual / 12, total: hoy, nuevo: { tot: hoy - anual },
      base: `Calculado con ${n === 1 ? "tu factura" : `tus ${n} facturas`}: ${y(tipos.map(t => `${t.cuantos} de ${t.n[0].toLowerCase()}${t.n.slice(1)}`))}.`,
      letra: variable ? `Estimado con una factura de cada suministro y precios de ${variable.largo}. ${vs.length === n ? "El precio" : "En algunos, el precio"} puede subir o bajar, y el ahorro no está garantizado. ${imp} incluidos. Válido hasta el ${pz.fecha}.` : `Ahorro estimado con una factura de cada suministro, si gastas lo mismo todo el año. ${imp} de hoy incluidos. Después del ${pz.fecha}, este estudio se vuelve a calcular con los precios de ese día.`,
      letraCorta: `${variable ? `Estimado con precios de ${variable.largo}, que pueden cambiar` : "Importes al año, estimados si gastas lo mismo todo el año"}. ${imp} incluidos.` };
  }
  const fuera = () => ({ no: L.filter(s => estado(s) === "no").map(s => s.nombre), sin: L.filter(s => estado(s) === "sin").map(s => s.nombre) });

  // ---------- Lista ----------
  const DICE = { falta: () => "Faltan datos", fuera: () => "Lo has dejado fuera", sin: s => s.propia || !comp ? "Sin oferta" : `${comp} no tiene tarifa`, no: () => "No ahorra, se queda como está" };
  function fila(s, j, p) {
    const e = estado(s), o = s.d?.o, b = (a, t, c = "lk") => `<button type="button" class="${c}" data-${a}="${j}" aria-label="${t}: ${esc(s.nombre)}">${t}</button>`;
    return `<li class="${e}${j === i ? " act" : ""}"><button type="button" class="ir" data-va="${j}"${j === i ? ` aria-current="true"` : ""}><b>${esc(s.nombre)}</b><small>${esc(s.tipo ? tipoDe(s) : "")}${p === 3 && o ? `. ${esc(o.compania)} ${esc(o.tarifa)}` : ""}</small></button><em>${e === "si" ? `${ent(s.d.anual)} €<small>menos al año</small>` : `<small>${esc(DICE[e](s))}</small>`}</em><span>${p === 2 ? j === i ? b("dup", "Duplicar") + (L.length > 1 ? b("quita", "Quitar") : "") : "" : (e === "falta" ? "" : j === i ? b("cambia", "Ver ofertas") : b("cambia", "Elegir oferta")) + b("fuera", s.fuera ? "Incluir" : "Dejar fuera")}</span></li>`;
  }
  function dibuja() {
    const si = hay(); document.body.classList.toggle("varios", si); $("sum2").hidden = $("sum3").hidden = $("lsn").hidden = !si; $("t2").textContent = si ? "Sus suministros" : "Su factura"; $("t3").textContent = si ? "La oferta de cada suministro" : "¿Qué oferta le va mejor?"; $("mas1w").hidden = si;
    const zona = si ? $("tipo2") : $("tipo1"); if ($("tsum").parentElement !== zona) zona.append($("tsum")); $("tof").hidden = !si; if (!si) { $("sigsw").hidden = true; return; }
    const pon = (c, html) => { const y0 = c.scrollTop; if (c.innerHTML !== html) { const f = document.activeElement?.closest?.(`#${c.id} button`), k = f && Object.entries(f.dataset)[0]; c.innerHTML = html; if (k) c.querySelector(`[data-${k[0]}="${k[1]}"]`)?.focus(); } c.scrollTop = y0; };
    pon($("lsum2"), L.map((s, j) => fila(s, j, 2)).join("")); pon($("lsum3"), L.map((s, j) => fila(s, j, 3)).join("")); if ($("sn") !== document.activeElement) $("sn").value = act().nombre; $("masb").disabled = L.length >= TOPE; $("tact").textContent = act().nombre;
    const ah = L.filter(s => estado(s) === "si"), f = L.filter(s => estado(s) === "falta").length; for (const c of ["cu2", "cu3"]) $(c).textContent = `${varios(L.length, "suministro", "suministros")}${ah.length ? `. Ahorro de ${ah.length === L.length ? "todos" : `${ah.length}`}: ${ent(ah.reduce((s, x) => s + Math.round(x.d.anual), 0))} € al año` : ""}${f ? `. ${f === 1 ? "Falta 1 por completar" : `Faltan ${f} por completar`}` : ""}.`;
    pon($("cias"), cias.map((c, k) => `<label><input type="radio" name="cia" value="${esc(c.n)}"${c.n === comp ? " checked" : ""}><span>${h.logo(c.n)}<span><b>${esc(c.n)}</b><small>${c.cuantos ? `Ahorra en ${c.cuantos} de ${L.filter(s => !s.fuera && !s.propia).length}` : "No ahorra en ninguno"}${!k && c.total && cias.length > 1 ? `<br><span class="top">La que más ahorra</span>` : ""}</small></span>${c.cuantos ? `<em>${ent(c.total)} €<small>menos al año</small></em>` : ""}</span></label>`).join("") || `<p class="s">Completa las facturas para ver cuánto ahorra con cada compañía.</p>`);
    $("tofn").textContent = act().nombre; $("tofq").textContent = `${tipoDe(act())}. Es el ${i + 1} de ${L.length}.`; $("comun").hidden = !act().propia || !act().cand?.has(comp); $("comun").textContent = `Volver a ${comp}, como los demás`;
    const n = sigue(); $("sigsw").hidden = n < 0; if (n >= 0) $("sigs").textContent = `Siguiente suministro: ${L[n].nombre}`; $("dciat").textContent = comp ? `Compañía para todos: ${comp}` : "Compañía para todos";
  }

  // ---------- Cambios ----------
  const sigue = () => L.findIndex((s, j) => j > i && !s.fuera && !s.falta), ofertas = j => { va(j); h.pinta(); $("tof").scrollIntoView({ block: "start", behavior: "smooth" }); $("tof").focus({ preventScroll: true }); };
  function va(j) { mide(act()); i = j; h.pon(act().e); }
  const toca = () => { h.toca(); h.pinta(); };
  function anade(dup) {
    if (L.length >= TOPE) return; if (!hay()) { empieza(); } else act().e = h.foto();
    const s = dup == null ? { nombre: libre("Suministro") } : { nombre: libre(L[dup].nombre.replace(/ \d+$/, "").slice(0, 36), 2), propia: false }; if (dup != null) h.pon(L[dup].e); h.limpia(dup != null); s.e = h.foto(); L.splice(dup == null ? L.length : dup + 1, 0, s); i = L.indexOf(s); todo = true; toca(); $("sn").focus(); $("sn").select(); $("lsum2").querySelector(".act")?.scrollIntoView({ block: "nearest" });
  }
  // mezcla: Multipunto, con cualquier tipo en cada suministro. Sin ella, todos son de hogar o todos de negocio
  function empieza() { if (hay()) return; L = [{ nombre: "Suministro 1", e: h.foto() }]; i = 0; todo = true; }
  function quita(j) { const s = act(); s.e = h.foto(); L.splice(j, 1); i = Math.max(0, L.includes(s) ? L.indexOf(s) : Math.min(j, L.length - 1)); const e = act().e; if (L.length === 1 && !mezcla) L = []; h.pon(e); todo = true; toca(); }
  let seguro;
  function pulsa(e) {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, p = b.closest("#sum3") ? 3 : 2;
    if (d.va) { if (p === 2) { va(+d.va); h.pinta(); } else if (estado(L[d.va]) === "falta") h.paso(2, +d.va); else ofertas(+d.va); }
    else if (d.dup) anade(+d.dup);
    else if (d.quita) { if (!b.classList.contains("seg2")) { b.classList.add("seg2"); b.textContent = "Sí, quitar"; clearTimeout(seguro); seguro = setTimeout(() => { b.classList.remove("seg2"); b.textContent = "Quitar"; }, 4000); return; } quita(+d.quita); }
    else if (d.fuera) { const s = L[d.fuera]; s.fuera = !s.fuera; toca(); }
    else if (d.cambia) ofertas(+d.cambia);
  }
  $("sum2").addEventListener("click", pulsa); $("lsum3").addEventListener("click", pulsa); $("mas1").onclick = () => anade(); $("masb").onclick = () => anade();
  $("sn").addEventListener("input", () => { if (hay()) act().nombre = $("sn").value.trim().replace(/\s+/g, " ") || `Suministro ${i + 1}`; });
  $("cias").addEventListener("change", e => { e.stopPropagation(); comp = e.target.value; fija = true; todo = true; toca(); });
  $("comun").onclick = () => { act().propia = false; todo = true; toca(); }; $("sigs").onclick = () => { const n = sigue(); if (n >= 0) { ofertas(n); $("lsum3").children[n].scrollIntoView?.({ block: "nearest" }); $("tof").scrollIntoView({ block: "start" }); } };

  return { hay, calcula, mezcla: () => mezcla, cuantos: () => L.length,
    // A Multipunto se pasa siempre. A Hogar o a Negocio, si queda uno solo o si todos son de ahí
    mezclar: () => { mezcla = true; empieza(); }, todosDe: casa => { act().e = h.foto(); return L.every(s => (s.e.s !== "negocio") === casa); }, separa: () => { mezcla = false; },
    total, dibuja, fuera, repasa: () => { todo = true; }, vacia: () => { L = []; i = 0; comp = ""; fija = mezcla = todo = quedoQuieto = false; cias = []; },
    propia: () => { if (hay()) act().propia = true; }, ajena: () => { if (hay()) act().propia = false; },
    falta: () => { mide(act()); const j = [i, ...L.keys()].find(j => !L[j].fuera && L[j].falta) ?? -1; return j < 0 ? null : { j, x: L[j].falta }; }, va: j => { va(j); }, incluidos: () => L.filter(s => estado(s) === "si"),
    // Pasa por cada uno de los que entran, con lo suyo en el formulario
    cada: f => { act().e = h.foto(); const l = L.filter(s => estado(s) === "si").map(s => { h.pon(s.e); return f(s); }); h.pon(act().e); return l; },
    copia: () => ({ comp, fija, lista: L.map(s => ({ nombre: s.nombre, ...s.propia ? { propia: true } : {}, ...s.fuera ? { fuera: true } : {}, entra: estado(s) === "si", anual: s.d ? Math.round(s.d.anual) : 0, e: Object.fromEntries(Object.entries(s.e).filter(([, v]) => v !== "" && v != null)) })) }),
    abre: (l, c) => { L = l.map(s => ({ nombre: s.nombre, propia: !!s.propia, fuera: !!s.fuera, e: s.e })); i = 0; comp = c.comp || ""; mezcla = c.multi === "1" || new Set(l.map(s => s.e.s)).size > 1; fija = c.fija === "1"; todo = true; quedoQuieto = false; h.pon(act().e); } };
}
