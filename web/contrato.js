// El formulario de un contrato: datos, documentos, autorización y firma. Lo usan el panel (contratar.js) y la página en la que firma el cliente (firma.js).
// No se guarda nada en el navegador. Las comprobaciones son las del servidor, que las repite.
const LIM = 12 * 1024 * 1024;
export const el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h); return e; };
const L = "TRWAGMYFPDXBNJZSQVHLCKE", limpio = v => v.toUpperCase().replace(/[\s.-]/g, "");
const iban = v => /^ES\d{22}$/.test(v) && [...(v.slice(4) + v.slice(0, 4))].reduce((m, c) => +(String(m) + parseInt(c, 36)) % 97, 0) === 1;
const nif = v => { const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v); return !!m && (m[1] + m[2]).length === 8 && L[(({ X: 0, Y: 1, Z: 2 }[m[1]] ?? "") + m[2]) % 23] === m[3]; };
const cif = v => { const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v); if (!m) return false; const s = [...m[2]].reduce((t, c, i) => { const n = +c * (i % 2 ? 1 : 2); return t + (n > 9 ? n - 9 : n); }, 0), d = (10 - s % 10) % 10, x = "JABCDEFGHI"[d]; return /[NPQRSW]/.test(m[1]) ? m[3] === x : /[ABEH]/.test(m[1]) ? m[3] === String(d) : m[3] === String(d) || m[3] === x; };
const cups = v => { const m = /^ES(\d{16})([A-Z]{2})(\d[FPRCXYZ])?$/.exec(v); if (!m) return false; const n = Number(BigInt(m[1]) % 529n); return m[2] === L[Math.floor(n / 23)] + L[n % 23]; };
async function reduce(f) { // las fotos del móvil pesan mucho
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.5e6) return f;
  try { const b = await createImageBitmap(f), k = Math.min(1, 2200 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = b.width * k; c.height = b.height * k; c.getContext("2d").drawImage(b, 0, 0, c.width, c.height); const o = await new Promise(r => c.toBlob(r, "image/jpeg", .86)); return o && o.size < f.size ? new File([o], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f; } catch { return f; }
}
// caducado: qué decir si la sesión del panel se ha cerrado
export async function pide(u, o, caducado = "") {
  let r; try { r = await fetch(u, { redirect: "manual", ...o }); } catch { throw new Error("No hay conexión. Lo que has escrito sigue aquí: inténtalo otra vez."); }
  if (r.type === "opaqueredirect") throw new Error(caducado || "No se ha podido enviar. Recarga la página."); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "No se ha podido enviar. Inténtalo dentro de unos minutos."), { ir: j.ir, codigo: j.codigo }); return j;
}
export const manda = (u, datos, caducado) => pide(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos) }, caducado);

