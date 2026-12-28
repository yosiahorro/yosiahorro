// Cuenta qué se usa de la web, sin cookies, sin guardar nada en el navegador y sin identificar a nadie.
// Nunca envía lo que se escribe: solo qué paso se ha dado. Lo olvida todo al cerrar o recargar la página.
"use strict";
(() => {
  if (!/yosiahorro|localhost/.test(location.hostname)) return;
  const $ = i => document.getElementById(i), hechos = new Set(), pagina = /^\/mercado/.test(location.pathname) ? "mercado" : "inicio";
  let cola = [], reloj, comparo = "", ejemplo = false;

  // De dónde viene: el enlace (?de=instagram) o la web anterior. Solo se queda el nombre del sitio
  const SITIOS = [["instagram", /instagram/], ["facebook", /facebook|fb\.|messenger/], ["tiktok", /tiktok/], ["whatsapp", /whatsapp|wa\.me/], ["youtube", /youtu/], ["linkedin", /linkedin|lnkd/], ["x", /^(x|twitter|t\.co|(www\.)?x\.com|.*twitter\.com)$/], ["correo", /correo|email|mail\./], ["qr", /^qr$/], ["buscador", /^google$|google\.[a-z.]+$|bing|duckduckgo|yahoo|ecosia|qwant|brave/], ["ia", /chatgpt|openai|perplexity|claude|gemini|copilot/]];
  const sitio = x => (SITIOS.find(([, r]) => r.test(x)) || ["otra"])[0];
  function deDonde() {
    const q = new URLSearchParams(location.search), marca = (q.get("de") || q.get("utm_source") || "").toLowerCase();
    if (marca) return sitio(marca);
    if (/^#ver-/.test(location.hash)) return "compartida";
    if (!document.referrer) return "directa";
    let u; try { u = new URL(document.referrer); } catch { return "directa"; }
    if (u.host === location.host) return "dentro";
    return sitio(u.host);
  }
  const origen = deDonde();

  function envia() {
    clearTimeout(reloj); reloj = 0; if (!cola.length) return;
    const e = cola.splice(0, 40);
    fetch("/api/medir", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ origen, e }) }).catch(() => { });
    if (cola.length) envia();
  }
  // Cada paso cuenta una sola vez por página abierta
  function cuenta(evento, detalle = "", ambito = "", energia = "", unico = "") {
    const k = JSON.stringify([evento, detalle, ambito, unico ? "" : energia]); if (hechos.has(k)) return; hechos.add(k);
    cola.push([evento, ambito, energia, detalle]); reloj ||= setTimeout(envia, 4000);
  }
  addEventListener("pagehide", envia); document.addEventListener("visibilitychange", () => { if (document.hidden) envia(); });

  const nav = performance.getEntriesByType("navigation")[0]?.type;
  if (origen !== "dentro" && nav !== "reload" && nav !== "back_forward") cuenta("visita", pagina);
  cuenta("pagina", pagina);
  self.medir = { via: () => ({ origen, comparo: !!comparo, ambito: comparo }) };
  if (!$("f")) return;

  const ambito = () => $("q-neg").checked ? "negocio" : "hogar", energia = () => $("t-gas").checked ? "gas" : ambito() === "negocio" && $("acc").value === "3" ? "luz3" : "luz";
  const PASO = {
    f: [["potencia", /^(p[12]|kw\d)$/], ["fijo", /^gf$/], ["consumo", /^(c[123]|kh\d|gc)$/], ["dias", /^(dl_|d3_|gd)$/], ["total", /^(tl|t3_|gt)$/], ["otros", /^(exc|rea|alq)$/]],
    fc: [["oferta", /^eof$/], ["empresa", /^(tsoc|taut|tnom|tnif|trep)$/], ["dni", /^d[12]$/], ["factura", /^d3$/], ["contacto", /^(correo|movil)$/], ["iban", /^iban$/], ["suministro", /^(cnom|cnif|cups|cpot|cdir|cnum|cpis|ccp|cmun)$/], ["firma", /^(fnom|firma)$/], ["aceptar", /^priv$/]],
    ft: [["oferta", /^eof$/], ["nombre", /^nombre$/], ["telefono", /^tel$/], ["postal", /^cpl$/], ["correo", /^correo2$/], ["aceptar", /^(llam|priv2)$/]],
    fp: [["nombre", /^pne$/], ["telefono", /^pte$/], ["postal", /^pcp$/], ["factura", /^pfa$/], ["aceptar", /^pco$/]],
  }, NOMBRE = { fc: "contrato", ft: "llamada", fp: "estudio" };
  const pasoDe = (f, id) => PASO[f].find(([, r]) => r.test(id))?.[0];
  function empieza() { cuenta("empieza", "", ambito(), energia(), "1"); cuenta("campo", "empieza", ambito(), energia()); }

  const enForm = e => { const f = e.target.closest?.("form")?.id; return PASO[f] && f; };
  document.addEventListener("input", e => {
    const f = enForm(e); if (!f) return;
    if (f === "f") { ejemplo = false; if (e.target.type === "text" && e.target.value.trim()) empieza(); } else if (pasoDe(f, e.target.id)) cuenta("paso", `${NOMBRE[f]}:empieza`);
  });
  document.addEventListener("change", e => {
    const f = enForm(e), p = f && pasoDe(f, e.target.id); if (!p || !(e.target.type === "checkbox" ? e.target.checked : e.target.value.trim())) return;
    if (f === "f") cuenta("campo", p, ambito(), energia()); else { cuenta("paso", `${NOMBRE[f]}:empieza`); cuenta("paso", `${NOMBRE[f]}:${p}`); }
  });
  $("firma")?.addEventListener("pointerup", () => { cuenta("paso", "contrato:empieza"); cuenta("paso", "contrato:firma"); });

  // Después de que la web haya revisado el formulario
  document.addEventListener("submit", e => {
    const f = enForm(e); if (!f) return; const a = ambito(), k = energia(), era = ejemplo;
    setTimeout(() => {
      const mal = e.target.querySelector("[aria-invalid=true]") || (f === "fc" || f === "ft") && document.querySelector("#eof[aria-invalid=true]"), p = mal && pasoDe(f, mal.id);
      if (f !== "f") { if (p) cuenta("error", `${NOMBRE[f]}:${p}`); return; }
      if (mal) { if (p) cuenta("error", `comparar:${p}`, a, k); return; }
      if ($("res").hidden) return;
      if (era) return cuenta("ejemplo");
      empieza(); comparo = a; cuenta("campo", "compara", a, k); cuenta("compara", "", a, k, "1"); cuenta("resultado", $("gor").querySelector(".cifra") ? "ahorra" : "no-ahorra", a, k);
    }, 60);
  });

  // Ofertas que se pulsan. El servidor solo acepta nombres de tarifas publicadas
  const oferta = b => { const c = b.closest("article"), q = c?.querySelector(".quien"), h = c?.querySelector("h3"); return q ? `${q.querySelector("b").textContent}, ${q.lastChild.textContent.trim()}` : h ? `${h.textContent}, ${h.nextElementSibling.textContent}` : ""; };
  document.addEventListener("click", e => {
    const b = e.target.closest("button,a"); if (!b) return;
    if (b.id === "ej") { ejemplo = true; return; }
    const compartir = { wa: "whatsapp", cop: "enlace", fot: "imagen", gua: "imagen" }[b.id]; if (compartir) return cuenta("comparte", compartir);
    let que = "", a = "", n = "";
    if (b.closest("#cards") && b.dataset.v) { que = { con: "contrato", tel: "llamada", neg: "estudio", env: "compartir" }[b.dataset.v]; a = ambito(); n = oferta(b); if (comparo === a && que !== "compartir" && !ejemplo) cuenta("interes", "", a, "", "1"); }
    else if (b.closest("#dh,#dn") && b.closest("article")) { que = b.dataset.e ? "contrato" : b.dataset.i ? "estudio" : "comparar"; a = b.closest("#dn") ? "negocio" : "hogar"; n = oferta(b); }
    else if (b.id === "mc" || b.id === "mv") { que = b.id === "mc" ? "contrato" : "comparar"; a = "hogar"; n = $("mn").textContent.trim(); }
    if (que && n) cuenta("pulsa", `${que}:${n}`, a);
  }, true);
})();
