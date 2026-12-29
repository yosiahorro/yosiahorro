// El panel como app instalable. No se guarda nada en el aparato: la app abre siempre lo último publicado. avisador.js solo enseña las notificaciones.
const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const esApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h); return e; };
const boton = (textContent, onclick) => el("button", { type: "button", textContent, onclick });

// Una franja abajo, para avisos que no pueden perderse. Solo hay una a la vez
let franja;
function avisa(clase, texto, accion, hazlo) {
  quita(); franja = el("div", { className: "app-franja" }, el("span", { textContent: texto }), ...accion ? [boton(accion, hazlo)] : [], ...clase === "archivo" ? [boton("Cerrar", () => quita())] : []);
  franja.dataset.clase = clase; franja.setAttribute("role", "status"); document.body.append(franja);
}
function quita(clase) { if (franja && (!clase || franja.dataset.clase === clase)) { franja.remove(); franja = null; } }

// ---------- Descargar la app ----------
// Donde el navegador deja, el botón del menú instala al momento. Donde no, lleva a los pasos, en /panel/app
const NOTA = "ys-app", nota = v => { try { return v === undefined ? localStorage.getItem(NOTA) : v ? localStorage.setItem(NOTA, "1") : localStorage.removeItem(NOTA); } catch { } };
const enMenu = document.querySelector("a.app-baja"), directo = document.getElementById("app-ya"), hecho = document.getElementById("app-hecho");
if (enMenu) enMenu.hidden = esApp || !!nota(); // ya instalada en este navegador
if (enMenu?.hidden) enMenu.style.display = "none";
if (!esApp) {
  let oferta;
  const instala = async () => { const o = oferta; oferta = null; if (directo) directo.hidden = true; o.prompt(); if ((await o.userChoice).outcome !== "accepted" && location.pathname !== "/panel/app") location.href = "/panel/app"; };
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); oferta = e; nota(false); if (enMenu) enMenu.style.display = ""; if (directo) directo.hidden = false; }); // si lo ofrece, es que no está
  addEventListener("appinstalled", () => { nota(true); if (enMenu) enMenu.style.display = "none"; if (hecho) hecho.hidden = false; if (directo) directo.hidden = true; });
  enMenu?.addEventListener("click", e => { if (oferta) { e.preventDefault(); instala(); } });
  document.getElementById("app-instala")?.addEventListener("click", () => { if (oferta) instala(); });
}
const guias = [...document.querySelectorAll("details[data-para]")];
if (guias.length) {
  const u = navigator.userAgent, este = esIphone ? "iphone" : /Android/.test(u) ? "android" : /Macintosh/.test(u) && !/Chrome|Firefox/.test(u) ? "mac" : "pc";
  for (const g of guias) g.open = g.dataset.para === este;
  const g = guias.find(x => x.open); guias[0].before(g);
}

if (esApp) {
  // ---------- Volver a la app después de un rato ----------
  // Si no hay nada a medias se recarga, para no enseñar datos ni versiones de hace horas. Si lo hay, solo se avisa cuando el acceso ha caducado
  const RATO = 10 * 60e3; let escrito = false, fuera = 0, mirado = Date.now();
  document.addEventListener("input", () => { escrito = true; }, true);
  const aMedias = () => escrito || location.pathname === "/panel/facturas" || (location.pathname === "/panel/estudio" && location.hash === "#estudio");
  const recarga = () => location.replace(location.pathname + location.search); // sin repetir un formulario enviado
  async function acceso() {
    mirado = Date.now();
    try { const r = await fetch("/panel/app.js", { cache: "no-store", redirect: "manual" }); return r.ok ? "bien" : r.type === "opaqueredirect" || [401, 403].includes(r.status) ? "caducado" : "falla"; } catch { return "falla"; }
  }
  async function mira() {
    const a = await acceso();
    if (a === "bien") quita("acceso");
    if (a === "caducado") aMedias() ? avisa("acceso", "Tu acceso ha caducado. Entra otra vez antes de seguir: lo que has escrito sigue aquí.", "Entrar", () => open("/panel", "_blank")) : recarga();
  }
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) { fuera = Date.now(); return; }
    if (franja?.dataset.clase === "acceso") return mira();
    if (!fuera || Date.now() - fuera < RATO) return;
    if (aMedias()) return mira();
    if (await acceso() !== "falla") recarga(); // sin conexión se queda lo que hay en pantalla
  });
  document.addEventListener("pointerdown", () => { if (Date.now() - mirado > RATO && aMedias()) mira(); }, true);

  // ---------- Conexión ----------
  const sin = () => avisa("conexion", "Sin conexión. Lo que ya está en pantalla sigue aquí, pero no se puede guardar.");
  addEventListener("offline", sin); addEventListener("online", () => quita("conexion")); if (!navigator.onLine) sin();
}

