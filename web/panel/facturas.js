// Página de facturas del panel: formulario, vista previa, borradores y lista de facturas emitidas
import { centimos, cuentas, cupsBien, dibuja, enSvg, euros, fechaLarga, ibanClaro, importe, numeroDe, serieDe } from "./factura.js";

const $ = id => document.getElementById(id), CONCEPTO = "Comisiones por contratos de luz y gas";
let T = null, id = "", ed = null, ocupado = false, tocado = false; // ed: la factura del histórico que se está editando
// El titular no hace más facturas en 2026: hasta entonces se preparan con fecha de 1 de enero y se guardan como borrador
const propone = () => T.hoy < "2027" ? "2027-01-01" : T.hoy;
const nuevoId = () => crypto.randomUUID();
const el = (n, p = {}, ...h) => { const e = Object.assign(document.createElement(n), p); e.append(...h); return e; };
const dice = (d, texto = "", bien = false) => { d.textContent = texto; d.className = texto ? bien ? "ok" : "err" : ""; };
async function pide(ruta, metodo = "GET", datos) {
  let r; try { r = await fetch(`/panel/facturas/${ruta}`, { method: metodo, ...datos && { body: JSON.stringify(datos), headers: { "content-type": "application/json" } } }); } catch { throw new Error("No hay conexión. Lo que has escrito sigue aquí: inténtalo otra vez."); }
  if (!r.headers.get("content-type")?.includes("json")) throw new Error("Tu sesión ha caducado. Abre el panel en otra pestaña, entra y vuelve a intentarlo aquí.");
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { estado: r.status }); return j;
}

// ---------- Formulario ----------
let L = [], edita = -1, suelto = null; // líneas añadidas, la que se está cambiando y un cliente que ya no está en la lista
const cliente = () => $("cli").value === "suelto" ? suelto : T.clientes.find(c => c.id === $("cli").value) || null;
const lee = () => { const c = cliente(); return { id, cliente: { nombre: c?.nombre || "", nif: c?.nif || "", direccion: c?.direccion || "" }, concepto: $("concepto").value.trim(), fecha: $("fecha").value, irpf: Number($("irpf").value), lineas: L.map(l => ({ ...l })) }; };

function pon(d = {}, nuevo = nuevoId()) {
  id = nuevo; ed = d.editada || null; $("tit").textContent = ed ? `Editando la factura ${ed.numero}` : "Factura nueva";
  $("emitir").textContent = ed ? "Guardar cambios" : "Emitir factura"; $("borrador").hidden = !!ed; $("vaciar").textContent = ed ? "Dejar de editar" : "Empezar de cero";
  const c = d.cliente?.nombre ? d.cliente : null, mismo = c && T.clientes.find(x => x.nif === c.nif && x.nombre === c.nombre && x.direccion === c.direccion);
  suelto = c && !mismo ? c : null; clientes(suelto ? "suelto" : mismo?.id);
  $("concepto").value = d.concepto ?? CONCEPTO; $("fecha").value = d.fecha || propone(); $("irpf").value = String(d.irpf ?? 15);
  L = (d.lineas || []).filter(l => l.texto || l.importe).map(({ texto, cups, importe }) => ({ texto, cups, importe })); limpia(); lineas();
  dice($("m")); confirma(false); tocado = false; dibujaHoja();
}
function clientes(elegido) {
  const o = T.clientes.map(c => el("option", { value: c.id, textContent: c.nombre })); if (suelto) o.push(el("option", { value: "suelto", textContent: suelto.nombre }));
  if (!o.length) o.push(el("option", { value: "", textContent: "Primero añade un cliente" }));
  $("cli").replaceChildren(...o); if (o.some(x => x.value === elegido)) $("cli").value = elegido;
}

