// Cuarto paso del estudio: los datos y la firma del cliente para pedir su contrato. Entra como una solicitud normal, con sus documentos.
// Nada de esto se guarda en la copia del estudio ni en el navegador. Las comprobaciones son las del servidor, que las repite.
const LIM = 12 * 1024 * 1024, el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h); return e; };
const L = "TRWAGMYFPDXBNJZSQVHLCKE", limpio = v => v.toUpperCase().replace(/[\s.-]/g, "");
const iban = v => /^ES\d{22}$/.test(v) && [...(v.slice(4) + v.slice(0, 4))].reduce((m, c) => +(String(m) + parseInt(c, 36)) % 97, 0) === 1;
const nif = v => { const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v); return !!m && (m[1] + m[2]).length === 8 && L[(({ X: 0, Y: 1, Z: 2 }[m[1]] ?? "") + m[2]) % 23] === m[3]; };
const cif = v => { const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v); if (!m) return false; const s = [...m[2]].reduce((t, c, i) => { const n = +c * (i % 2 ? 1 : 2); return t + (n > 9 ? n - 9 : n); }, 0), d = (10 - s % 10) % 10, x = "JABCDEFGHI"[d]; return /[NPQRSW]/.test(m[1]) ? m[3] === x : /[ABEH]/.test(m[1]) ? m[3] === String(d) : m[3] === String(d) || m[3] === x; };
const cups = v => { const m = /^ES(\d{16})([A-Z]{2})(\d[FPRCXYZ])?$/.exec(v); if (!m) return false; const n = Number(BigInt(m[1]) % 529n); return m[2] === L[Math.floor(n / 23)] + L[n % 23]; };
async function reduce(f) { // las fotos del móvil pesan mucho
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.5e6) return f;
  try { const b = await createImageBitmap(f), k = Math.min(1, 2200 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = b.width * k; c.height = b.height * k; c.getContext("2d").drawImage(b, 0, 0, c.width, c.height); const o = await new Promise(r => c.toBlob(r, "image/jpeg", .86)); return o && o.size < f.size ? new File([o], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f; } catch { return f; }
}
async function pide(u, o) { let r; try { r = await fetch(u, { redirect: "manual", ...o }); } catch { throw new Error("No hay conexión. Lo que has escrito sigue aquí: inténtalo otra vez."); } if (r.type === "opaqueredirect") throw new Error("Tu acceso ha caducado. Entra en el panel en otra pestaña y vuelve a pulsar: lo escrito sigue aquí."); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "No se ha podido enviar. Inténtalo dentro de unos minutos."), { ir: j.ir }); return j; }

