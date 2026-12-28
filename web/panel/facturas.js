// Página de facturas del panel: formulario, vista previa, borradores y lista de facturas emitidas
import { centimos, cuentas, cupsBien, dibuja, enSvg, euros, fechaLarga, ibanClaro, importe } from "./factura.js";

const $ = id => document.getElementById(id), CONCEPTO = "Comisiones por contratos de luz y gas";
let T = null, id = "", rec = null, ocupado = false, tocado = false; // rec: null, { id, numero, fecha } o { fuera: true }
const nuevoId = () => crypto.randomUUID();
const el = (n, p = {}, ...h) => { const e = Object.assign(document.createElement(n), p); e.append(...h); return e; };
const dice = (d, texto = "", bien = false) => { d.textContent = texto; d.className = texto ? bien ? "ok" : "err" : ""; };
async function pide(ruta, metodo = "GET", datos) {
  let r; try { r = await fetch(`/panel/facturas/${ruta}`, { method: metodo, ...datos && { body: JSON.stringify(datos), headers: { "content-type": "application/json" } } }); } catch { throw new Error("No hay conexión. Lo que has escrito sigue aquí: inténtalo otra vez."); }
  if (!r.headers.get("content-type")?.includes("json")) throw new Error("Tu sesión ha caducado. Abre el panel en otra pestaña, entra y vuelve a intentarlo aquí.");
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
}

// ---------- Formulario ----------
let L = [], edita = -1, suelto = null; // líneas añadidas, la que se está cambiando y un cliente que ya no está en la lista
const cliente = () => $("cli").value === "suelto" ? suelto : T.clientes.find(c => c.id === $("cli").value) || null;
const lee = () => { const c = cliente(); return { id, cliente: { nombre: c?.nombre || "", nif: c?.nif || "", direccion: c?.direccion || "" }, concepto: $("concepto").value.trim(), fecha: $("fecha").value, irpf: Number($("irpf").value), lineas: L.map(l => ({ ...l })),
  ...rec && { rectifica: rec.fuera ? { fuera: true, motivo: $("r_motivo").value.trim(), numero: $("r_numero").value.trim(), fecha: $("r_fecha").value, base: $("r_base").value, cuotaIva: $("r_iva").value, cuotaIrpf: $("r_irpf").value } : { ...rec, motivo: $("r_motivo").value.trim() } } }; };

