// Página de facturas del panel: formulario, vista previa, borradores y lista de facturas emitidas
import { centimos, cuentas, dibuja, enSvg, euros, fechaLarga, importe } from "./factura.js";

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
function linea(l = {}) {
  const c = (k, t, clase, p) => el("label", { className: clase }, t, el("input", { value: l[k] ?? "", ...p })), x = el("button", { type: "button", className: "x", textContent: "×", title: "Quitar línea" });
  x.setAttribute("aria-label", "Quitar línea");
  const d = el("div", { className: "ln" }, c("texto", "Descripción", "d", { maxLength: 200, name: "texto" }), el("div", { className: "ci" }, c("cups", "CUPS", "", { maxLength: 30, name: "cups" }), c("importe", "Importe (€)", "imp", { inputMode: "text", maxLength: 16, name: "importe" })), x);
  x.onclick = () => { d.remove(); if (!$("lineas").children.length) linea(); cambia(); };
  $("lineas").append(d); return d;
}
const lineas = () => [...$("lineas").children].map(d => Object.fromEntries([...d.querySelectorAll("input")].map(i => [i.name, i.value.trim()]))).filter(l => l.texto || l.cups || l.importe);
const cliente = () => ({ nombre: $("c_nombre").value.trim(), nif: $("c_nif").value.trim(), direccion: $("c_direccion").value.trim() });
const lee = () => ({ id, cliente: cliente(), idCliente: $("cli").value, concepto: $("concepto").value.trim(), fecha: $("fecha").value, irpf: Number($("irpf").value), lineas: lineas(),
  ...rec && { rectifica: rec.fuera ? { fuera: true, motivo: $("r_motivo").value.trim(), numero: $("r_numero").value.trim(), fecha: $("r_fecha").value, base: $("r_base").value, cuotaIva: $("r_iva").value, cuotaIrpf: $("r_irpf").value } : { ...rec, motivo: $("r_motivo").value.trim() } } });

function pon(d = {}, nuevo = nuevoId()) {
  id = nuevo; rec = null; const r = d.rectifica;
  if (r) rec = r.fuera ? { fuera: true } : { id: r.id, numero: r.numero, fecha: r.fecha };
  $("brec").hidden = !rec; $("fuera").hidden = !rec?.fuera; $("tit").textContent = rec ? "Factura rectificativa" : "Factura nueva";
  if (rec) $("trec").textContent = `${rec.fuera ? "Copia los datos de la factura que estaba mal." : `Rectifica la factura ${rec.numero}, del ${fechaLarga(rec.fecha)}.`} Abajo deja las líneas como tenían que haber sido. Para anularla del todo, pon los importes a 0.`;
  for (const [a, b] of [["numero", "numero"], ["fecha", "fecha"], ["base", "base"], ["iva", "cuotaIva"], ["irpf", "cuotaIrpf"], ["motivo", "motivo"]]) $(`r_${a}`).value = r?.[b] ?? "";
  const c = d.cliente, mismo = c && T.clientes.find(x => x.nif === c.nif && x.nombre === c.nombre && x.direccion === c.direccion);
  clientes(c ? mismo?.id || "" : T.clientes[0]?.id || ""); if (c && !mismo) ponCliente(c);
  $("concepto").value = d.concepto ?? CONCEPTO; $("fecha").value = d.fecha || T.hoy; $("irpf").value = String(d.irpf ?? 15);
  $("lineas").replaceChildren(); (d.lineas?.length ? d.lineas : [{}, {}]).forEach(l => linea(l));
  dice($("m")); confirma(false); tocado = false; dibujaHoja();
}
function ponCliente(c) { $("c_nombre").value = c?.nombre || ""; $("c_nif").value = c?.nif || ""; $("c_direccion").value = c?.direccion || ""; }
function clientes(elegido) {
  $("cli").replaceChildren(...T.clientes.map(c => el("option", { value: c.id, textContent: c.nombre })), el("option", { value: "", textContent: "Otro cliente" }));
  $("cli").value = elegido; ponCliente(T.clientes.find(c => c.id === elegido)); $("cborra").hidden = !elegido;
}