const c = (id, t, a = "", ancho = "") => `<label class="${ancho}"><span>${t}</span><input id="c-${id}" ${a}><span class="err" id="ce-${id}"></span></label>`;
const doc = (id, t, x, a = "") => `<label class="sub ${a.includes("multiple") ? "w" : ""}"><span>${t}</span><input type="file" id="c-${id}" accept="image/*,application/pdf" ${a}><b id="cn-${id}" data-x="${x}">${x}</b><span class="err" id="ce-${id}"></span></label>`;
const FORMA = `<p class="av" id="c-prueba" hidden><b>Estamos en pruebas: usa datos inventados.</b> El CRM comprueba el contrato, pero no lo guarda ni lo tramita.</p><p class="ofe"><b id="c-ofe"></b><span id="c-auto"></span></p>
<div id="c-emp" hidden><h2>El negocio</h2><div class="seg"><label><input type="radio" name="c-tit" value="sociedad" id="c-soc"><span>Sociedad</span></label><label><input type="radio" name="c-tit" value="autonomo"><span>Autónomo</span></label></div><span class="err" id="ce-soc"></span></div>
<h2 id="c-t1">El titular</h2><div class="g">${c("nom", "Nombre y apellidos", `maxlength="120"`, "w")}${c("nif", "DNI o NIE", `maxlength="14" autocapitalize="characters" spellcheck="false"`, "w")}${c("rep", "Nombre del representante", `maxlength="120"`, "w emp")}${c("rnif", "DNI o NIE del representante", `maxlength="14" autocapitalize="characters" spellcheck="false"`, "w emp")}
${c("mail", "Correo", `type="email" maxlength="200" inputmode="email"`)}${c("mov", "Móvil", `type="tel" maxlength="16"`)}${c("iban", "Cuenta bancaria (IBAN)", `maxlength="34" autocapitalize="characters" spellcheck="false" placeholder="ES00 0000 0000 0000 0000 0000"`, "w")}</div>
<h2>El suministro</h2><div class="g">${c("cups", `CUPS <span class="s">(viene en la factura y empieza por ES)</span>`, `maxlength="30" autocapitalize="characters" spellcheck="false"`, "w")}${c("dir", "Calle", `maxlength="150"`, "w")}${c("num", "Número", `maxlength="20"`)}${c("pis", `Piso y puerta <span class="s">(opcional)</span>`, `maxlength="20"`)}${c("cp", "Código postal", `inputmode="numeric" maxlength="5"`)}${c("mun", "Municipio", `maxlength="80"`)}</div>
<h2>Los documentos</h2><div class="g">${doc("d1", "DNI por delante", "Foto o PDF")}${doc("d2", "DNI por detrás", "Foto o PDF")}${doc("d3", "Factura completa", "Un PDF o fotos de todas las páginas", "multiple")}</div>
<h2>La firma del cliente</h2><p class="s" style="margin:-6px 0 12px">Pásale la pantalla para que lo lea y firme. Tiene que firmar el titular<span class="emp">, o su representante</span>.</p>
<div class="aut"><p>Autorizo al titular de YoSíAhorro, identificado en el <a href="/legal/aviso-legal.html" target="_blank">aviso legal</a>, a usar mi DNI, mi factura, mis datos de contacto, mi cuenta bancaria, el CUPS y la dirección del suministro solo para preparar y enviarme el contrato de la oferta que he elegido: <b id="c-ofe2"></b>.</p><p>Autorizo que esos datos se comuniquen a la comercializadora de esa oferta<span id="c-emptexto"> y a la empresa colaboradora que gestiona sus contratos,</span> para tramitar el contrato.</p><p>Esta firma no contrata nada. El contrato me llegará aparte y solo valdrá si lo firmo. Puedo retirar esta autorización y pedir que se borren mis datos escribiendo a ayuda.yosiahorro@gmail.com.</p></div>
<div class="fh"><b id="c-lf">Firma aquí con el dedo o el ratón</b><button type="button" class="lk" id="c-bf">Borrar firma</button></div><canvas id="c-firma" role="img" aria-labelledby="c-lf"></canvas><span class="err" id="ce-firma"></span>
<label class="ck" style="margin-top:12px"><input type="checkbox" id="c-ok"><span>He leído la autorización y la <a href="/legal/privacidad.html" target="_blank">información de privacidad</a>, y las acepto.</span></label><span class="err" id="ce-ok"></span>
<p class="err" id="c-e" role="alert"></p><div class="pie2"><button type="button" id="c-atras">Atrás</button><button class="p" id="c-envia">Firmar y pedir el contrato</button></div>
<p class="s" style="margin-top:14px">Los datos y los documentos se guardan con la solicitud y se borran a los 60 días.</p>`;