// Líneas, de una en una. Al pulsar una ya añadida, vuelve arriba para cambiarla
const N = ["texto", "cups", "importe"];
function limpia() { edita = -1; for (const k of N) { $(`n_${k}`).value = ""; $(`n_${k}`).removeAttribute("aria-invalid"); } $("mas").textContent = "Añadir"; $("ncancela").hidden = true; dice($("ml")); }
function lineas() {
  $("vacias").hidden = !!L.length;
  $("lineas").replaceChildren(...L.map((l, i) => { const t = el("button", { type: "button", className: "t", title: "Cambiar esta línea", onclick: () => { edita = i; for (const k of N) $(`n_${k}`).value = l[k] || ""; $("mas").textContent = "Guardar cambio"; $("ncancela").hidden = false; dice($("ml")); lineas(); $("n_texto").focus(); } }, el("b", { textContent: l.texto }), el("small", { textContent: l.cups || "Sin CUPS" }));
    const x = boton("Borrar", () => { L.splice(i, 1); limpia(); lineas(); cambia(); }, "peq rojo"); x.setAttribute("aria-label", `Borrar ${l.texto}`);
    return el("li", { className: i === edita ? "ed" : "" }, t, el("b", { className: "e", textContent: euros(centimos(l.importe) ?? 0) }), x); }));
}
function anade() {
  const l = Object.fromEntries(N.map(k => [k, $(`n_${k}`).value.trim()])); l.cups = l.cups.toUpperCase().replace(/ /g, "");
  const mal = !l.texto ? ["texto", "Escribe el nombre."] : l.cups && !cupsBien(l.cups) ? ["cups", "Ese CUPS no es correcto. Cópialo otra vez de la factura del cliente."] : centimos(l.importe) === null ? ["importe", l.importe ? "Revisa el precio. Por ejemplo: 1.261,60" : "Escribe el precio."] : null;
  for (const k of N) $(`n_${k}`).setAttribute("aria-invalid", mal?.[0] === k);
  if (mal) { dice($("ml"), mal[1]); $(`n_${mal[0]}`).focus(); return; }
  l.importe = importe(centimos(l.importe)); if (edita >= 0) L[edita] = l; else L.push(l);
  limpia(); lineas(); cambia(); $("n_texto").focus();
}

const sigue = (fecha, rectifica) => { const s = serieDe(fecha, rectifica); return numeroDe(s, (T.ultimos[s] || 0) + 1); };
function dibujaHoja() {
  const d = lee(), ls = d.lineas.map(l => ({ ...l, importe: centimos(l.importe) ?? 0 })), c = cuentas(ls, d.irpf), nada = "…", E = T.emisor;
  $("t_base").textContent = euros(c.base); $("t_iva").textContent = euros(c.cuotaIva); $("t_irpf").textContent = euros(-c.cuotaIrpf || 0); $("t_total").textContent = euros(c.total);
  const f = d.fecha || T.hoy, n = ed ? ed.numero : sigue(f);
  $("num").textContent = ed ? `Fecha: ${fechaLarga(f)}` : `Será la número ${n}, con fecha ${fechaLarga(f)}.`;
  $("hoja").innerHTML = enSvg(dibuja({ emisor: { nombre: E?.nombre || nada, nif: E?.nif || nada, direccion: E?.direccion || nada, correo: E?.correo || "", iban: E?.iban || nada }, cliente: { nombre: d.cliente.nombre || nada, nif: d.cliente.nif || nada, direccion: d.cliente.direccion || nada },
    concepto: d.concepto, lineas: ls, irpf: d.irpf, ...c, fecha: f, numero: ed ? n : `${n} (borrador)`, ...ed?.datos.rectifica && { rectifica: ed.datos.rectifica } }));
}
function cambia() { tocado = true; dice($("m")); confirma(false); dibujaHoja(); }
function confirma(si) { $("conf").hidden = !si || !!ed; $("cambio").hidden = !si || !ed; $("botones").hidden = si; }

