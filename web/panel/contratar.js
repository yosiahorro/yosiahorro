// Cuarto paso del estudio: el contrato del cliente. Firma aquí mismo, o se le envía un enlace para que firme en su aparato (servidor/firma.js).
// El formulario es /contrato.js, el mismo que ve el cliente. Nada de esto se guarda en la copia del estudio ni en el navegador.
import { DATOS, DATOS_VARIOS, DOCUMENTOS, el, FIRMA, formulario, manda, nombraOferta, pide, sube, termina } from "/contrato.js";

const CADUCADO = "Tu acceso ha caducado. Entra en el panel en otra pestaña y vuelve a pulsar: lo escrito sigue aquí.";
const FORMA = l => `<p class="av" id="c-prueba" hidden><b>Estamos en pruebas: usa datos inventados.</b> El CRM comprueba el contrato, pero no lo guarda ni lo tramita.</p><p class="ofe"><b data-oferta></b><span id="c-auto"></span></p><div id="c-hay" class="hay" hidden></div>
<h2>¿Cómo firma el cliente?</h2><div class="seg" id="c-como"><label><input type="radio" name="c-como" value="aqui" checked><span>Firmar aquí</span></label><label><input type="radio" name="c-como" value="enviar"><span>Enviar para firmar</span></label></div><p class="s" id="c-tcomo" style="margin-top:10px"></p>
${l ? DATOS_VARIOS(l) : DATOS + DOCUMENTOS}<div id="c-zona"><h2>La firma del cliente</h2><p class="s" style="margin:-6px 0 12px">Pásale la pantalla para que lo lea y firme. Tiene que firmar el titular<span class="emp">, o su representante</span>.</p>${FIRMA}</div>
<p class="err" id="c-e" role="alert"></p><div class="pie2"><button type="button" id="c-atras">Atrás</button><button class="p" id="c-envia"></button></div><p class="s" style="margin-top:14px" id="c-plazo"></p>`;

