// La lista de ofertas de un estudio, preparada para muchas: buscador, orden y filtros. No sabe nada del cliente ni de la factura.
// Cada oferta llega como { o, id, ah, com }: la tarifa, su clave, el ahorro al año (o null) y la comisión en € (o null, que es lo normal: solo la recibe quien lleva la web).
// La comisión solo se enseña mientras se ordena por ella. Nunca va al PDF, a la imagen ni a las copias guardadas.
import { ent, nf } from "./dibujo.js";
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`), llano = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const DE = 8, MAS = 24, NADA = { q: "", compania: "", horas: "", permanencia: "", orden: "" };

export const es24 = o => !Array.isArray(o.consumo) || o.consumo.every(x => x === o.consumo[0]);
const meses = o => o.permanencia || 0, valor = v => v ?? -Infinity;
const porAhorro = (a, b) => (valor(b.ah) > valor(a.ah)) - (valor(b.ah) < valor(a.ah));
// A igual comisión o permanencia, primero la que más ahorra al cliente
export const ORDEN = { "": porAhorro, comision: (a, b) => (valor(b.com) > valor(a.com)) - (valor(b.com) < valor(a.com)) || porAhorro(a, b), permanencia: (a, b) => meses(a.o) - meses(b.o) || porAhorro(a, b) };
export function filtra(lista, f) {
  const pal = llano(f.q).split(/\s+/).filter(Boolean);
  return lista.filter(({ o }) => (!f.compania || llano(o.compania) === f.compania) && (!f.horas || es24(o) === (f.horas === "24")) && (f.permanencia === "" || meses(o) <= +f.permanencia) && pal.every(p => llano(`${o.compania} ${o.tarifa} ${o.peaje || ""}`).includes(p)));
}

// caja: el fieldset. nombre: el de los botones de elegir. logo(compania): su dibujo. elige(id): la persona toca una. cambia(): ha tocado un filtro
export function selector(caja, { nombre = "o", logo, elige, cambia }) {
  let f = { ...NADA }, ve = DE, sirve = {}, firma = "", ultima = [];
  caja.innerHTML = `<legend hidden>Oferta</legend><div class="ofb"></div><div class="ofc"><span role="status"></span><button type="button" hidden>Quitar filtros</button></div><div class="of"></div><button type="button" class="ofm" hidden></button>`;
  const [, barra, cuenta, sitio, mas] = caja.children, [dice, quita] = cuenta.children;
  // Un filtro que no distingue nada no sale, y tampoco cuenta
  const activos = () => ({ q: sirve.q ? f.q : "", compania: sirve.compania?.some(c => c[0] === f.compania) ? f.compania : "", horas: sirve.horas ? f.horas : "", permanencia: sirve.permanencia ? f.permanencia : "", orden: f.orden === "comision" && !sirve.comision ? "" : f.orden });
  const mejor = lista => filtra(lista, activos()).reduce((m, x) => x.ah != null && (!m || x.ah > m.ah) ? x : m, null);
  // Las que pasan los filtros, en el orden elegido
  const visibles = lista => filtra(lista, activos()).sort(ORDEN[activos().orden] || porAhorro);
  function pintaBarra(lista) {
    const cs = new Map(lista.map(({ o }) => [llano(o.compania), o.compania])), h = new Set(lista.filter(({ o }) => Array.isArray(o.consumo)).map(({ o }) => es24(o))), ps = [...new Set(lista.map(({ o }) => meses(o)))].sort((a, b) => a - b);
    sirve = { q: lista.length > 6, compania: cs.size > 1 ? [...cs].sort((a, b) => a[1].localeCompare(b[1], "es")) : null, horas: h.size > 1, permanencia: ps.length > 1 ? ps.slice(0, -1) : null, comision: lista.some(x => x.com != null), orden: lista.length > 1 };
    const s = JSON.stringify(sirve); if (s === firma) return; firma = s; // solo se rehace si cambian las opciones: así no se pierde lo que se está escribiendo
    const op = (l, v) => l.map(([a, b]) => `<option value="${esc(a)}"${String(a) === String(v) ? " selected" : ""}>${esc(b)}</option>`).join(""), a = activos(), foco = barra.contains(document.activeElement) && document.activeElement.dataset.f;
    barra.innerHTML = (sirve.q ? `<label class="an">Buscar oferta<input type="search" data-f="q" maxlength="60" placeholder="Compañía o tarifa" value="${esc(a.q)}"></label>` : "")
      + (sirve.horas ? `<fieldset class="hs an"><legend>Precio de la energía</legend><div>${[["", "Todas"], ["24", "24 horas"], ["tramos", "Por horas"]].map(([v, t]) => `<button type="button" data-h="${v}" aria-pressed="${v === a.horas}">${t}</button>`).join("")}</div></fieldset>` : "")
      + (sirve.compania ? `<label>Compañía<select data-f="compania">${op([["", "Todas"], ...sirve.compania], a.compania)}</select></label>` : "")
      + (sirve.permanencia ? `<label>Permanencia<select data-f="permanencia">${op([["", "Cualquiera"], ...sirve.permanencia.map(m => [m, m ? `Hasta ${nf(m, 0)} ${m === 1 ? "mes" : "meses"}` : "Sin permanencia"])], a.permanencia)}</select></label>` : "")
      + (sirve.orden ? `<label>Ordenar por<select data-f="orden">${op([["", "Más ahorro"], ...sirve.comision ? [["comision", "Más comisión"]] : [], ["permanencia", "Menos permanencia"]], a.orden)}</select></label>` : "");
    barra.hidden = !barra.innerHTML; const l = [...barra.children].filter(x => !x.classList.contains("an")); if (l.length % 2) l.at(-1).classList.add("an");
    if (foco) barra.querySelector(`[data-f="${foco}"]`)?.focus();
  }
  function fila({ o, id, ah, com }, sello, elegida, ver) {
    const p = meses(o), datos = [Array.isArray(o.consumo) && (es24(o) ? "24 horas" : "Por horas"), p ? `${nf(p, 0)} ${p === 1 ? "mes" : "meses"} de permanencia` : "Sin permanencia"].filter(Boolean).join(" · ");
    return `<label><input type="radio" name="${nombre}" value="${esc(id)}"${id === elegida ? " checked" : ""}><span>${logo(o.compania)}<span><b>${esc(o.compania)}</b><small>${esc(o.tarifa)}${o.peaje ? `, ${esc(o.peaje)}` : ""}<br>${datos}${o.variable || o.duracion === 0 ? `<br>${o.cambia === "mensual" ? "El precio cambia cada mes" : "Precio variable"}` : ""}${o.guardada ? `<br>Guardada por ti el ${new Date(`${o.guardada}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}` : ""}${o.aviso ? `<br><strong>${esc(o.aviso)}</strong>` : ""}${sello ? `<br>${sello}` : ""}${ver ? `<br><span class="com">${com == null ? "Comisión sin poner" : `Comisión ${ent(com)} €`}</span>` : ""}</small></span>${ah == null ? "" : `<em class="${ah < 0 ? "no" : ""}">${ent(Math.abs(ah))} €<small>${ah < 0 ? "más" : "menos"} al año</small></em>`}</span></label>`;
  }
  function pinta(lista, elegida, { otra = true } = {}) {
    ultima = [lista, elegida, { otra }]; pintaBarra(lista);
    const a = activos(), l = visibles(lista), hay = a.q || a.compania || a.horas || a.permanencia !== "", foco = document.activeElement?.name === nombre && caja.contains(document.activeElement);
    const top = lista.length > 1 && lista.reduce((m, x) => x.ah >= 1 && (!m || x.ah > m.ah) ? x : m, null), mia = mejor(lista), sello = x => top && x.id === top.id ? `<span class="top">La que más ahorra</span>` : hay && top && !l.includes(top) && l.length > 1 && x.id === mia?.id && x.ah >= 1 ? `<span class="top">La que más ahorra de estas</span>` : "";
    // La elegida no se pierde de vista aunque el filtro la quite o quede más abajo
    const suya = lista.find(x => x.id === elegida), fuera = suya && !l.slice(0, ve).includes(suya), filas = l.slice(0, ve).filter(x => x !== suya || !fuera), com = a.orden === "comision";
    sitio.innerHTML = (fuera ? fila(suya, `${sello(suya)} <span class="top el">Elegida${l.includes(suya) ? "" : ", fuera de los filtros"}</span>`, elegida, com) : "") + filas.map(x => fila(x, sello(x), elegida, com)).join("") + (!l.length && lista.length ? `<p class="nin">Ninguna oferta con esos filtros.</p>` : "")
      + (otra ? `<label><input type="radio" name="${nombre}" value="*"${elegida === "*" ? " checked" : ""}><span><i>+</i><span><b>Otra oferta</b><small>Escribe tú los precios</small></span></span></label>` : "");
    cuenta.hidden = lista.length < 2; dice.textContent = hay ? `${nf(l.length, 0)} de ${nf(lista.length, 0)} ofertas` : `${nf(lista.length, 0)} ofertas`; quita.hidden = !hay;
    const quedan = l.length - ve; mas.hidden = quedan <= 0; mas.textContent = `Ver ${nf(Math.min(MAS, quedan), 0)} más`;
    if (foco) sitio.querySelector("input:checked")?.focus();
  }
  const pon = (k, v) => { f = { ...activos(), [k]: v }; ve = DE; cambia(); };
  // Lo que se toca aquí no es del estudio: no debe llegar al formulario, que lo tomaría por un cambio en los datos del cliente
  for (const t of ["input", "change", "keydown"]) barra.addEventListener(t, e => { e.stopPropagation(); if (t === "keydown") { if (e.key === "Enter" && e.target.matches("input")) e.preventDefault(); return; } const k = e.target.dataset.f; if (k && (k === "q") === (t === "input")) pon(k, e.target.value); });
  barra.addEventListener("click", e => { const h = e.target.dataset.h; if (h === undefined) return; pon("horas", h); barra.querySelectorAll("[data-h]").forEach(b => b.setAttribute("aria-pressed", b.dataset.h === h)); });
  sitio.addEventListener("input", e => e.target.name === nombre && e.stopPropagation()); sitio.addEventListener("change", e => { if (e.target.name === nombre) { e.stopPropagation(); elige(e.target.value); } });
  mas.addEventListener("click", () => { const n = sitio.querySelectorAll("label").length; ve += MAS; pinta(...ultima); sitio.querySelectorAll("input")[n - (ultima[2].otra ? 1 : 0)]?.focus(); });
  // limpia: para otro cliente se empieza sin filtros y por ahorro
  const limpia = () => { f = { ...NADA }; ve = DE; firma = ""; };
  quita.addEventListener("click", () => { f = { ...NADA, orden: f.orden }; ve = DE; firma = ""; cambia(); });
  return { pinta, visibles, mejor, limpia };
}