// ---------- Listas ----------
const boton = (t, f, clase = "peq") => el("button", { type: "button", className: clase, textContent: t, onclick: f });
const enTexto = d => ({ ...d, lineas: d.lineas.map(l => ({ ...l, importe: importe(l.importe) })) });
const abre = (d, i) => { if (tocado && !confirm2()) return; pon(d, i); $("tit").scrollIntoView({ behavior: "smooth" }); };
let aviso = false; // Si hay cambios sin guardar, se avisa una vez y el segundo clic sigue adelante
function confirm2() { if (aviso) { aviso = false; return true; } aviso = true; dice($("m"), "Tienes cambios sin guardar. Guárdalos como borrador o pulsa otra vez para descartarlos."); $("m").scrollIntoView({ block: "center" }); setTimeout(() => aviso = false, 15000); return false; }
// Siempre se puede editar. Si ya está rectificada, se edita la última, que es la que vale
function editaFactura(f) { for (let n; (n = T.facturas.find(x => x.rectifica === f.id));) f = n; const { cliente, concepto, irpf, lineas } = enTexto(f.datos); abre({ cliente, concepto, irpf, lineas, fecha: f.fecha, editada: f }); }
const abrePanel = (f, b, si) => { $(f).hidden = !si; $(b).setAttribute("aria-expanded", si); };
let cid = ""; // cliente que se está cambiando
function fichaCliente(c) { cid = c?.id || ""; for (const k of ["nombre", "nif", "correo", "direccion"]) $(`c_${k}`).value = c?.[k] || ""; dice($("mc")); abrePanel("fc", "cnuevo", true); $("c_nombre").focus(); }
function misDatos() {
  const e = T.emisor; $("yo").replaceChildren(...e ? [el("div", { className: "yo" }, el("b", { textContent: e.nombre }), el("span", { textContent: `NIF ${e.nif}` }), ...e.direccion.split("\n").map(t => el("span", { textContent: t })), el("span", { textContent: e.correo })), el("p", { className: "cuenta" }, el("span", { textContent: "Cuenta bancaria" }), ibanClaro(e.iban))] : []);
}
const dia = t => new Date(t).toLocaleDateString("es-ES"), enviada = f => f.envios.findLast(s => s.estado === "enviada");
function listas() {
  misDatos(); cierraEnvio();
  pintaClientes(); pintaFacturas();
  $("sb").hidden = !T.borradores.length;
  $("lb").replaceChildren(...T.borradores.map(b => { const d = b.datos; return el("li", {}, el("span", {}, el("b", { textContent: d.cliente?.nombre || "Sin cliente" }), el("small", { textContent: `${euros(cuentas((d.lineas || []).map(l => ({ importe: centimos(l.importe) ?? 0 })), d.irpf || 0).total)}, guardado el ${new Date(b.guardado).toLocaleDateString("es-ES")}` })),
    boton("Abrir", () => abre({ ...d, fecha: "" }, b.id)), boton("Borrar", ev => dosVeces(ev.target, () => hace(async () => { await pide(`borradores/${b.id}`, "DELETE"); await carga(); })), "peq rojo")); }));
}
// Con muchas, se buscan y se enseñan por tandas
const llano = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), todas = (texto, q) => { const t = llano(texto); return llano(q).split(/\s+/).every(p => t.includes(p)); };
const TANDA = 20, POCOS = 6; let topeF = TANDA, topeC = POCOS;
function pintaClientes() {
  const hay = T.clientes.filter(c => todas(`${c.nombre} ${c.nif} ${c.correo || ""}`, $("qc").value)); $("bc").hidden = T.clientes.length <= POCOS; $("masc").hidden = hay.length <= topeC;
  $("lc").replaceChildren(...hay.slice(0, topeC).map(c => el("li", {}, el("span", {}, el("b", { textContent: c.nombre }), el("small", { textContent: `${c.nif}, ${c.direccion.replace(/\n/g, ", ")}` }), ...c.correo ? [el("small", { textContent: c.correo })] : []), boton("Cambiar", () => fichaCliente(c)),
    boton("Borrar", ev => dosVeces(ev.target, () => hace(async () => { const v = $("cli").value; await pide(`clientes/${c.id}`, "DELETE"); await carga(); clientes(v); dibujaHoja(); }, $("mc"))), "peq rojo"))));
}
function pintaFacturas() {
  const de = Object.fromEntries(T.facturas.filter(f => f.rectifica).map(f => [f.rectifica, f.numero]));
  const anos = [...new Set(T.facturas.map(f => f.fecha.slice(0, 4)))], ano = anos.includes($("af").value) ? $("af").value : ""; $("af").replaceChildren(el("option", { value: "", textContent: "Todos" }), ...anos.map(a => el("option", { value: a, textContent: a }))); $("af").value = ano;
  const e = $("ef").value, hay = T.facturas.filter(f => (!ano || f.fecha.startsWith(ano)) && (!e || !!enviada(f) === (e === "env")) && todas([f.numero, f.datos.cliente.nombre, f.datos.cliente.nif, euros(f.datos.total), fechaLarga(f.fecha), ...f.datos.lineas.flatMap(l => [l.texto, l.cups])].join(" "), $("qf").value));
  // Lo rectificado no suma: vale la última
  const suma = hay.filter(f => !de[f.id]).reduce((t, f) => t + f.datos.total, 0);
  if ($("lf").contains($("fenvio"))) cierraEnvio();
  $("bf").hidden = T.facturas.length <= POCOS; $("nf").hidden = !!hay.length; $("nf").textContent = T.facturas.length ? "Ninguna coincide." : "Todavía no hay ninguna."; $("masf").hidden = hay.length <= topeF; $("rf").textContent = hay.length ? `${hay.length} ${hay.length === 1 ? "factura" : "facturas"}, ${euros(suma)} en total` : "";
  $("lf").replaceChildren(...hay.slice(0, topeF).map(f => el("li", { id: `f-${f.id}` }, el("span", {}, el("b", { textContent: `${f.numero} · ${euros(f.datos.total)}` }), el("small", { textContent: `${f.datos.cliente.nombre}, ${fechaLarga(f.fecha)}` }), ...f.datos.rectifica ? [el("small", { textContent: `Rectifica la ${f.datos.rectifica.numero}` })] : [], ...de[f.id] ? [el("small", { textContent: `Rectificada por la ${de[f.id]}` })] : [], ...f.envios.map(s => el("small", { className: s.estado === "enviada" ? "env" : "duda", textContent: s.estado === "enviada" ? `Enviada el ${dia(s.cuando)} a ${s.para}` : s.estado === "enviando" ? `Enviándose a ${s.para}` : `El ${dia(s.cuando)} no quedó claro si salió hacia ${s.para}. Mira si tienes la copia.` })), ...f.versiones.map(v => el("small", {}, `Cambiada el ${new Date(v.hasta).toLocaleDateString("es-ES")}: ${v.motivo}. `, el("a", { className: "vieja", href: `/panel/facturas/pdf/${f.id}/${v.version}`, textContent: "Ver cómo era" })))),
    ...de[f.id] ? [] : [boton(enviada(f) ? "Enviar otra vez" : "Enviar", () => abreEnvio(f), enviada(f) ? "peq" : "peq v")], el("a", { className: "dl", href: `/panel/facturas/pdf/${f.id}`, textContent: "PDF" }), boton("Copiar", () => { const { cliente, concepto, irpf, lineas } = enTexto(f.datos); abre({ cliente, concepto, irpf, lineas }); }),
    boton("Editar", () => editaFactura(f)))));
}
for (const i of ["qf", "af", "ef"]) $(i).addEventListener("input", () => { topeF = TANDA; pintaFacturas(); });
$("qc").addEventListener("input", () => { topeC = POCOS; pintaClientes(); }); $("masf").onclick = () => { topeF += TANDA; pintaFacturas(); }; $("masc").onclick = () => { topeC += TANDA; pintaClientes(); };
function dosVeces(b, f) { if (b.dataset.si) return f(); const t = b.textContent; b.dataset.si = "1"; b.textContent = "¿Seguro?"; setTimeout(() => { delete b.dataset.si; b.textContent = t; }, 4000); }

