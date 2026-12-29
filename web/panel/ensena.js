// «Enseñar al cliente»: el estudio completo, con las dos hojas del PDF, a pantalla completa y con zoom. No enseña nada interno: ni avisos de la tarifa ni otras ofertas.
import { ent, hojaCuentas, pagina } from "./dibujo.js";

const el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h); return e; };
const TOPE = 5, FORMA = 1754 / 1240, HUECO = 14; // las hojas son A4
export function ensena(d) {
  const hojas = [pagina(d), hojaCuentas(d)], bot = (textContent, etiqueta) => { const b = el("button", { type: "button", textContent }); if (etiqueta) b.setAttribute("aria-label", etiqueta); return b; };
  hojas.forEach((h, i) => { h.setAttribute("role", "img"); h.setAttribute("aria-label", i ? "Segunda hoja, con las cuentas" : `Estudio para ${d.nombre}: ahorra ${ent(d.anual)} € al año con ${d.o.compania} ${d.o.tarifa}`); });
  const menos = bot("−", "Alejar"), mas = bot("+", "Acercar"), cierra = bot("Cerrar"), papel = el("div", { className: "papel" }, ...hojas), zona = el("div", { className: "zona", tabIndex: 0 }, papel);
  const v = el("dialog", { id: "ensena" }, el("header", {}, el("img", { src: "/app/logo.svg", alt: "YoSíAhorro" }), menos, mas, cierra), zona);
  v.setAttribute("aria-label", `Estudio para ${d.nombre}`);

  // En apaisado, las dos hojas a la vez; de pie, una debajo de otra. En el móvil, a todo lo ancho
  let z = 1, base = 0;
  const mide = () => { const W = zona.clientWidth - 2 * HUECO, H = zona.clientHeight - 2 * HUECO, dos = W > H * 1.1 && W >= 900; papel.classList.toggle("dos", dos); base = dos ? Math.min((W - HUECO) / 2, H / FORMA) : W < 600 || H < 500 ? Math.min(W, 900) : Math.min(W, H / FORMA); aplica(); };
  const aplica = () => { papel.style.setProperty("--a", `${base * z}px`); menos.disabled = z <= 1; mas.disabled = z >= TOPE; };
  // Lo que hay en el punto (x, y) de la pantalla se queda en su sitio al acercar
  function acerca(n, x, y) {
    n = Math.min(TOPE, Math.max(1, n)); if (n === z) return; const r = zona.getBoundingClientRect(); x ??= r.left + r.width / 2; y ??= r.top + r.height / 2;
    const a = papel.getBoundingClientRect(), fx = (x - a.left) / a.width, fy = (y - a.top) / a.height; z = n; aplica();
    const b = papel.getBoundingClientRect(); zona.scrollLeft += b.left + fx * b.width - x; zona.scrollTop += b.top + fy * b.height - y;
  }
  mas.onclick = () => acerca(z * 1.5); menos.onclick = () => acerca(z / 1.5 < 1.1 ? 1 : z / 1.5);
  zona.addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); acerca(z * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); } }, { passive: false });
  zona.ondblclick = e => acerca(z > 1 ? 1 : 2.5, e.clientX, e.clientY);
  // Pellizco: lo lleva la página, porque en la app del iPhone el zoom del navegador movería también los botones
  let p = null; const dedos = t => ({ l: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
  zona.addEventListener("touchstart", e => { if (e.touches.length === 2) { if (e.cancelable) e.preventDefault(); p = { ...dedos(e.touches), z }; } }, { passive: false });
  zona.addEventListener("touchmove", e => { if (!p || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const q = dedos(e.touches); acerca(p.z * q.l / p.l, q.x, q.y); zona.scrollLeft += p.x - q.x; zona.scrollTop += p.y - q.y; p.x = q.x; p.y = q.y; }, { passive: false });
  zona.ontouchend = zona.ontouchcancel = e => { if (e.touches.length < 2) p = null; }; v.addEventListener("gesturestart", e => e.preventDefault());
  // Con ratón, se arrastra la hoja
  let m = null; zona.onpointerdown = e => { if (e.pointerType === "mouse" && !e.button) { m = [e.clientX, e.clientY]; zona.setPointerCapture(e.pointerId); } }; zona.onpointermove = e => { if (m) { zona.scrollLeft += m[0] - e.clientX; zona.scrollTop += m[1] - e.clientY; m = [e.clientX, e.clientY]; } }; zona.onpointerup = zona.onpointercancel = () => { m = null; };

  let fuera = false, llena = false; const ojo = new ResizeObserver(mide);
  // Se cierra con el botón, con Escape, con Atrás o al salir de la pantalla completa
  const fin = atras => { if (fuera) return; fuera = true; ojo.disconnect(); removeEventListener("popstate", vuelve); document.removeEventListener("fullscreenchange", pantalla); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); v.close(); v.remove(); for (const h of hojas) h.width = h.height = 0; if (atras) history.back(); };
  const vuelve = () => fin(false), pantalla = () => { if (document.fullscreenElement) llena = true; else if (llena) fin(true); };
  cierra.onclick = () => fin(true); v.oncancel = e => { e.preventDefault(); fin(true); };
  document.body.append(v); v.showModal(); zona.focus(); mide(); ojo.observe(zona); history.pushState(null, "", location.href); addEventListener("popstate", vuelve);
  document.addEventListener("fullscreenchange", pantalla); document.documentElement.requestFullscreen?.()?.catch(() => { });
}