// La oferta que nombra la autorización, en un solo sitio
export const nombraOferta = (caja, t) => { for (const e of caja.querySelectorAll("[data-oferta]")) e.textContent = t; };
const c = (id, t, a = "", ancho = "") => `<label class="${ancho}"><span>${t}</span><input id="c-${id}" ${a}><span class="err" id="ce-${id}"></span></label>`;
const doc = (id, t, x, a = "") => `<label class="sub ${a.includes("multiple") ? "w" : ""}"><span>${t}</span><input type="file" id="c-${id}" accept="image/*,application/pdf" ${a}><b id="cn-${id}" data-x="${x}">${x}</b><span class="err" id="ce-${id}"></span></label>`;
const TITULAR = `<div id="c-emp" hidden><h2>El negocio</h2><div class="seg"><label><input type="radio" name="c-tit" value="sociedad" id="c-soc"><span>Sociedad</span></label><label><input type="radio" name="c-tit" value="autonomo"><span>Autónomo</span></label></div><span class="err" id="ce-soc"></span></div>
<h2 id="c-t1">El titular</h2><div class="g">${c("nom", "Nombre y apellidos", `maxlength="120"`, "w")}${c("nif", "DNI o NIE", `maxlength="14" autocapitalize="characters" spellcheck="false"`, "w")}${c("rep", "Nombre del representante", `maxlength="120"`, "w emp")}${c("rnif", "DNI o NIE del representante", `maxlength="14" autocapitalize="characters" spellcheck="false"`, "w emp")}
${c("mail", "Correo", `type="email" maxlength="200" inputmode="email"`)}${c("mov", "Móvil", `type="tel" maxlength="16"`)}${c("iban", "Cuenta bancaria (IBAN)", `maxlength="34" autocapitalize="characters" spellcheck="false" placeholder="ES00 0000 0000 0000 0000 0000"`, "w")}</div>
`, DONDE = z => `<div class="g">${c(`cups${z}`, `CUPS <span class="s">(viene en la factura y empieza por ES)</span>`, `maxlength="30" autocapitalize="characters" spellcheck="false"`, "w")}${z && z !== "-1" ? `<button type="button" class="lk w" data-igual="${z}">Misma dirección que el anterior</button>` : ""}${c(`dir${z}`, "Calle", `maxlength="150"`, "w")}${c(`num${z}`, "Número", `maxlength="20"`)}${c(`pis${z}`, `Piso y puerta <span class="s">(opcional)</span>`, `maxlength="20"`)}${c(`cp${z}`, "Código postal", `inputmode="numeric" maxlength="5"`)}${c(`mun${z}`, "Municipio", `maxlength="80"`)}</div>`;
export const DATOS = `${TITULAR}<h2>El suministro</h2>${DONDE("")}`;
export const DOCUMENTOS = `<div id="c-docs"><h2>Los documentos</h2><div class="g">${doc("d1", "DNI por delante", "Foto o PDF")}${doc("d2", "DNI por detrás", "Foto o PDF")}${doc("d3", "Factura completa", "Un PDF o fotos de todas las páginas", "multiple")}</div></div>`;
// Con varios suministros: el titular y su DNI una sola vez, y de cada uno su CUPS, su dirección y su factura. l: [{ nombre, oferta }]
const txt = s => String(s ?? "").replace(/[&<>"']/g, x => `&#${x.charCodeAt()};`);
export const DATOS_VARIOS = l => `${TITULAR}<div id="c-docs"><h2>Su DNI</h2><div class="g">${doc("d1", "DNI por delante", "Foto o PDF")}${doc("d2", "DNI por detrás", "Foto o PDF")}</div></div>
<h2>Los suministros</h2><p class="s" style="margin:-6px 0 12px" id="c-van"></p><div class="sus">${l.map((s, i) => `<details id="c-su-${i + 1}"><summary><span><b>${txt(s.nombre)}</b><small>${txt(s.oferta)}</small></span><em id="c-ve-${i + 1}"></em></summary>${DONDE(`-${i + 1}`)}<div class="g" style="margin-top:14px">${doc(`d3-${i + 1}`, "Factura completa", "Un PDF o fotos de todas las páginas", "multiple")}</div></details>`).join("")}</div>`;
// Lo que nombra la autorización: cada oferta con los suministros que la llevan. l: [{ nombre, compania, tarifa }]
export const ofertasDe = l => { const m = new Map(); for (const s of l) { const k = `${s.compania}, ${s.tarifa}`; m.set(k, [...m.get(k) || [], s.nombre]); } return [...m].map(([k, n]) => `${k}, para ${n.join(", ").replace(/, ([^,]*)$/, " y $1")}`).join(". "); };
export const FIRMA = `<div class="aut"><p>Autorizo al titular de YoSíAhorro, identificado en el <a href="/legal/aviso-legal.html" target="_blank">aviso legal</a>, a usar mi DNI, mi factura, mis datos de contacto, mi cuenta bancaria, el CUPS y la dirección del suministro solo para preparar y enviarme el contrato de la oferta que he elegido: <b data-oferta></b>.</p><p>Autorizo que esos datos se comuniquen a la comercializadora de esa oferta<span id="c-emptexto"> y a la empresa colaboradora que gestiona sus contratos,</span> para tramitar el contrato.</p><p>Esta firma no contrata nada. El contrato me llegará aparte y solo valdrá si lo firmo. Puedo retirar esta autorización y pedir que se borren mis datos escribiendo a ayuda.yosiahorro@gmail.com.</p></div>
<div class="fh"><b id="c-lf">Firma aquí con el dedo o el ratón</b><button type="button" class="lk" id="c-bf">Borrar firma</button></div><canvas id="c-firma" role="img" aria-labelledby="c-lf"></canvas><span class="err" id="ce-firma"></span>
<label class="ck" style="margin-top:12px"><input type="checkbox" id="c-ok"><span>He leído la autorización y la <a href="/legal/privacidad.html" target="_blank">información de privacidad</a>, y las acepto.</span></label><span class="err" id="ce-ok"></span>`;

// Una sociedad no contrata tarifas de hogar: con un titular así, esos suministros van en otro contrato
export const DE_CASA = "Las tarifas de hogar tienen que ir a nombre de una persona. Deja fuera esos suministros y haz su contrato aparte.";
// caja: donde ya están las piezas. que: { negocio, casa: si alguno es de hogar, tiene: documentos que no hay que pedir, suministros: si son varios }
export function formulario(caja, que) {
  const $ = i => document.getElementById(`c-${i}`), v = i => $(i).value.trim(), SU = que.suministros?.map((_, i) => `-${i + 1}`) || [""], CAMPO = { "dni-delante": "d1", "dni-detras": "d2", ...Object.fromEntries(SU.map(z => [`factura${z}`, `d3${z}`])) };
  let trazo = 0, ult = null, suelto = false; const soc = () => que.negocio && $("soc").checked, tel = () => v("mov").replace(/[\s.-]/g, "").replace(/^(\+|00)34/, ""), id0 = i => limpio(v(i)).replace(/^ES(?=.{9}$)/, "");
  function borraFirma() { const cv = $("firma"), x = cv.getContext("2d"); cv.width = cv.clientWidth * 2 || 1200; cv.height = 340; x.lineWidth = 5; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#052a1b"; trazo = 0; }
  function tipos() {
    const s = soc(), t = (i, x) => { $(i).previousElementSibling.firstChild.textContent = x; }; $("emp").hidden = !que.negocio; for (const e of caja.querySelectorAll(".emp")) e.hidden = !s;
    t("nom", s ? "Razón social" : "Nombre y apellidos"); t("nif", s ? "CIF" : que.negocio ? "NIF o NIE" : "DNI o NIE"); $("t1").textContent = s ? "La empresa" : "El titular"; t("d1", `DNI ${s ? "del representante " : ""}por delante`); t("d2", `DNI ${s ? "del representante " : ""}por detrás`);
  }
  const x = $("firma").getContext("2d"), cv = $("firma"), pos = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
  cv.onpointerdown = e => { if (!trazo) borraFirma(); cv.setPointerCapture(e.pointerId); ult = pos(e); }; cv.onpointermove = e => { if (!ult) return; const q = pos(e); x.beginPath(); x.moveTo(...ult); x.lineTo(...q); x.stroke(); trazo += Math.hypot(q[0] - ult[0], q[1] - ult[1]); ult = q; }; cv.onpointerup = cv.onpointercancel = () => { ult = null; quita("firma"); }; $("bf").onclick = borraFirma;
  for (const r of caja.querySelectorAll("[name=c-tit]")) r.onchange = tipos;
  for (const i of Object.values(CAMPO)) { $(i).onchange = () => { const b = document.getElementById(`cn-${i}`), n = [...$(i).files].map(f => f.name).join(", "); b.textContent = n || b.dataset.x; b.classList.toggle("si", !!n); }; }
  for (const [k, i] of Object.entries(CAMPO)) if (que.tiene?.includes(k)) $(i).closest("label").hidden = true; if (["dni-delante", "dni-detras", ...que.suministros ? [] : ["factura"]].every(k => que.tiene?.includes(k))) $("docs").hidden = true;
  caja.oninput = caja.onchange = e => { quita(e.target.name === "c-tit" ? "soc" : e.target.id.slice(2)); van(); }; tipos();
  for (const b of caja.querySelectorAll("[data-igual]")) b.onclick = () => { const z = b.dataset.igual, a = `-${z.slice(1) - 1}`; for (const i of ["dir", "num", "pis", "cp", "mun"]) { $(i + z).value = $(i + a).value; quita(i + z); } van(); };
  // Qué suministros están completos, aunque se vayan a enviar para que los termine el cliente
  function van() {
    if (!que.suministros) return; const antes = suelto; suelto = false; const E = errores(); suelto = antes; let n = 0;
    for (const z of SU) { const ok = !PIDE.some(i => E[i + z]); n += ok; const e = $(`ve${z}`); e.textContent = ok ? "Completo" : "Faltan datos"; e.className = ok ? "si" : ""; } $("van").textContent = `${n} de ${SU.length} completos.`;
  }
  if (que.suministros) { $("su-1").open = true; queueMicrotask(van); }

  // suelto: el comercial lo envía para firmar, así que solo hacen falta nombre, correo y móvil. Lo demás, si está escrito, tiene que estar bien
  function errores() {
    const s = soc(), rep = new Map(), n = i => $(i).files.length, falta = (i, k) => suelto || que.tiene?.includes(k) || n(i), o = (i, vale, t) => vale || (suelto && !v(i)) ? "" : t;
    return { soc: !que.negocio || caja.querySelector("[name=c-tit]:checked") ? s && que.casa ? DE_CASA : "" : "Marca si es sociedad o autónomo.", nom: v("nom").length > (s ? 2 : 4) ? "" : s ? "Escribe la razón social." : "Escribe el nombre y los apellidos.", nif: o("nif", (s ? cif : nif)(id0("nif")), s ? "Revisa el CIF." : "Revisa el DNI o NIE, con su letra."), rep: !s ? "" : o("rep", v("rep").length > 4, "Escribe el nombre del representante."), rnif: !s ? "" : o("rnif", nif(id0("rnif")), "Revisa el DNI o NIE, con su letra."),
      mail: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("mail")) ? "" : "Escribe un correo válido.", mov: /^[67]\d{8}$/.test(tel()) ? "" : "Escribe un móvil de 9 cifras.", iban: o("iban", iban(limpio(v("iban"))), "Revisa el IBAN: ES y 22 cifras."), d1: falta("d1", "dni-delante") ? "" : "Falta el DNI por delante.", d2: falta("d2", "dni-detras") ? "" : "Falta el DNI por detrás.",
      ...Object.assign({}, ...SU.map((z, k) => { const c = limpio(v(`cups${z}`)), otro = c && rep.get(c); if (c) rep.set(c, k + 1); return { [`cups${z}`]: otro ? `Este CUPS ya está en «${que.suministros[otro - 1].nombre}».` : o(`cups${z}`, cups(c), "Revisa el CUPS: cópialo tal como viene en la factura."), [`dir${z}`]: o(`dir${z}`, v(`dir${z}`).length > 2, "Escribe la calle."), [`num${z}`]: o(`num${z}`, v(`num${z}`), "Escribe el número, o S/N."),
        [`cp${z}`]: o(`cp${z}`, /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(v(`cp${z}`)), "Escribe un código postal de 5 cifras."), [`mun${z}`]: o(`mun${z}`, v(`mun${z}`).length > 1, "Escribe el municipio."), [`d3${z}`]: n(`d3${z}`) > 3 ? "Como máximo, 3 archivos." : falta(`d3${z}`, `factura${z}`) ? "" : "Falta la factura." }; })), firma: suelto || trazo > 60 ? "" : "Falta la firma.", ok: suelto || $("ok").checked ? "" : "Falta aceptarlo." };
  }
  const DON = [["cups", "cups"], ["dir", "calle"], ["num", "numero"], ["pis", "piso"], ["cp", "cp"], ["mun", "municipio"]], PIDE = ["cups", "dir", "num", "cp", "mun", "d3"], donde = z => Object.fromEntries(DON.map(([i, k]) => [k, i === "cups" ? limpio(v(i + z)) : v(i + z)]));
  // El aviso rojo de un campo se va en cuanto queda bien
  function quita(i) { const m = document.getElementById(`ce-${i}`); if (m?.textContent && !errores()[i]) { m.textContent = ""; $(i).removeAttribute("aria-invalid"); } }
  return {
    soc, borraFirma, firmado: () => trazo > 0 || $("ok").checked, tipos,
    pon(d) { for (const [i, k] of [["nom", "nombre"], ["nif", "nif"], ["rep", "representante"], ["rnif", "firmanteNif"], ["mail", "correo"], ["mov", "telefono"], ["iban", "iban"]]) if (d[k]) $(i).value = d[k]; for (const [j, z] of SU.entries()) { const x = que.suministros ? d.direcciones?.[j] || {} : d; for (const [i, k] of DON) if (x[k]) $(i + z).value = x[k]; } if (d.tipo) for (const r of caja.querySelectorAll("[name=c-tit]")) r.checked = r.value === d.tipo; tipos(); van(); },
    // Los archivos elegidos, para no perderlos si se cambian los suministros
    archivos: () => ({ d1: $("d1").files, d2: $("d2").files, facturas: SU.map(z => $(`d3${z}`).files) }), ponArchivos(a) { for (const [i, f] of [["d1", a.d1], ["d2", a.d2], ...SU.map((z, k) => [`d3${z}`, a.facturas[k]])]) if (f?.length) { $(i).files = f; $(i).onchange(); } van(); },
    suelta(si) { suelto = si; for (const m of caja.querySelectorAll(".err")) m.textContent = ""; for (const e of caja.querySelectorAll("[aria-invalid]")) e.removeAttribute("aria-invalid"); },
    // Marca lo que está mal y lleva a lo primero. true si está todo bien
    bien() { let primero; const E = errores(); for (const i in E) { document.getElementById(`ce-${i}`).textContent = E[i]; $(i).removeAttribute("aria-invalid"); if (E[i]) { $(i).setAttribute("aria-invalid", "true"); primero ??= $(i); } } if (primero) { const d = primero.closest("details"); if (d) d.open = true; primero.scrollIntoView({ block: "center" }); primero.focus({ preventScroll: true }); } return !primero; },
    async documentos() { const fs = []; for (const [campo, i] of Object.entries(CAMPO)) for (const f of $(i).files) { const g = await reduce(f); if (g.size > LIM) throw new Error(`«${f.name}» pesa demasiado. El máximo son 12 MB por archivo.`); fs.push([campo, g]); } return fs; },
    // Lo que pide el servidor para un contrato firmado
    contrato() { const s = soc(); return { ...que.negocio ? { titular: { tipo: s ? "sociedad" : "autonomo", nombre: v("nom"), nif: id0("nif"), ...s ? { representante: v("rep") } : {} }, ...s ? { firmanteNif: id0("rnif") } : {} } : { nombre: v("nom"), nif: id0("nif") }, correo: v("mail"), telefono: tel(), iban: limpio(v("iban")), firma: $("firma").toDataURL("image/png"), acepta: $("ok").checked, ...que.suministros ? { direcciones: SU.map(donde) } : { direccion: donde("") } }; },
    // Lo mismo sin firmar, como lo deja el comercial
    borrador() { const s = soc(); return { tipo: que.negocio ? s ? "sociedad" : "autonomo" : "", nombre: v("nom"), nif: id0("nif"), ...s ? { representante: v("rep"), firmanteNif: id0("rnif") } : {}, correo: v("mail"), telefono: tel(), iban: limpio(v("iban")), ...que.suministros ? { direcciones: SU.map(donde) } : donde("") }; },
  };
}
export async function sube({ id, token }, fs, dice) { let i = 0; const otro = async () => { while (i < fs.length) { const [campo, f] = fs[i++]; dice(`Enviando documento ${i} de ${fs.length}`); await pide(`/api/solicitudes/${id}/archivos/${campo}`, { method: "PUT", headers: { "x-token": token, "content-type": f.type || "application/octet-stream", "x-nombre": encodeURIComponent(f.name).slice(0, 300) }, body: f }); } }; await Promise.all(fs.length > 9 ? [otro(), otro(), otro()] : [otro()]); }
export const termina = ({ id, token }) => pide(`/api/solicitudes/${id}/fin`, { method: "POST", headers: { "x-token": token } });