// ---------- Notificaciones ----------
// Se ofrecen en Inicio con un botón y nunca se piden solas. Se activan en cada aparato por separado
const noti = document.getElementById("noti");
if (noti) {
  const YANO = "ys-noti-no", yaNo = v => { try { return v === undefined ? localStorage.getItem(YANO) : v ? localStorage.setItem(YANO, "1") : localStorage.removeItem(YANO); } catch { } };
  const pinta = (poco, ...h) => { noti.classList.toggle("po", poco); noti.replaceChildren(...h); noti.hidden = false; }, dice = t => pinta(true, el("span", { textContent: t }));
  const pide = async (method, d) => { const r = await fetch("/panel/notificaciones", { method, redirect: "manual", ...d ? { headers: { "content-type": "application/json" }, body: JSON.stringify(d) } : {} }), x = await r.json().catch(() => ({})); if (!r.ok) throw new Error(x.error || "No se ha podido. Recarga la página e inténtalo otra vez."); return x; };
  const b = (t, f, c = "") => { const x = boton(t, f); x.className = c; return x; };
  const ofrece = () => { yaNo() ? pinta(true, el("span", { textContent: "Sin notificaciones en este aparato." }), b("Activar", activa)) : pinta(false, el("p", {}, el("b", { textContent: "Entérate al momento" }), "Este aparato te avisará cuando te llegue una solicitud. Sin nombres ni datos."), el("div", {}, b("Activar notificaciones", activa), b("Ahora no", () => { yaNo(true); ofrece(); }, "g"))); };
  const activo = () => pinta(true, el("span", { textContent: "Notificaciones activadas en este aparato." }), b("Quitar", quitaNoti));
  const bloqueado = () => dice("Este aparato tiene bloqueadas las notificaciones del panel. Para recibirlas, permítelas en los ajustes de la app o del navegador.");
  async function activa() {
    const p = await Notification.requestPermission(); // lo primero: el iPhone solo deja pedirlo justo al pulsar
    if (p === "denied") return bloqueado(); if (p !== "granted") return;
    pinta(true, el("span", { textContent: "Activando…" }));
    try {
      const { clave } = await pide("GET"), r = await navigator.serviceWorker.register("/panel/avisador.js", { scope: "/panel" });
      if (!r.active) await new Promise((bien, mal) => { const s = r.installing || r.waiting; s.addEventListener("statechange", () => s.state === "activated" ? bien() : s.state === "redundant" && mal(new Error("No se ha podido activar en este navegador."))); });
      const o = { userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(clave.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt()) };
      const s = await r.pushManager.subscribe(o).catch(async () => { await (await r.pushManager.getSubscription())?.unsubscribe(); return r.pushManager.subscribe(o); }), { keys } = s.toJSON();
      await pide("POST", { punto: s.endpoint, clave: keys.p256dh, secreto: keys.auth }); yaNo(false); activo();
    } catch (x) { yaNo(false); ofrece(); noti.querySelector("p").append(el("span", { textContent: ` ${x.name === "Error" ? x.message : "Este navegador no ha dejado activarlas."}`, role: "alert", style: "display:block;color:#ffe27a;font-weight:600" })); }
  }
  async function quitaNoti() {
    const s = await (await navigator.serviceWorker.getRegistration("/panel"))?.pushManager.getSubscription();
    try { if (s) { await pide("DELETE", { punto: s.endpoint }); await s.unsubscribe(); } yaNo(true); ofrece(); } catch (x) { dice(x.message); }
  }
  (async () => {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return esIphone && dice(esApp ? "Para recibir notificaciones, actualiza el iPhone o el iPad a la versión 16.4 o posterior." : "En el iPhone y el iPad, las notificaciones llegan a la app instalada.");
    if (Notification.permission === "denied") return bloqueado();
    const s = await (await navigator.serviceWorker.getRegistration("/panel"))?.pushManager.getSubscription();
    if (!s || Notification.permission !== "granted") return ofrece();
    (await pide("POST", { punto: s.endpoint, mira: true })).activo ? activo() : ofrece();
  })().catch(() => { });
}