let D = null, F = null, caja = null, vuelta = 0;
const $ = i => document.getElementById(`c-${i}`), lejos = () => caja.querySelector("[name=c-como]:checked").value === "enviar", dia = t => new Date(t).toLocaleString("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
function como() {
  const l = lejos(); $("zona").hidden = l; $("envia").textContent = l ? "Enviar para firmar" : "Firmar y pedir el contrato"; F.suelta(l);
  $("tcomo").textContent = l ? "Le llega un correo con un enlace para revisar sus datos y firmar desde su móvil. Solo hacen falta su nombre, su correo y su móvil: lo que dejes en blanco lo rellena el cliente." : "Rellenas sus datos y firma en esta pantalla.";
  $("plazo").textContent = l ? "El enlace vale 3 días y sirve para una sola firma. Hasta que el cliente firme no se envía nada al CRM ni a la compañía." : "Los datos y los documentos se guardan con la solicitud y se borran a los 60 días.";
}
function monta() {
  caja.innerHTML = FORMA(D.suministros); vuelta++; F = formulario(caja, { negocio: D.negocio, casa: D.casa, suministros: D.suministros }); F.pon(D.contacto); for (const r of caja.querySelectorAll("[name=c-como]")) r.addEventListener("change", como); como();
  $("atras").onclick = () => D.atras(); caja.onsubmit = e => { e.preventDefault(); envia(); };
}
// Si ya se le ha enviado un enlace, se ve cómo va antes de rellenar nada
async function mira() {
  const yo = vuelta, d = D; if (!d.estudio) return; const { firma: f } = await pide(`/panel/contratar/enlaces?estudio=${d.estudio}`, {}, CADUCADO).catch(() => ({})); if (yo !== vuelta || !$("hay") || !f || !["enviado", "caducado", "bloqueado"].includes(f.estado)) return;
  const h = $("hay"), vivo = f.estado !== "caducado", e = el("p", { className: "err" }), haz = (a, t) => el("button", { type: "button", textContent: t, onclick: async x => { x.target.disabled = true; e.textContent = ""; try { await manda(`/panel/contratar/enlaces/${f.id}/${a}`, {}, CADUCADO); h.hidden = true; await mira(); } catch (y) { e.textContent = y.message; x.target.disabled = false; } } });
  h.replaceChildren(el("b", { textContent: { enviado: "Esperando su firma", caducado: "El enlace ha caducado", bloqueado: "El enlace está bloqueado" }[f.estado] }), el("p", { textContent: { enviado: `Enviado a ${f.correo}. ${f.abierta ? "Ya lo ha abierto. " : ""}Vale hasta el ${dia(f.caduca)}.`, caducado: `Se lo enviaste a ${f.correo} y no firmó a tiempo. Puedes enviarle otro.`, bloqueado: "Han fallado 5 veces las cifras de su móvil. Comprueba el número antes de enviarlo otra vez." }[f.estado] }), ...vivo ? [el("div", { className: "bs" }, haz("enviar", "Enviar otra vez"), haz("anular", "Anular el enlace")), e] : []); h.hidden = false;
}
// d: { clave, estudio, negocio, nombre, oferta, auto, prueba, contacto, datos(), guarda(), atras(), hecho(id), nuevo() }. Si es el mismo estudio, se conserva lo escrito
export function abreContrato(donde, d) {
  const antes = D; D = d; caja = donde;
  const l = d.suministros?.map(s => s.nombre) || [], l0 = antes?.suministros?.map(s => s.nombre) || [];
  if (antes?.clave !== d.clave || !$("auto")) monta();
  else if (l.join("|") !== l0.join("|") || JSON.stringify(d.suministros) !== JSON.stringify(antes.suministros)) { // ha cambiado algún suministro: se conserva lo del titular y lo de los que siguen
    const b = F.borrador(), a = F.archivos(), de = l.map((n, i) => l0.length ? l0.indexOf(n) : i ? -1 : 0), uno = b.direcciones || [b], modo = lejos() ? "enviar" : "aqui"; monta(); F.pon({ ...b, ...uno[0] && !d.suministros ? uno[0] : {}, direcciones: de.map(i => uno[i]) }); F.ponArchivos({ ...a, facturas: d.suministros ? de.map(i => a.facturas[i]) : [a.facturas[0]] }); caja.querySelector(`[name=c-como][value=${modo}]`).checked = true; como();
  } else if (antes.oferta !== d.oferta && F.firmado()) { F.borraFirma(); $("ok").checked = false; $("e").textContent = "La autorización nombra la oferta. Como ha cambiado, el cliente tiene que firmar otra vez."; }
  $("prueba").hidden = !d.prueba; nombraOferta(caja, d.oferta); $("emptexto").hidden = !d.auto;
  $("auto").textContent = d.suministros ? `Firma una sola vez y sale un contrato por suministro. ${!d.auto ? "Estas ofertas no pueden ir solas al CRM: cuando firme, quedan en Solicitudes para tramitarlas a mano." : d.solos < l.length ? `${d.solos} de ${l.length} van solos al CRM. El resto queda en Solicitudes, para tramitarlo a mano.` : "Cuando firme, van solos al CRM."}` : d.auto ? "Cuando firme, el contrato va solo al CRM." : "Esta oferta no puede ir sola al CRM. Cuando firme, queda en Solicitudes para tramitarla a mano."; F.tipos(); mira();
}
export const olvidaContrato = () => { D = null; vuelta++; if (caja) caja.innerHTML = ""; };

async function envia() {
  $("e").textContent = ""; if (!F.bien()) return;
  const b = $("envia"), t = b.textContent, d = D, l = lejos(), dice = x => { b.textContent = x; }; b.disabled = true;
  try {
    dice("Preparando los documentos"); const fs = await F.documentos(); dice("Enviando"); const estudio = d.estudio = await d.guarda();
    const s = await manda(l ? "/panel/contratar/enlaces" : "/panel/contratar", { ...d.datos(), estudio, ...l ? { datos: F.borrador() } : { auto: d.auto, ...F.contrato() } }, CADUCADO); await sube(s, fs, dice);
    if (l) { dice("Enviando el correo"); const r = await manda(`/panel/contratar/enlaces/${s.id}/enviar`, {}, CADUCADO); enviado(d, F.borrador().correo, r); }
    else { dice("Terminando"); await termina(s); d.hecho(s.id); fin(s.id, d); }
  } catch (x) { b.disabled = false; b.textContent = t; $("e").replaceChildren(x.message, ...x.ir ? [" ", el("a", { href: x.ir, textContent: "Ver esa solicitud" })] : []); }
}
function acaba(titulo, texto, d, ir, tir) {
  const t = el("h2", { textContent: titulo, tabIndex: -1 }), e = el("p", { textContent: texto }); e.setAttribute("role", "status");
  caja.replaceChildren(el("div", { className: "hecho" }, el("img", { src: "/cerdito.svg", alt: "" }), t, e, el("div", { className: "bs" }, el("a", { href: ir, className: "lb p", textContent: tir }), el("button", { type: "button", textContent: "Nuevo estudio", onclick: () => d.nuevo() })))); D = null; t.focus(); caja.scrollIntoView({ block: "nearest" }); return e;
}
function enviado(d, correo, r) { vuelta++; acaba(`Enviado a ${d.nombre}`, r.prueba ? `Como estamos en pruebas, el correo ha llegado al buzón de YoSíAhorro y no a ${correo}. Ábrelo y firma como si fueras el cliente.` : `Le ha llegado un correo a ${correo}. Tiene hasta el ${dia(r.caduca)} para firmar. Te avisaremos cuando firme.`, d, "/panel/solicitudes#firmas", "Ver cómo va"); }
// Se borra lo escrito y se espera a saber qué dice el CRM
async function fin(id, d) {
  const yo = ++vuelta, e = acaba(d.suministros?.length > 1 ? `${d.suministros.length} contratos pedidos para ${d.nombre}` : `Contrato pedido para ${d.nombre}`, d.auto ? "Esperando la respuesta del CRM…" : "Está en Solicitudes, para tramitarlo a mano.", d, `/panel/${id}`, "Ver la solicitud");
  for (let i = 0; d.auto && i < (d.suministros ? 40 : 12) && yo === vuelta; i++) { await new Promise(r => setTimeout(r, Math.min(1500 + i * 400, 4000))); const x = await pide(`/panel/contratar/${id}`).catch(() => null); if (x?.texto && !x.ya && d.suministros && yo === vuelta) e.textContent = x.texto; if (x?.ya && yo === vuelta) { e.textContent = x.texto; e.className = x.bien ? "bien" : "av"; return; } }
  if (d.auto && yo === vuelta) e.textContent = "El CRM todavía no ha contestado. Lo seguimos intentando solos y verás el resultado en la solicitud.";
}