let D = null, caja = null, trazo = 0, ult = null, vuelta = 0;
const $ = i => document.getElementById(`c-${i}`), v = i => $(i).value.trim(), soc = () => D.negocio && $("soc").checked, tel = () => v("mov").replace(/[\s.-]/g, "").replace(/^(\+|00)34/, "");
function limpiaFirma() { const cv = $("firma"), x = cv.getContext("2d"); cv.width = cv.clientWidth * 2 || 1200; cv.height = 340; x.lineWidth = 5; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#052a1b"; trazo = 0; }
function tipos() {
  const s = soc(); $("emp").hidden = !D.negocio; for (const e of caja.querySelectorAll(".emp")) e.hidden = !s;
  $("nom").previousElementSibling.textContent = s ? "Razón social" : "Nombre y apellidos"; $("nif").previousElementSibling.textContent = s ? "CIF" : D.negocio ? "NIF o NIE" : "DNI o NIE"; $("t1").textContent = s ? "La empresa" : "El titular";
  $("d1").previousElementSibling.textContent = `DNI ${s ? "del representante " : ""}por delante`; $("d2").previousElementSibling.textContent = `DNI ${s ? "del representante " : ""}por detrás`;
}
function monta() {
  caja.innerHTML = FORMA; vuelta++; const cv = $("firma"), x = cv.getContext("2d"), pos = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
  cv.onpointerdown = e => { if (!trazo) limpiaFirma(); cv.setPointerCapture(e.pointerId); ult = pos(e); }; cv.onpointermove = e => { if (!ult) return; const q = pos(e); x.beginPath(); x.moveTo(...ult); x.lineTo(...q); x.stroke(); trazo += Math.hypot(q[0] - ult[0], q[1] - ult[1]); ult = q; }; cv.onpointerup = cv.onpointercancel = () => { ult = null; quita("firma"); }; $("bf").onclick = limpiaFirma;
  for (const r of caja.querySelectorAll("[name=c-tit]")) r.onchange = tipos;
  for (const i of ["d1", "d2", "d3"]) $(i).onchange = () => { const b = document.getElementById(`cn-${i}`), n = [...$(i).files].map(f => f.name).join(", "); b.textContent = n || b.dataset.x; b.classList.toggle("si", !!n); };
  caja.oninput = caja.onchange = e => quita(e.target.name === "c-tit" ? "soc" : e.target.id.slice(2));
  $("atras").onclick = () => D.atras(); caja.onsubmit = e => { e.preventDefault(); envia(); };
  for (const [i, k] of [["nom", "nombre"], ["mail", "correo"], ["mov", "telefono"], ["cp", "cp"]]) $(i).value = D.contacto[k] || "";
}
// d: { clave, negocio, oferta, auto, prueba, contacto, datos(), guarda(), atras(), hecho(id), nuevo() }. Si es el mismo estudio, se conserva lo escrito
export function abreContrato(donde, d) {
  const antes = D; D = d; caja = donde;
  if (antes?.clave !== d.clave || !$("ofe")) monta(); else if (antes.oferta !== d.oferta && (trazo || $("ok").checked)) { limpiaFirma(); $("ok").checked = false; $("e").textContent = "La autorización nombra la oferta. Como ha cambiado, el cliente tiene que firmar otra vez."; }
  $("prueba").hidden = !d.prueba; $("ofe").textContent = $("ofe2").textContent = d.oferta; $("emptexto").hidden = !d.auto;
  $("auto").textContent = d.auto ? "Al firmar, el contrato va solo al CRM." : "Esta oferta no puede ir sola al CRM. Al firmar, queda en Solicitudes para tramitarla a mano."; tipos();
}
export const olvidaContrato = () => { D = null; vuelta++; if (caja) caja.innerHTML = ""; };

function errores() {
  const s = soc(), tit = !D.negocio || caja.querySelector("[name=c-tit]:checked"), n = i => $(i).files.length, id = limpio(v("nif")).replace(/^ES(?=.{9}$)/, "");
  return { soc: tit ? "" : "Marca si es sociedad o autónomo.", nom: v("nom").length > (s ? 2 : 4) ? "" : s ? "Escribe la razón social." : "Escribe el nombre y los apellidos.", nif: (s ? cif : nif)(id) ? "" : s ? "Revisa el CIF." : "Revisa el DNI o NIE, con su letra.", rep: !s || v("rep").length > 4 ? "" : "Escribe el nombre del representante.", rnif: !s || nif(limpio(v("rnif"))) ? "" : "Revisa el DNI o NIE, con su letra.",
    mail: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("mail")) ? "" : "Escribe un correo válido.", mov: /^[67]\d{8}$/.test(tel()) ? "" : "Escribe un móvil de 9 cifras.", iban: iban(limpio(v("iban"))) ? "" : "Revisa el IBAN: ES y 22 cifras.", cups: cups(limpio(v("cups"))) ? "" : "Revisa el CUPS: cópialo tal como viene en la factura.", dir: v("dir").length > 2 ? "" : "Escribe la calle.", num: v("num") ? "" : "Escribe el número, o S/N.",
    cp: /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(v("cp")) ? "" : "Escribe un código postal de 5 cifras.", mun: v("mun").length > 1 ? "" : "Escribe el municipio.", d1: n("d1") ? "" : "Falta el DNI por delante.", d2: n("d2") ? "" : "Falta el DNI por detrás.", d3: !n("d3") ? "Falta la factura." : n("d3") > 3 ? "Como máximo, 3 archivos." : "", firma: trazo > 60 ? "" : "Falta la firma del cliente.", ok: $("ok").checked ? "" : "El cliente tiene que aceptarlo." };
}
// El aviso rojo de un campo se va en cuanto queda bien
function quita(i) { const m = document.getElementById(`ce-${i}`); if (m?.textContent && !errores()[i]) { m.textContent = ""; $(i).removeAttribute("aria-invalid"); } }
async function envia() {
  $("e").textContent = ""; let primero; const E = errores(); for (const i in E) { document.getElementById(`ce-${i}`).textContent = E[i]; $(i).toggleAttribute("aria-invalid", false); if (E[i]) { $(i).setAttribute("aria-invalid", "true"); primero ??= $(i); } }
  if (primero) { primero.scrollIntoView({ block: "center" }); primero.focus({ preventScroll: true }); return; }
  const b = $("envia"), t = b.textContent, s = soc(), id0 = limpio(v("nif")).replace(/^ES(?=.{9}$)/, ""), d = D; b.disabled = true;
  try {
    b.textContent = "Preparando los documentos"; const fs = []; for (const [campo, i] of [["dni-delante", "d1"], ["dni-detras", "d2"], ["factura", "d3"]]) for (const f of $(i).files) { const g = await reduce(f); if (g.size > LIM) throw new Error(`«${f.name}» pesa demasiado. El máximo son 12 MB por archivo.`); fs.push([campo, g]); }
    b.textContent = "Enviando"; const estudio = await d.guarda();
    const { id, token } = await pide("/panel/contratar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...d.datos(), estudio, auto: d.auto, ...d.negocio ? { titular: { tipo: s ? "sociedad" : "autonomo", nombre: v("nom"), nif: id0, ...s ? { representante: v("rep") } : {} }, ...s ? { firmanteNif: limpio(v("rnif")) } : {} } : { nombre: v("nom"), nif: id0 }, correo: v("mail"), telefono: tel(), iban: limpio(v("iban")), firma: $("firma").toDataURL("image/png"), acepta: true, direccion: { cups: limpio(v("cups")), calle: v("dir"), numero: v("num"), piso: v("pis"), cp: v("cp"), municipio: v("mun") } }) });
    for (const [i, [campo, f]] of fs.entries()) { b.textContent = `Enviando documento ${i + 1} de ${fs.length}`; await pide(`/api/solicitudes/${id}/archivos/${campo}`, { method: "PUT", headers: { "x-token": token, "content-type": f.type || "application/octet-stream", "x-nombre": encodeURIComponent(f.name).slice(0, 300) }, body: f }); }
    b.textContent = "Terminando"; await pide(`/api/solicitudes/${id}/fin`, { method: "POST", headers: { "x-token": token } }); d.hecho(id); fin(id, d);
  } catch (x) { b.disabled = false; b.textContent = t; $("e").replaceChildren(x.message, ...x.ir ? [" ", el("a", { href: x.ir, textContent: "Ver esa solicitud" })] : []); }
}
// Se borra lo escrito y se espera a saber qué dice el CRM
async function fin(id, d) {
  const yo = ++vuelta, e = el("p", { textContent: d.auto ? "Esperando la respuesta del CRM…" : "Está en Solicitudes, para tramitarlo a mano." }), t = el("h2", { textContent: `Contrato pedido para ${d.nombre}`, tabIndex: -1 }); e.setAttribute("role", "status");
  caja.replaceChildren(el("div", { className: "hecho" }, el("img", { src: "/cerdito.svg", alt: "" }), t, e, el("div", { className: "bs" }, el("a", { href: `/panel/${id}`, className: "lb p", textContent: "Ver la solicitud" }), el("button", { type: "button", textContent: "Nuevo estudio", onclick: () => d.nuevo() })))); D = null; t.focus(); caja.scrollIntoView({ block: "nearest" });
  for (let i = 0; d.auto && i < 12 && yo === vuelta; i++) { await new Promise(r => setTimeout(r, 1500 + i * 400)); const x = await pide(`/panel/contratar/${id}`).catch(() => null); if (x?.ya && yo === vuelta) { e.textContent = x.texto; e.className = x.bien ? "bien" : "av"; return; } }
  if (d.auto && yo === vuelta) e.textContent = "El CRM todavía no ha contestado. Lo seguimos intentando solos y verás el resultado en la solicitud.";
}