function pon(d = {}, nuevo = nuevoId()) {
  id = nuevo; rec = null; const r = d.rectifica;
  if (r) rec = r.fuera ? { fuera: true } : { id: r.id, numero: r.numero, fecha: r.fecha };
  $("brec").hidden = !rec; $("fuera").hidden = !rec?.fuera; $("tit").textContent = rec ? "Factura rectificativa" : "Factura nueva";
  if (rec) $("trec").textContent = `${rec.fuera ? "Copia los datos de la factura que estaba mal." : `Rectifica la factura ${rec.numero}, del ${fechaLarga(rec.fecha)}.`} Abajo deja las líneas como tenían que haber sido. Para anularla del todo, pon los precios a 0.`;
  for (const [a, b] of [["numero", "numero"], ["fecha", "fecha"], ["base", "base"], ["iva", "cuotaIva"], ["irpf", "cuotaIrpf"], ["motivo", "motivo"]]) $(`r_${a}`).value = r?.[b] ?? "";
  const c = d.cliente?.nombre ? d.cliente : null, mismo = c && T.clientes.find(x => x.nif === c.nif && x.nombre === c.nombre && x.direccion === c.direccion);
  suelto = c && !mismo ? c : null; clientes(suelto ? "suelto" : mismo?.id);
  $("concepto").value = d.concepto ?? CONCEPTO; $("fecha").value = d.fecha || T.hoy; $("irpf").value = String(d.irpf ?? 15);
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

function dibujaHoja() {
  const d = lee(), ls = d.lineas.map(l => ({ ...l, importe: centimos(l.importe) ?? 0 })), c = cuentas(ls, d.irpf), nada = "…", E = T.emisor;
  $("t_base").textContent = euros(c.base); $("t_iva").textContent = euros(c.cuotaIva); $("t_irpf").textContent = euros(-c.cuotaIrpf || 0); $("t_total").textContent = euros(c.total);
  let r = null;
  if (rec) { const o = !rec.fuera && T.facturas.find(f => f.id === rec.id)?.datos, n = k => centimos(d.rectifica[k]) ?? 0, x = o || { base: n("base"), cuotaIva: n("cuotaIva"), cuotaIrpf: Math.abs(n("cuotaIrpf")) }; r = { ...x, total: x.base + x.cuotaIva - x.cuotaIrpf, numero: d.rectifica.numero || nada, fecha: d.rectifica.fecha || T.hoy, motivo: d.rectifica.motivo || nada }; }
  $("hoja").innerHTML = enSvg(dibuja({ emisor: { nombre: E?.nombre || nada, nif: E?.nif || nada, direccion: E?.direccion || nada, correo: E?.correo || "", iban: E?.iban || nada }, cliente: { nombre: d.cliente.nombre || nada, nif: d.cliente.nif || nada, direccion: d.cliente.direccion || nada },
    concepto: d.concepto, lineas: ls, irpf: d.irpf, ...c, fecha: d.fecha || T.hoy, numero: `${rec ? T.siguiente.R : T.siguiente.normal} (borrador)`, ...r && { rectifica: r } }));
}
function cambia() { tocado = true; dice($("m")); confirma(false); dibujaHoja(); }
function confirma(si) { $("conf").hidden = !si; $("botones").hidden = si; }

// ---------- Listas ----------
const boton = (t, f, clase = "peq") => el("button", { type: "button", className: clase, textContent: t, onclick: f });
const enTexto = d => ({ ...d, lineas: d.lineas.map(l => ({ ...l, importe: importe(l.importe) })) });
const abre = (d, i) => { if (tocado && !confirm2()) return; pon(d, i); $("tit").scrollIntoView({ behavior: "smooth" }); };
let aviso = false; // Si hay cambios sin guardar, se avisa una vez y el segundo clic sigue adelante
function confirm2() { if (aviso) { aviso = false; return true; } aviso = true; dice($("m"), "Tienes cambios sin guardar. Guárdalos como borrador o pulsa otra vez para descartarlos."); $("m").scrollIntoView({ block: "center" }); setTimeout(() => aviso = false, 15000); return false; }
// Siempre se puede rectificar. Si ya se hizo, se rectifica la última, que es la que vale
function rectifica(f) {
  for (let n; (n = T.facturas.find(x => x.rectifica === f.id));) f = n;
  const { cliente, concepto, irpf, lineas } = enTexto(f.datos); abre({ cliente, concepto, irpf, lineas, rectifica: { id: f.id, numero: f.numero, fecha: f.fecha } });
}
const abrePanel = (f, b, si) => { $(f).hidden = !si; $(b).setAttribute("aria-expanded", si); };
let cid = ""; // cliente que se está cambiando
function fichaCliente(c) { cid = c?.id || ""; for (const k of ["nombre", "nif", "direccion"]) $(`c_${k}`).value = c?.[k] || ""; dice($("mc")); abrePanel("fc", "cnuevo", true); $("c_nombre").focus(); }
function misDatos() {
  const e = T.emisor; $("yo").replaceChildren(...e ? [el("div", { className: "yo" }, el("b", { textContent: e.nombre }), el("span", { textContent: `NIF ${e.nif}` }), ...e.direccion.split("\n").map(t => el("span", { textContent: t })), el("span", { textContent: e.correo })), el("p", { className: "cuenta" }, el("span", { textContent: "Cuenta bancaria" }), ibanClaro(e.iban))] : []);
}
function listas() {
  misDatos();
  $("lc").replaceChildren(...T.clientes.map(c => el("li", {}, el("span", {}, el("b", { textContent: c.nombre }), el("small", { textContent: `${c.nif}, ${c.direccion.replace(/\n/g, ", ")}` })), boton("Cambiar", () => fichaCliente(c)),
    boton("Borrar", ev => dosVeces(ev.target, () => hace(async () => { const v = $("cli").value; await pide(`clientes/${c.id}`, "DELETE"); await carga(); clientes(v); dibujaHoja(); }, $("mc"))), "peq rojo"))));
  const de = Object.fromEntries(T.facturas.filter(f => f.rectifica).map(f => [f.rectifica, f.numero]));
  $("nf").hidden = !!T.facturas.length; $("sb").hidden = !T.borradores.length;
  $("lf").replaceChildren(...T.facturas.map(f => el("li", {}, el("span", {}, el("b", { textContent: `${f.numero} · ${euros(f.datos.total)}` }), el("small", { textContent: `${f.datos.cliente.nombre}, ${fechaLarga(f.fecha)}` }), ...f.datos.rectifica ? [el("small", { textContent: `Rectifica la ${f.datos.rectifica.numero}` })] : [], ...de[f.id] ? [el("small", { textContent: `Rectificada por la ${de[f.id]}` })] : []),
    el("a", { className: "dl", href: `/panel/facturas/pdf/${f.id}`, textContent: "PDF" }), boton("Copiar", () => { const { cliente, concepto, irpf, lineas } = enTexto(f.datos); abre({ cliente, concepto, irpf, lineas }); }),
    boton("Rectificar", () => rectifica(f)))));
  $("lb").replaceChildren(...T.borradores.map(b => { const d = b.datos; return el("li", {}, el("span", {}, el("b", { textContent: d.cliente?.nombre || "Sin cliente" }), el("small", { textContent: `${euros(cuentas((d.lineas || []).map(l => ({ importe: centimos(l.importe) ?? 0 })), d.irpf || 0).total)}, guardado el ${new Date(b.guardado).toLocaleDateString("es-ES")}` })),
    boton("Abrir", () => abre(d, b.id)), boton("Borrar", ev => dosVeces(ev.target, () => hace(async () => { await pide(`borradores/${b.id}`, "DELETE"); await carga(); })), "peq rojo")); }));
}
function dosVeces(b, f) { if (b.dataset.si) return f(); const t = b.textContent; b.dataset.si = "1"; b.textContent = "¿Seguro?"; setTimeout(() => { delete b.dataset.si; b.textContent = t; }, 4000); }

// ---------- Guardar y emitir ----------
async function carga() {
  T = await pide("datos"); listas(); const e = T.emisor || {};
  for (const k of ["nombre", "nif", "correo", "direccion"]) $(`e_${k}`).value = e[k] || "";
  $("e_iban").value = ibanClaro(e.iban || ""); $("e_inicial").value = e.inicial || 1; $("e_inicialR").value = e.inicialR || 1;
  $("b_ini").hidden = T.empezada.normal; $("b_inir").hidden = T.empezada.R; $("t_ini").hidden = T.empezada.normal && T.empezada.R; if (!T.emisor) abrePanel("fe", "cambiar", true);
}
async function hace(f, donde = $("m")) { if (ocupado) return; ocupado = true; try { await f(); } catch (x) { dice(donde, x.message); donde.scrollIntoView({ block: "center" }); } finally { ocupado = false; } }

$("f").addEventListener("input", e => { if (e.target.id.startsWith("n_")) { tocado = true; dice($("ml")); e.target.removeAttribute("aria-invalid"); } else cambia(); });
$("f").onsubmit = e => e.preventDefault();
$("f").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id.startsWith("n_")) { e.preventDefault(); anade(); } });
$("mas").onclick = anade; $("ncancela").onclick = () => { limpia(); lineas(); };
$("cambiar").onclick = () => abrePanel("fe", "cambiar", $("fe").hidden);
$("cnuevo").onclick = () => $("fc").hidden ? fichaCliente() : abrePanel("fc", "cnuevo", false);
$("ccancela").onclick = () => abrePanel("fc", "cnuevo", false);
$("fc").onsubmit = e => { e.preventDefault(); hace(async () => { const n = cid || nuevoId(), v = $("cli").value, era = !!cid; await pide(`clientes/${n}`, "PUT", { nombre: $("c_nombre").value, nif: $("c_nif").value, direccion: $("c_direccion").value }); await carga(); clientes(era ? v : n); abrePanel("fc", "cnuevo", false); dibujaHoja(); dice($("mc"), era ? "Cliente guardado." : "Cliente añadido y elegido en la factura.", true); }, $("mc")); };
$("vaciar").onclick = () => abre();
$("rfuera").onclick = () => abre({ rectifica: { fuera: true } });
$("borrador").onclick = () => pendiente() || hace(async () => { await pide(`borradores/${id}`, "PUT", lee()); tocado = false; await carga(); dice($("m"), "Borrador guardado.", true); });
$("fe").onsubmit = e => { e.preventDefault(); hace(async () => { await pide("emisor", "PUT", Object.fromEntries(["nombre", "nif", "correo", "direccion", "iban", "inicial", "inicialR"].map(k => [k, $(`e_${k}`).value]))); await carga(); abrePanel("fe", "cambiar", false); dibujaHoja(); dice($("me"), "Guardado. Vale para las próximas facturas.", true); }, $("me")); };
const pendiente = () => N.some(k => $(`n_${k}`).value.trim()) && (dice($("ml"), edita >= 0 ? "Guarda o cancela el cambio de esta línea antes de seguir." : "Tienes una línea escrita sin añadir. Pulsa Añadir o vacíala."), $("n_texto").focus(), true);
$("emitir").onclick = () => { if (pendiente()) return; const falta = !T.emisor ? "Antes guarda tus datos, arriba." : !cliente() ? "Añade un cliente, arriba." : !L.length ? "Añade al menos una línea." : rec && !$("r_motivo").value.trim() ? "Escribe el motivo de la rectificación." : ""; if (falta) return dice($("m"), falta); dice($("m"));
  $("tconf").textContent = `Se emitirá con el número ${rec ? T.siguiente.R : T.siguiente.normal}, por ${$("t_total").textContent}. Después no se puede cambiar ni borrar: si hay un error, se corrige con una rectificativa.`; confirma(true); $("si").focus(); };
$("no").onclick = () => confirma(false);
$("si").onclick = () => hace(async () => { try { const f = await pide("emitir", "POST", lee()); await carga(); pon(); dice($("m"), `Factura ${f.numero} emitida. Se está descargando el PDF.`, true); el("a", { href: `/panel/facturas/pdf/${f.id}`, download: "" }).click(); } finally { confirma(false); } });
addEventListener("beforeunload", e => { if (tocado) e.preventDefault(); });

carga().then(() => pon()).catch(x => { $("carga").hidden = false; $("carga").textContent = x.message; });