function dibujaHoja() {
  const d = lee(), ls = d.lineas.map(l => ({ ...l, importe: centimos(l.importe) ?? 0 })), c = cuentas(ls, d.irpf), nada = "…", E = T.emisor;
  $("t_base").textContent = euros(c.base); $("t_iva").textContent = euros(c.cuotaIva); $("t_irpf").textContent = euros(-c.cuotaIrpf || 0); $("t_total").textContent = euros(c.total);
  $("lineas").querySelectorAll("[name=importe]").forEach(i => i.setAttribute("aria-invalid", !!i.value.trim() && centimos(i.value) === null));
  let r = null;
  if (rec) { const o = !rec.fuera && T.facturas.find(f => f.id === rec.id)?.datos, n = k => centimos(d.rectifica[k]) ?? 0, x = o || { base: n("base"), cuotaIva: n("cuotaIva"), cuotaIrpf: Math.abs(n("cuotaIrpf")) }; r = { ...x, total: x.base + x.cuotaIva - x.cuotaIrpf, numero: d.rectifica.numero || nada, fecha: d.rectifica.fecha || T.hoy, motivo: d.rectifica.motivo || nada }; }
  $("hoja").innerHTML = enSvg(dibuja({ emisor: { nombre: E?.nombre || nada, nif: E?.nif || nada, direccion: E?.direccion || nada, correo: E?.correo || "", iban: E?.iban || nada }, cliente: { nombre: d.cliente.nombre || nada, nif: d.cliente.nif || nada, direccion: d.cliente.direccion || nada },
    concepto: d.concepto, lineas: ls.map(l => ({ ...l, cups: l.cups.toUpperCase() })), irpf: d.irpf, ...c, fecha: d.fecha || T.hoy, numero: `${rec ? T.siguiente.R : T.siguiente.normal} (borrador)`, ...r && { rectifica: r } }));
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
function listas() {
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
  $("e_iban").value = (e.iban || "").replace(/(.{4})(?=.)/g, "$1 "); $("e_inicial").value = e.inicial || 1; $("e_inicialR").value = e.inicialR || 1;
  $("b_ini").hidden = T.empezada.normal; $("b_inir").hidden = T.empezada.R; if (!T.emisor) $("mios").open = true;
}
async function hace(f, donde = $("m")) { if (ocupado) return; ocupado = true; try { await f(); } catch (x) { dice(donde, x.message); donde.scrollIntoView({ block: "center" }); } finally { ocupado = false; } }

$("f").addEventListener("input", e => { if (e.target.id === "cli") { ponCliente(T.clientes.find(c => c.id === $("cli").value)); $("cborra").hidden = !$("cli").value; } cambia(); });
$("f").onsubmit = e => e.preventDefault();
$("mas").onclick = () => { linea().querySelector("input").focus(); };
$("vaciar").onclick = () => abre();
$("rfuera").onclick = () => abre({ rectifica: { fuera: true } });
$("borrador").onclick = () => hace(async () => { await pide(`borradores/${id}`, "PUT", lee()); tocado = false; await carga(); dice($("m"), "Borrador guardado.", true); });
$("cguarda").onclick = () => hace(async () => { const n = $("cli").value || nuevoId(); await pide(`clientes/${n}`, "PUT", cliente()); await carga(); clientes(n); dibujaHoja(); dice($("m"), "Cliente guardado.", true); });
$("cborra").onclick = ev => dosVeces(ev.target, () => hace(async () => { await pide(`clientes/${$("cli").value}`, "DELETE"); await carga(); clientes(T.clientes[0]?.id || ""); dibujaHoja(); }));
$("fe").onsubmit = e => { e.preventDefault(); hace(async () => { await pide("emisor", "PUT", Object.fromEntries(["nombre", "nif", "correo", "direccion", "iban", "inicial", "inicialR"].map(k => [k, $(`e_${k}`).value]))); await carga(); dibujaHoja(); dice($("me"), "Guardado. Vale para las próximas facturas.", true); }, $("me")); };
$("emitir").onclick = () => { const mal = lineas().findIndex(l => !l.texto || centimos(l.importe) === null); if (!lineas().length || mal >= 0) return dice($("m"), mal >= 0 ? `Revisa la línea ${mal + 1}: necesita descripción e importe.` : "Añade al menos una línea."); dice($("m"));
  $("tconf").textContent = `Se emitirá con el número ${rec ? T.siguiente.R : T.siguiente.normal}, por ${$("t_total").textContent}. Después no se puede cambiar ni borrar: si hay un error, se corrige con una rectificativa.`; confirma(true); $("si").focus(); };
$("no").onclick = () => confirma(false);
$("si").onclick = () => hace(async () => { try { const f = await pide("emitir", "POST", lee()); await carga(); pon(); dice($("m"), `Factura ${f.numero} emitida. Se está descargando el PDF.`, true); el("a", { href: `/panel/facturas/pdf/${f.id}`, download: "" }).click(); } finally { confirma(false); } });
addEventListener("beforeunload", e => { if (tocado) e.preventDefault(); });

carga().then(() => pon()).catch(x => { $("carga").hidden = false; $("carga").textContent = x.message; });