// ---------- Enviar por correo ----------
let env = null; // factura que se va a enviar y el identificador del intento, para que no salga dos veces
function cierraEnvio() { env = null; $("fenvio").hidden = true; $("lf").after($("fenvio")); }
function abreEnvio(f) {
  env = { f, id: nuevoId() }; const { cliente: c, emisor: e, rectifica: r, total } = f.datos, ficha = T.clientes.find(x => x.nif === c.nif && x.correo), ya = enviada(f), que = r ? "factura rectificativa" : "factura";
  $("tenvio").textContent = `Enviar la ${que} ${f.numero} a ${c.nombre}`; $("denvio").textContent = `Sale desde facturacion@yosiahorro.com con el PDF adjunto, y te llega una copia.${ya ? ` Ya la enviaste el ${dia(ya.cuando)}.` : ""}`;
  $("v_para").value = ficha?.correo || f.envios.at(-1)?.para || ""; $("v_asunto").value = `${r ? "Factura rectificativa" : "Factura"} ${f.numero} de ${e.nombre}`;
  $("v_texto").value = `Hola:\n\nTe adjunto la ${que} ${f.numero}, del ${fechaLarga(f.fecha)}, ${r ? `que corrige la ${r.numero}` : `por un total de ${euros(total)}`}.\n\nUn saludo,\n${e.nombre}`;
  dice($("mv")); dice($("mh")); $("venviar").disabled = false; $("venviar").textContent = "Enviar ahora"; $(`f-${f.id}`).append($("fenvio")); $("fenvio").hidden = false; $("v_para").focus(); $("fenvio").scrollIntoView({ block: "nearest" });
}
$("vcancela").onclick = cierraEnvio;
$("fenvio").onsubmit = async ev => {
  ev.preventDefault(); if (!env || ocupado) return; const { f, id: envio } = env, para = $("v_para").value.trim(), b = $("venviar");
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(para)) { dice($("mv"), para ? "Revisa el correo del destinatario." : "Escribe a qué correo la envías."); $("v_para").focus(); return; }
  ocupado = true; b.disabled = true; b.textContent = "Enviando…"; dice($("mv"));
  try { await pide("enviar", "POST", { envio, id: f.id, para, asunto: $("v_asunto").value, texto: $("v_texto").value }); }
  catch (x) { dice($("mv"), x.message); if (x.estado) env.id = nuevoId(); return; } // sin respuesta del servidor se conserva el intento, y repetirlo no manda otro
  finally { ocupado = false; b.disabled = false; b.textContent = "Enviar ahora"; }
  await carga().catch(() => cierraEnvio()); if (ed?.id === f.id) ed = T.facturas.find(x => x.id === f.id) || ed;
  dice($("mh"), `Factura ${f.numero} enviada a ${para}.`, true);
};

