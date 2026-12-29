// «Enseñar al cliente»: el ahorro a pantalla completa, para girar el aparato. No enseña nada interno: ni avisos de la tarifa ni otras ofertas.
import { ent, eur } from "./dibujo.js";

const el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h.filter(Boolean)); return e; };
export function ensena(d, logo) {
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches, cifra = el("b", { textContent: `${ent(d.anual)} €` });
  const barra = (n, v, parte, c) => el("p", { className: c }, el("span", { textContent: n }), el("i", {}, el("u", { style: `width:${Math.max(4, parte * 100)}%` })), el("strong", { textContent: eur(v) }));
  const cierra = el("button", { type: "button", textContent: "Cerrar" });
  const v = el("dialog", { id: "ensena" },
    el("header", {}, el("img", { src: "/marca-verde.svg", alt: "YoSíAhorro" }), cierra),
    el("section", {}, el("h2", { textContent: d.nombre }), el("p", { textContent: "Puedes ahorrar" }), cifra, el("p", { textContent: `al año${d.iva}` }), el("em", { textContent: `${ent(d.mensual)} € cada mes` })),
    el("aside", {}, el("div", { className: "cia" }, logo && el("img", { src: logo.src, alt: "", className: logo.claro ? "os" : "" }), el("span", {}, el("strong", { textContent: d.o.compania }), el("br"), d.o.tarifa)),
      barra("Esta factura", d.total, 1, "hoy"), barra("Con la nueva", d.nuevo.tot, d.nuevo.tot / d.total, "nueva"), el("small", { textContent: `${d.letraCorta} Oferta válida hasta el ${d.plazo.fecha}.` })));
  v.setAttribute("aria-label", `Ahorro para ${d.nombre}`);
  let fuera = false, llena = false;
  // Se cierra con el botón, con Escape, con Atrás o al salir de la pantalla completa
  const fin = atras => { if (fuera) return; fuera = true; removeEventListener("popstate", vuelve); document.removeEventListener("fullscreenchange", pantalla); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); v.close(); v.remove(); if (atras) history.back(); };
  const vuelve = () => fin(false), pantalla = () => { if (document.fullscreenElement) llena = true; else if (llena) fin(true); };
  cierra.onclick = () => fin(true); v.oncancel = e => { e.preventDefault(); fin(true); };
  document.body.append(v); v.showModal(); history.pushState(null, "", location.href); addEventListener("popstate", vuelve);
  document.addEventListener("fullscreenchange", pantalla); document.documentElement.requestFullscreen?.()?.catch(() => { });
  if (!quieto) { const t0 = performance.now(), paso = t => { const x = Math.min(1, Math.max(0, t - t0) / 1100); cifra.textContent = `${ent(d.anual * (1 - (1 - x) ** 3))} €`; if (x < 1 && !fuera) requestAnimationFrame(paso); }; requestAnimationFrame(paso); }
}