// ---------- Aspecto de móvil ----------
// La misma condición que la hoja movil.css, que se lee de su enlace
const hojaMovil = document.querySelector('link[href="/app/movil.css"]');
if (esApp && hojaMovil && matchMedia(hojaMovil.media).matches) {
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.cookie = "ys-abierta=1; path=/panel; max-age=1800; secure; samesite=strict";
  document.querySelector('meta[name="viewport"]')?.setAttribute("content", "width=device-width,initial-scale=1,viewport-fit=cover");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#052a1b");
  const nav = document.querySelector("header nav"), mas = document.querySelector(".app-mas"), menu = v => { nav.classList.toggle("abierto", v); mas.setAttribute("aria-expanded", v); };
  if (nav && mas) {
    mas.onclick = () => menu(!nav.classList.contains("abierto"));
    document.addEventListener("click", e => { if (nav.classList.contains("abierto") && !nav.contains(e.target)) { e.preventDefault(); e.stopPropagation(); menu(false); } }, true);
    addEventListener("pageshow", () => menu(false)); addEventListener("keydown", e => { if (e.key === "Escape") menu(false); });
  }
  // Los filtros se guardan detrás de un botón, y quedan a la vista si hay alguno puesto
  for (const f of document.querySelectorAll("form.bus, #fil")) {
    const puestos = () => [...f.querySelectorAll("select")].some(s => s.value), b = boton("Filtros", () => { f.classList.toggle("ab"); b.setAttribute("aria-expanded", f.classList.contains("ab")); });
    if (!f.querySelector("select")) continue;
    b.className = "app-fil"; f.classList.toggle("ab", puestos()); b.setAttribute("aria-expanded", puestos()); f.querySelector(".q")?.after(b);
  }
  // El ahorro sube contando desde la cifra anterior
  const cifra = document.getElementById("tira1"); let va = 0, cuenta = 0;
  if (cifra && !quieto) {
    const lee = t => Number(t.replace(/[^\d,-]/g, "").replace(",", ".")) || 0, mira = new MutationObserver(() => {
      const fin = cifra.textContent, a = va, z = lee(fin); if (a === z) return; va = z; const yo = ++cuenta, t0 = performance.now();
      const pon = t => { cifra.textContent = t; mira.takeRecords(); }, paso = t => { if (yo !== cuenta) return; const x = Math.min(1, (t - t0) / 700), y = 1 - (1 - x) ** 3; pon(x < 1 ? `${Math.round(a + (z - a) * y).toLocaleString("es-ES")} €` : fin); if (x < 1) requestAnimationFrame(paso); };
      requestAnimationFrame(paso);
    });
    mira.observe(cifra, { childList: true });
  }
  // Un contrato se celebra. Los botones de las fichas recargan la página, así que se apunta y sale en la siguiente
  window.celebra = () => {
    document.querySelector(".app-fiesta")?.remove(); const f = el("div", { className: "app-fiesta" }, el("div", {}, el("img", { src: "/cerdito.svg", alt: "" }), el("b", { textContent: "¡Contrato conseguido!" })));
    f.setAttribute("role", "status"); if (!quieto) for (let i = 0; i < 36; i++) { const c = el("i"); c.style.cssText = `left:${(i * 37 + 11) % 100}%;--d:${(i * 53 % 60) / 100}s;--x:${(i * 29 % 120) - 60}px;--g:${i * 97 % 720 + 360}deg;background:${["#1fe082", "#ffe27a", "#fff", "#ffd3cb"][i % 4]}`; f.append(c); }
    document.body.append(f); setTimeout(() => f.remove(), 2600);
  };
  const FIESTA = "ys-fiesta";
  document.addEventListener("submit", e => { if (e.submitter?.value === "contratado" || /\/contratado$/.test(e.target.getAttribute("action") || "")) try { sessionStorage.setItem(FIESTA, Date.now()); } catch { } });
  try { const t = Number(sessionStorage.getItem(FIESTA)); sessionStorage.removeItem(FIESTA); const bien = [200, 0, undefined].includes(performance.getEntriesByType("navigation")[0]?.responseStatus); if (Date.now() - t < 15e3 && bien && !/^(No |Ya no|Esto ha)/.test(document.title)) window.celebra(); } catch { }
}