// ---------- Guardar y emitir ----------
async function carga() {
  T = await pide("datos"); listas(); const e = T.emisor || {};
  for (const k of ["nombre", "nif", "correo", "direccion"]) $(`e_${k}`).value = e[k] || "";
  $("e_iban").value = ibanClaro(e.iban || "");
  if (!T.emisor) abrePanel("fe", "cambiar", true);
}
async function hace(f, donde = $("m")) { if (ocupado) return; ocupado = true; try { await f(); } catch (x) { dice(donde, x.message); donde.scrollIntoView({ block: "center" }); } finally { ocupado = false; } }

$("f").addEventListener("input", e => { if (e.target.id.startsWith("n_")) { tocado = true; dice($("ml")); e.target.removeAttribute("aria-invalid"); } else if (e.target.id !== "motivo") cambia(); });
$("f").onsubmit = e => e.preventDefault();
$("f").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id.startsWith("n_")) { e.preventDefault(); anade(); } });
$("mas").onclick = anade; $("ncancela").onclick = () => { limpia(); lineas(); };
$("cambiar").onclick = () => abrePanel("fe", "cambiar", $("fe").hidden);
$("cnuevo").onclick = () => $("fc").hidden ? fichaCliente() : abrePanel("fc", "cnuevo", false);
$("ccancela").onclick = () => abrePanel("fc", "cnuevo", false);
$("fc").onsubmit = e => { e.preventDefault(); hace(async () => { const n = cid || nuevoId(), v = $("cli").value, era = !!cid; await pide(`clientes/${n}`, "PUT", { nombre: $("c_nombre").value, nif: $("c_nif").value, correo: $("c_correo").value, direccion: $("c_direccion").value }); await carga(); clientes(era ? v : n); abrePanel("fc", "cnuevo", false); dibujaHoja(); dice($("mc"), era ? "Cliente guardado." : "Cliente añadido y elegido en la factura.", true); }, $("mc")); };
$("vaciar").onclick = () => abre();
$("borrador").onclick = () => pendiente() || hace(async () => { await pide(`borradores/${id}`, "PUT", lee()); tocado = false; await carga(); dice($("m"), "Borrador guardado.", true); });
$("fe").onsubmit = e => { e.preventDefault(); hace(async () => { await pide("emisor", "PUT", Object.fromEntries(["nombre", "nif", "correo", "direccion", "iban"].map(k => [k, $(`e_${k}`).value]))); await carga(); abrePanel("fe", "cambiar", false); dibujaHoja(); dice($("me"), "Guardado. Vale para las próximas facturas.", true); }, $("me")); };
const pendiente = () => N.some(k => $(`n_${k}`).value.trim()) && (dice($("ml"), edita >= 0 ? "Guarda o cancela el cambio de esta línea antes de seguir." : "Tienes una línea escrita sin añadir. Pulsa Añadir o vacíala."), $("n_texto").focus(), true);
$("emitir").onclick = () => { if (pendiente()) return; const falta = !T.emisor ? "Antes guarda tus datos, arriba." : !cliente() ? "Añade un cliente, arriba." : !L.length ? "Añade al menos una línea." : $("fecha").value > T.hoy ? `Podrás emitirla a partir del ${fechaLarga($("fecha").value)}. Mientras tanto, guárdala como borrador.` : ""; if (falta) return dice($("m"), falta); dice($("m"));
  if (ed) return preguntaEnvio();
  $("tconf").textContent = `Se emitirá la factura ${sigue($("fecha").value || T.hoy)}, por ${$("t_total").textContent}. Si luego ves un error, la puedes editar desde el histórico.`; confirma(true); $("si").focus(); };
