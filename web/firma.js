// Página en la que firma el cliente. El código del enlace va tras la almohadilla: no llega en la dirección al servidor, ni a sus registros.
import { DATOS, DOCUMENTOS, FIRMA, formulario, manda, nombraOferta, sube, termina } from "/contrato.js";

const $ = i => document.getElementById(i), token = location.hash.slice(1); let cifras = "", F = null;
function fin(t, x) { $("abre").hidden = $("fc").hidden = true; $("fc").innerHTML = ""; $("fin").hidden = false; $("fin1").textContent = t; $("fin2").textContent = x; $("fin1").focus(); scrollTo(0, 0); }
const cerrado = x => { if (x.codigo === "cerrado") fin("Este enlace no está activo", x.message); return x.codigo === "cerrado"; };

async function empieza() {
  if (!token) return fin("Falta una parte del enlace", "Ábrelo pulsando el botón del correo que te enviamos.");
  try { await manda("/api/firma/abre", { token }); $("abre").hidden = false; $("cifras").focus(); } catch (x) { if (!cerrado(x)) fin("No se ha podido abrir", x.message); }
}
$("abre").onsubmit = async e => {
  e.preventDefault(); const b = $("abre").querySelector("button"); cifras = $("cifras").value.trim(); if (!/^\d{4}$/.test(cifras)) { $("abre-e").textContent = "Escribe 4 cifras."; return $("cifras").focus(); }
  b.disabled = true; $("abre-e").textContent = "";
  try { contrato(await manda("/api/firma/datos", { token, cifras })); } catch (x) { if (!cerrado(x)) { $("abre-e").textContent = x.message; $("cifras").select(); } } finally { b.disabled = false; }
};
function contrato(d) {
  const caja = $("fc"), ahorro = d.anual ? Math.round(d.anual.antes - d.anual.despues) : 0;
  caja.innerHTML = `<h1 id="c-hola" tabindex="-1"></h1><p style="margin-top:10px">Revisa tus datos, completa lo que falte y firma al final.</p>${d.prueba ? `<p class="av" style="margin-top:16px"><b>Estamos en pruebas: usa datos inventados.</b></p>` : ""}<div class="sal"><span>Tu nueva tarifa de ${d.energia === "gas" ? "gas" : "luz"}</span><b data-oferta></b><strong id="c-sal"></strong><span id="c-sal2">menos al año, según tu estudio</span></div>${DATOS}${DOCUMENTOS}<h2>Tu firma</h2>${FIRMA}<p class="err" id="c-e" role="alert"></p><button class="p" id="c-envia">Firmar y enviar</button><p class="s" style="margin-top:14px">Tus datos y documentos se borran de la web a los 60 días.</p>`;
  const c = i => document.getElementById(`c-${i}`); c("hola").textContent = d.negocio && d.datos.tipo === "sociedad" ? "Hola" : `Hola, ${d.datos.nombre.split(" ")[0]}`; c("sal").textContent = `${ahorro.toLocaleString("es-ES", { useGrouping: "always" })} €`; c("sal").hidden = c("sal2").hidden = ahorro < 1; nombraOferta(caja, d.oferta); c("emptexto").hidden = !d.auto; c("t1").textContent = "Tus datos";
  F = formulario(caja, { negocio: d.negocio, tiene: d.tiene }); F.pon(d.datos); $("abre").hidden = true; caja.hidden = false; c("hola").focus(); scrollTo(0, 0);
  caja.onsubmit = async e => {
    e.preventDefault(); c("e").textContent = ""; if (!F.bien()) return; const b = c("envia"), dice = x => { b.textContent = x; }; b.disabled = true;
    try { dice("Preparando los documentos"); const fs = await F.documentos(); dice("Enviando"); const s = await manda("/api/firma/firmar", { token, cifras, auto: d.auto, ...F.contrato() }); await sube(s, fs, dice); dice("Terminando"); await termina(s); fin("¡Listo, ya está firmado!", "Preparamos tu contrato y te llegará aparte para que lo revises y lo firmes. Ya puedes cerrar esta página."); }
    catch (x) { if (!cerrado(x)) { b.disabled = false; dice("Firmar y enviar"); c("e").textContent = x.message; } }
  };
}
empieza(); addEventListener("hashchange", () => location.reload());