// ---------- iPhone y iPad ----------
// Ahí la app no tiene botones de atrás ni de recargar, y abrir un archivo la deja sin salida (fallo 290847 de WebKit).
// Los archivos van al menú Compartir, que también tiene «Guardar en Archivos»
if (esApp && esIphone) {
  const b = (nombre, trazo, f) => { const x = boton("", f); x.setAttribute("aria-label", nombre); x.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${trazo}"/></svg>`; return x; };
  document.querySelector("header > a")?.after(el("div", { className: "app-botones" }, ...location.pathname === "/panel" ? [] : [b("Atrás", "M15 5l-7 7 7 7", () => history.back())], b("Actualizar", "M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6", () => location.reload())));

  async function comparte(f) {
    if (!navigator.canShare?.({ files: [f] })) return avisa("archivo", "Este archivo no se puede abrir desde la app. Entra en el panel con Safari para descargarlo.");
    try { await navigator.share({ files: [f] }); quita("archivo"); }
    catch (x) { if (x.name !== "AbortError") avisa("archivo", `«${f.name}» está listo.`, "Guardar o compartir", () => comparte(f)); } // el iPhone pide otro toque si la descarga ha tardado
  }
  const nombreDe = r => { const c = r.headers.get("content-disposition") || "", m = /filename\*=UTF-8''([^;]+)/i.exec(c); return m ? decodeURIComponent(m[1]) : /filename="([^"]+)"/i.exec(c)?.[1] || "archivo"; };
  window.guardaEnIphone = async que => {
    if (que instanceof File) return comparte(que);
    avisa("archivo", "Preparando el archivo…");
    try {
      const r = await fetch(que, { redirect: "manual" }), tipo = r.headers.get("content-type") || "";
      if (r.type === "opaqueredirect" || r.status === 401) return avisa("archivo", "Tu acceso ha caducado.", "Entrar", () => location.reload());
      if (!r.ok || tipo.startsWith("text/html")) throw 0;
      const f = new File([await r.blob()], nombreDe(r), { type: tipo }); quita("archivo"); await comparte(f);
    } catch { avisa("archivo", "No se ha podido abrir el archivo. Inténtalo otra vez."); }
  };
  document.addEventListener("click", e => {
    const a = e.target.closest?.("a[href]"); if (!a || !/^\/panel\/([0-9a-f-]{36}\/archivo|facturas\/pdf)\//.test(a.pathname) || a.origin !== location.origin) return;
    e.preventDefault(); window.guardaEnIphone(a.href);
  });
}