document.querySelectorAll(".no").forEach(b => b.onclick = () => confirma(false));
function preguntaEnvio() {
  const ya = enviada(ed); $("opciones").hidden = !!ya; $("rectif").hidden = !ya;
  if (ya) { const n = sigue(T.hoy, true); $("tcambio").textContent = `La factura ${ed.numero} ya se envió el ${dia(ya.cuando)}. Saldrá una rectificativa, la ${n}, para que se la mandes.`; $("rectif").textContent = `Emitir la rectificativa ${n}`; }
  else $("tcambio").textContent = `¿Ya le has enviado la factura ${ed.numero} a ${ed.datos.cliente.nombre}?`; $("motivo").value = "Corrección de un error";
  $("tmismo").textContent = `Se corrige la misma, con el número ${ed.numero}. La anterior queda guardada.`; $("totra").textContent = `Sale una factura rectificativa, la ${sigue(T.hoy, true)}, para que se la mandes. La ley lo pide cuando ya está enviada.`;
  confirma(true); $("motivo").focus();
}
const guarda = (ruta, datos, texto) => hace(async () => { try { const f = await pide(ruta, "POST", datos); await carga(); pon(); dice($("m"), `${texto(f)} Se está descargando el PDF.`, true); const u = `/panel/facturas/pdf/${f.id}`; if (window.guardaEnIphone) window.guardaEnIphone(u); else el("a", { href: u, download: "" }).click(); } finally { confirma(false); } });
$("si").onclick = () => guarda("emitir", lee(), f => `Factura ${f.numero} emitida.`);
$("mismo").onclick = () => guarda("corregir", { ...lee(), id: ed.id, motivo: $("motivo").value }, f => `Factura ${f.numero} corregida.`);
$("otra").onclick = $("rectif").onclick = () => guarda("emitir", { ...lee(), fecha: T.hoy, rectifica: { id: ed.id, motivo: $("motivo").value } }, f => `Factura rectificativa ${f.numero} emitida.`);
addEventListener("beforeunload", e => { if (tocado) e.preventDefault(); });

carga().then(() => pon()).catch(x => { $("carga").hidden = false; $("carga").textContent = x.message; });
