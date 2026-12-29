// Quién es quién en el panel: quien lleva la web, los canales o comerciales y su gente, con los niveles que hagan falta.
// Los permisos se comprueban siempre aquí, en el servidor. Cada uno ve lo suyo y lo de quien depende de él.
import { enviaInterno } from "./correo.js";
import { abre, BAJA, conApp, politica } from "./app.js";
import { notificaPase } from "./notifica.js";
import { cifras, esc, et, fecha, pagina, vacio } from "./pagina.js";

const GALLETA = "ys-como", CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const vuelve = (u, cab = {}) => new Response(null, { status: 303, headers: { location: u, ...cab } });
const no = (t = "No existe", estado = 404) => pagina(t, `<h1>${t}</h1><p><a href="/panel">Volver</a></p>`, estado);
export const jefes = env => String(env.JEFE || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
const limpio = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

async function arbol(env) {
  const { results } = await env.DB.prepare("SELECT * FROM miembros ORDER BY nombre COLLATE NOCASE").all(), todos = new Map(results.map(m => [m.id, m]));
  // De uno mismo hacia arriba. Si algo no cuadra, devuelve null y no se da acceso
  const cadena = id => { const l = []; for (let m = todos.get(id); ; m = todos.get(m.padre)) { if (!m || l.includes(m)) return null; l.push(m); if (!m.padre) return l; } };
  const activo = id => { const l = cadena(id); return !!l && l.every(m => m.estado === "activo"); }; // si se para a un canal, se para también a su gente
  const bajo = id => [...todos.keys()].filter(x => x !== id && cadena(x)?.some(m => m.id === id));
  return { todos, cadena, activo, bajo };
}

// Quién entra, con su correo ya comprobado por Cloudflare Access. null: no tiene acceso
export async function identifica(req, env, correo) {
  const c = String(correo || "").toLowerCase(), a = await arbol(env), jefe = !!c && jefes(env).includes(c);
  const como = jefe && new RegExp(`(?:^|;\\s*)${GALLETA}=([a-f0-9-]{36})`).exec(req.headers.get("cookie") || "")?.[1];
  // Quien lleva la web puede ver el panel como lo ve otro, con los permisos de ese otro
  const m = como ? a.todos.get(como) : jefe ? null : [...a.todos.values()].find(x => x.correo === c);
  if (jefe && !m) return { ...a, correo: c, jefe: true, id: null, nombre: "Tú", ids: [...a.todos.keys()], v: "*" };
  if (!m || (!jefe && !a.activo(m.id))) return null;
  const ids = [m.id, ...a.bajo(m.id)];
  return { ...a, correo: c, jefe: false, id: m.id, nombre: m.nombre, como: jefe, ids, v: JSON.stringify(ids) };
}
// Quién ve lo que lleva alguien: él y los que están por encima. Sin quien lleva la web, que lo ve todo
export const cadenaDe = (y, id) => id ? (y.cadena(id) || []).map(m => m.id) : [];
// Condición para las consultas. Lleva siempre un solo dato: y.v
export const suyo = (y, columna) => y.jefe ? "? = '*'" : `${columna} IN (SELECT value FROM json_each(?))`;
// Filtro «De quién»: una persona con todo lo de su gente, o solo lo propio. Va siempre además de suyo(), nunca en su lugar. Lleva un solo dato
export function filtroDe(y, de, columna) {
  if (de === "yo") return { de, sql: `${columna} IS ?`, v: y.id };
  if (de && de !== y.id && y.ids.includes(de)) return { de, sql: `${columna} IN (SELECT value FROM json_each(?))`, v: JSON.stringify([de, ...y.bajo(de)]) };
  return { de: "", sql: "? = ''", v: "" };
}
export const opcionesDe = y => { const l = orden(y, y.id).filter(x => x.m.estado !== "pedido"); return l.length ? [["", "Todos"], ["yo", "Solo lo mío"], ...l.map(({ m, nivel }) => [m.id, `${"— ".repeat(nivel)}${m.nombre}`])] : []; };
export const deQuien = (y, canal) => canal === y.id ? "" : canal ? y.todos.get(canal)?.nombre || "" : "";

// ---------- Comisiones ----------
// Cada uno cobra un tanto por ciento menos que quien tiene encima. Quien depende de quien lleva la web, un 15 % menos si no se dice otra cosa.
// Más abajo no hay valor por defecto: hasta que se pone, esa persona y su gente no ven comisiones
const MENOS = 15;
export const menosDe = m => m.reparto ?? (m.padre ? null : MENOS);
// La parte de la comisión entera que cobra quien mira: 1 es toda. null: sin poner. Solo se usa en el servidor: al navegador va la cifra ya descontada, nunca el porcentaje propio
export function parteDe(y) {
  const l = y.id ? y.cadena(y.id) : []; if (!l) return null;
  return l.reduce((f, m) => { const d = menosDe(m); return f === null || d === null ? null : f * (1 - d / 100); }, 1);
}
// El reparto de hoy para un contrato de esa persona. Se guarda con él al contratar
export async function repartoDe(env, canal) { return canal ? ((await arbol(env)).cadena(canal) || []).map(m => [m.id, menosDe(m)]) : []; }
const tanto = n => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });
const cobra = (y, m) => { const d = menosDe(m), que = m.padre === y.id ? "tú" : esc(y.todos.get(m.padre)?.nombre || "tú"); return d === null ? "Sin comisión puesta" : d ? `Cobra un ${tanto(d)} % menos que ${que}` : `Cobra lo mismo que ${que}`; };

// ---------- Pasar una solicitud o un cliente ----------
export const llano = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// La zona admite localidades, provincias y códigos postales, enteros o solo el principio: "Gijón, 332"
const coincide = (m, lugar) => !!lugar && llano(m.zona).split(/[,;/]| y /).map(x => x.trim()).filter(Boolean).some(z => /^\d{2,5}$/.test(z) ? lugar.cp.startsWith(z) : z.length > 2 && llano(lugar.texto).includes(z));
const destinos = y => y.ids.filter(x => x !== y.id && y.activo(x)).map(x => y.todos.get(x));
const ruta = (y, id) => { const l = y.cadena(id) || []; const i = l.findIndex(m => m.id === y.id); return (i < 0 ? l : l.slice(0, i)).reverse().map(m => m.nombre).join(" › "); };

export async function cajaPase(env, y, tipo, x, lugar = null) {
  const { results } = await env.DB.prepare("SELECT * FROM pases WHERE ref = ? ORDER BY cuando DESC, rowid DESC LIMIT 10").bind(x.id).all();
  const quien = c => c === null ? (y.jefe ? "ti" : "la central") : c === y.id ? "ti" : y.ids.includes(c) ? y.todos.get(c).nombre : "otra persona";
  const l = destinos(y).filter(m => m.id !== x.canal).map(m => ({ m, bien: coincide(m, lugar) })).sort((a, b) => b.bien - a.bien || ruta(y, a.m.id).localeCompare(ruta(y, b.m.id), "es"));
  const op = l.map(({ m, bien }) => `<option value="${esc(m.id)}">${esc(ruta(y, m.id))}${m.zona ? ` (${esc(m.zona)})` : ""}${bien ? ", es su zona" : ""}</option>`).join(""), mio = x.canal === y.id;
  if (!op && mio && !results.length) return "";
  return `<h2>¿Quién lo lleva?</h2><p><b>${mio ? "Tú" : esc(y.todos.get(x.canal)?.nombre || "Tú")}</b></p>${op || !mio ? `<form class="campos" method="post" action="/panel/equipo/pasar"><input type="hidden" name="tipo" value="${tipo}"><input type="hidden" name="id" value="${esc(x.id)}"><input type="hidden" name="de" value="${esc(x.canal)}"><label>Pasar a<select name="a" required><option value="">Elige</option>${mio ? "" : `<option value="yo">A mí</option>`}${op}</select></label><button>Pasar</button></form>` : ""}${results.length ? `<p class="s" style="margin-top:14px">${results.map(p => `${fecha(p.cuando)}: de ${esc(quien(p.de))} a ${esc(quien(p.a))}`).join("<br>")}</p>` : ""}`;
}

async function pasa(req, env, y) {
  const f = await req.formData(), tipo = f.get("tipo") === "cliente" ? "cliente" : "solicitud", tabla = tipo === "cliente" ? "clientes" : "solicitudes", a = f.get("a") === "yo" ? y.id : String(f.get("a"));
  if (a !== y.id && !destinos(y).some(m => m.id === a)) return no("No puedes pasarlo a esa persona", 403);
  const x = await env.DB.prepare(`SELECT * FROM ${tabla} WHERE id = ? AND ${suyo(y, "canal")}${tipo === "solicitud" ? " AND estado <> 'incompleta'" : ""}`).bind(String(f.get("id")), y.v).first();
  if (!x) return no();
  const ir = tipo === "cliente" ? `/panel/clientes/${x.id}` : `/panel/${x.id}`;
  if (x.canal === a) return vuelve(ir);
  // Otra persona lo ha pasado mientras esta página estaba abierta
  if (f.has("de") && f.get("de") !== (x.canal || "")) return pagina("Ha cambiado", `<h1>Ya lo ha pasado otra persona</h1><p>Ahora lo lleva ${x.canal === y.id ? "tu panel" : esc(y.todos.get(x.canal)?.nombre || "otra persona")}. No hemos cambiado nada.</p><p><a href="${ir}">Ver cómo está ahora</a></p>`, 409);
  // La solicitud, su ficha de cliente y su resultado van siempre juntos
  const sol = tipo === "solicitud" ? x.id : JSON.parse(x.consentimiento).solicitud || "", cl = tipo === "cliente" ? x.id : "", por = y.como ? null : y.id, ahora = Date.now();
  const deCliente = `(id = ?2 OR (?3 <> '' AND json_extract(consentimiento, '$.solicitud') = ?3))`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO pases (ref, de, a, por, cuando) SELECT id, canal, ?1, ?4, ?5 FROM clientes WHERE ${deCliente} AND canal IS NOT ?1 UNION ALL SELECT id, canal, ?1, ?4, ?5 FROM solicitudes WHERE id = ?3 AND canal IS NOT ?1`).bind(a, cl, sol, por, ahora),
    env.DB.prepare(`UPDATE clientes SET canal = ?1 WHERE ${deCliente}`).bind(a, cl, sol),
    env.DB.prepare("UPDATE solicitudes SET canal = ? WHERE id = ?").bind(a, sol),
    env.DB.prepare("UPDATE resultados SET canal = ? WHERE ref = ? AND clase <> 'estudio'").bind(a, sol),
  ]);
  if (a && a !== y.id) await avisa(env, y.todos.get(a), tipo, x, ir).catch(e => console.error("aviso de pase", e.message));
  await notificaPase(env, y, tipo, x, a, ir).catch(e => console.error("notificación", e.message));
  return vuelve(ir);
}
// Sin datos de la persona. En pruebas, o si es inventado, no sale nada hacia fuera: llega a quien lleva la web
async function avisa(env, m, tipo, x, ir) {
  const prueba = env.MODO !== "real" || x.modo !== "real" || !!m.inventado, que = tipo === "cliente" ? "un cliente" : "una solicitud";
  await escribe(env, prueba ? env.AVISO_PARA : m.correo, `${prueba ? `[Prueba, para ${m.nombre}] ` : ""}Te han pasado ${que}`, `Hola, ${m.nombre}:`, `Te han pasado ${que}. Entra en tu panel para verlo:`, `${env.WEB}${ir}`);
}
const escribe = (env, para, asunto, hola, texto, url) => enviaInterno(env, para, { asunto, texto: `${hola}\n\n${texto}\n${url}\n`, html: `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><body style="font:17px/1.5 Helvetica,Arial,sans-serif;color:#052a1b"><p>${esc(hola)}</p><p>${esc(texto)}</p><p><a href="${esc(url)}" style="color:#087a45;font-weight:bold">Abrir</a></p></body></html>` });

// ---------- Página Equipo ----------
const ESTILO = `<style>.eq{display:grid;gap:16px}.eq>li{border:1.5px solid #cfe0d7;border-radius:20px;padding:20px 22px}.eq ul{margin:18px 0 0 6px;border-left:3px solid #1fe082;padding-left:20px;display:grid;gap:18px}.eq ul>li+li{border-top:1px solid #cfe0d7;padding-top:18px}.fi{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px 28px;align-items:center}.fi h3{font-size:20px;line-height:1.2;margin:5px 0 0;overflow-wrap:anywhere}.fi h3 a{color:inherit;text-decoration:none}.fi h3 a:hover{text-decoration:underline}.nu{display:flex;gap:22px;text-align:center}.nu a,.nu div{color:inherit;text-decoration:none;font-size:14px;line-height:1.3;min-width:62px}.nu a:hover{text-decoration:underline}.nu b{display:block;font:700 26px/1.1 Gabarito,sans-serif;font-variant-numeric:tabular-nums;color:#087a45}.nu .c b{color:#94a89e}.nu .u b{color:#052a1b;background:#ffe27a;border-radius:8px}.ac{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}.ac form,.ac .bt{margin:0}.ac .bt,.ac button{min-height:44px;padding:6px 13px;font-size:15px}.inact{opacity:.6}@media(max-width:1100px){.fi{grid-template-columns:minmax(0,1fr)}.nu{text-align:left;flex-wrap:wrap}.ac{justify-content:flex-start}}@media(max-width:560px){.eq>li{padding:16px}.eq ul{padding-left:14px;margin-left:0}.nu{gap:16px}}</style>`;
// 1: depende de quien lleva la web. 2: de un canal. Y así hacia abajo
const nivelDe = (y, m) => { const n = y.cadena(m.id)?.length || 1; return n === 1 ? "Canal" : n === 2 ? "Subcanal" : `Subcanal de nivel ${n - 1}`; };
export const orden = (y, padre, nivel = 0) => [...y.todos.values()].filter(m => m.padre === padre).flatMap(m => [{ m, nivel }, ...orden(y, m.id, nivel + 1)]);

function ficha(y, m, padre, boton) {
  const prohibidos = m ? [m.id, ...y.bajo(m.id)] : [], op = [[y.id ?? "", "De ti"], ...orden(y, y.id).filter(x => x.m.estado !== "pedido" && !prohibidos.includes(x.m.id)).map(x => [x.m.id, `${"— ".repeat(x.nivel)}${x.m.nombre}`])];
  return `<div class="cj"><form class="campos an" method="post"><label>Nombre<input name="nombre" maxlength="60" value="${esc(m?.nombre)}" required></label><label>Correo con el que entra<input type="email" name="correo" maxlength="200" value="${esc(m?.correo)}" required></label><label>Zona (opcional)<input name="zona" maxlength="120" value="${esc(m?.zona)}" placeholder="Gijón, 332, 333"></label><label>Depende de<select name="padre">${op.map(([v, t]) => `<option value="${esc(v)}"${v === (padre ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>${y.jefe ? `<label>Cobra menos (%)<input name="reparto" inputmode="decimal" maxlength="6" value="${m?.reparto == null ? "" : String(m.reparto).replace(".", ",")}" placeholder="Vacío: ${MENOS} si depende de ti"></label>` : ""}<button>${boton}</button></form>${y.jefe ? `<p class="s">Cobra menos: el tanto por ciento que se le quita de la comisión de su superior. Con un ${MENOS} %, de una comisión de 100 € cobra ${100 - MENOS} €. Si depende de otra persona, se descuenta de lo que cobra esa persona, y no ve comisiones hasta que lo pongas. Solo afecta a los contratos nuevos.</p>` : ""}<p class="s">En la zona puedes poner localidades, provincias o el principio del código postal. Al pasar una solicitud, quien coincida sale el primero.</p></div>`;
}
function leeFicha(f, y, m) {
  const d = { nombre: limpio(f.get("nombre"), 60), correo: limpio(f.get("correo"), 200).toLowerCase(), zona: limpio(f.get("zona"), 120), padre: String(f.get("padre") || "") || null, reparto: null };
  const r = y.jefe ? limpio(f.get("reparto"), 6).replace("%", "").replace(",", ".").trim() : ""; // solo lo pone quien lleva la web
  if (r && !(/^\d{1,3}(\.\d{1,2})?$/.test(r) && +r <= 100)) return { error: "El porcentaje de la comisión debe estar entre 0 y 100." };
  if (r) d.reparto = +r;
  if (d.nombre.length < 2) return { error: "Falta el nombre." };
  if (!CORREO.test(d.correo)) return { error: "Revisa el correo." };
  if (d.padre !== y.id && (!y.ids.includes(d.padre) || y.todos.get(d.padre).estado === "pedido")) return { error: "Elige de quién depende." };
  if (m && [m.id, ...y.bajo(m.id)].includes(d.padre)) return { error: "No puede depender de sí mismo ni de su propia gente." };
  return d;
}

// Un canal ve a su gente y pide a alguien nuevo. Dar el visto bueno, cambiar, parar o quitar, solo quien lleva la web
export async function panelEquipo(req, env, url, p, y) {
  const post = req.method === "POST";
  if (p[0] === "salir" && post) return vuelve("/panel/equipo", { "set-cookie": `${GALLETA}=; Path=/panel; Max-Age=0; Secure; HttpOnly; SameSite=Lax` });
  if (p[0] === "pasar" && post) return pasa(req, env, y);
  const mal = t => pagina("Revisa los datos", `<h1>${esc(t)}</h1><p><a href="${esc(url.pathname + url.search)}">Volver</a></p>`, 400);
  const ocupado = async (d, id) => jefes(env).includes(d.correo) || !!await env.DB.prepare("SELECT 1 FROM miembros WHERE correo = ? AND id <> ?").bind(d.correo, id).first();

  if (!p.length) {
    const { results } = await env.DB.prepare(`SELECT canal, sum(sin) sin, sum(firma) firma, sum(si) si FROM (SELECT canal, 1 sin, 0 firma, 0 si FROM solicitudes WHERE estado = 'nueva' UNION ALL SELECT canal, 0, resultado = 'firma', sum(CASE resultado WHEN 'contratado' THEN contratos ELSE 0 END) FROM resultados WHERE resultado IN ('firma', 'contratado') AND doble = 0 GROUP BY canal, grupo) WHERE ${suyo(y, "canal")} GROUP BY canal`).bind(y.v).all();
    const de = new Map(results.map(r => [r.canal, r])), todos = orden(y, y.id), l = todos.filter(x => x.m.estado !== "pedido"), pide = todos.filter(x => x.m.estado === "pedido"), hay = [...y.todos.values()].some(m => m.inventado), total = k => results.reduce((s, r) => s + r[k], 0);
    const b = (m, que, t, c = "") => `<form method="post" action="/panel/equipo/${m.id}/${que}"><button class="${c}">${t}</button></form>`, inv = m => m.inventado ? ` ${et("Inventado", "gr")}` : "";
    // Las cifras de cada uno son solo suyas. El enlace enseña lo suyo y lo de su gente
    const num = (n, t, u, c = "") => `<a href="${u}" class="${n ? c : "c"}"><b>${n || 0}</b>${t}</a>`, cifra = m => { const x = de.get(m.id) || {}; return `<div class="nu">${num(x.sin, "sin atender", `/panel/solicitudes?ver=nueva&amp;de=${m.id}`, "u")}${num(x.firma, "en firma", `/panel/clientes?ver=firma&amp;de=${m.id}`)}${num(x.si, "contratos", `/panel/clientes?ver=contratado&amp;de=${m.id}`)}</div>`; };
    const rama = padre => l.filter(x => x.m.padre === padre).map(({ m }) => { const abajo = rama(m.id); return `<li${m.estado === "pausa" ? ' class="inact"' : ""}><div class="fi"><div>${et(nivelDe(y, m), "")}${m.estado === "pausa" ? ` ${et("En pausa", "am")}` : ""}${inv(m)}<h3>${y.jefe ? `<a href="/panel/equipo/${m.id}">${esc(m.nombre)}</a>` : esc(m.nombre)}</h3><span class="s">${[m.zona && esc(m.zona), cobra(y, m)].filter(Boolean).join(". ")}</span></div>${cifra(m)}<div class="ac"><a class="bt" href="/panel/equipo/nuevo?debajo=${m.id}" aria-label="${y.jefe ? "Añadir" : "Pedir"} a alguien debajo de ${esc(m.nombre)}">+ ${y.jefe ? "Añadir" : "Pedir"} debajo</a>${y.jefe ? `${b(m, "ver", "Ver su panel", "g")}<a class="bt" href="/panel/equipo/${m.id}">Editar</a>` : ""}</div></div>${abajo ? `<ul>${abajo}</ul>` : ""}</li>`; }).join("");
    const nuevo = ({ m }) => `<li style="background:#fff9e0;border-color:#f0cf55"><div class="fi"><div><h3 style="margin:0">${esc(m.nombre)}${inv(m)}</h3><span class="s">${[esc(m.correo), m.zona && esc(m.zona), m.padre !== y.id && `Debajo de ${esc(y.todos.get(m.padre)?.nombre)}`].filter(Boolean).join(". ")}</span></div><div></div><div class="ac">${y.jefe ? b(m, "aprobar", "Aprobar") + b(m, "rechazar", "Rechazar", "b") : "Esperando el visto bueno"}</div></div></li>`;
    return pagina("Equipo", `${ESTILO}<div class="cab"><div><h1>Equipo</h1><p class="s" style="margin:4px 0 0">${y.jefe ? "Tú lo ves todo. Cada canal ve lo suyo y lo de su gente, nunca lo de otros." : "Ves todo lo tuyo y lo de tu gente. Ellos solo ven lo suyo."}</p></div><a class="bt p" href="/panel/equipo/nuevo">${y.jefe ? "+ Añadir canal" : "+ Pedir un comercial"}</a></div>${l.length ? cifras([[l.length, l.length === 1 ? "persona en el equipo" : "personas en el equipo"], [total("sin"), "solicitudes sin atender entre todos"], [total("firma"), "en firma"], [total("si"), total("si") === 1 ? "contrato" : "contratos"]]) : ""}${pide.length ? `<h2 style="margin-top:0">${y.jefe ? "Esperan tu visto bueno" : "Has pedido añadir"}</h2><ul class="eq">${pide.map(nuevo).join("")}</ul>${l.length ? "<h2>En el equipo</h2>" : ""}` : ""}${l.length ? `<ul class="eq">${rama(y.id)}</ul>` : pide.length ? "" : vacio("Todavía no hay nadie", y.jefe ? "Añade tu primer canal o comercial." : "Pide tu primer comercial.")}${l.length ? `<p style="margin-top:22px"><a href="/panel/estudio#equipo">Ver cómo va cada uno con sus estudios</a></p>` : ""}${y.jefe && env.MODO === "prueba" ? hay ? `<form method="post" action="/panel/equipo/quitar-inventados"><button class="b">Quitar lo inventado</button></form>` : `<form method="post" action="/panel/equipo/inventar"><button class="g">Crear un equipo inventado para probar</button></form>` : ""}`);
  }
  if (p[0] === "nuevo") {
    // Con ?debajo=, el superior ya sale elegido. Quien no sea de los suyos se ignora
    const q = url.searchParams.get("debajo"), sobre = y.ids.includes(q) && q !== y.id && y.todos.get(q).estado !== "pedido" ? y.todos.get(q) : null, bajo = sobre ? ` debajo de ${sobre.nombre}` : "";
    if (!post) return y.jefe ? pagina("Añadir", `<a class="vo" href="/panel/equipo">‹ Equipo</a><h1>Añadir ${sobre ? `a alguien${esc(bajo)}` : "un canal"}</h1>${ficha(y, null, sobre?.id ?? y.id, "Añadir")}<p class="s" style="margin-top:20px">Al añadirlo aquí todavía no puede entrar: falta dar permiso a su correo en Cloudflare. Pídeselo a Claude cuando el bufete te diga qué tiene que firmar.</p>`)
      : pagina("Pedir", `<a class="vo" href="/panel/equipo">‹ Equipo</a><h1>Pedir un comercial nuevo${esc(bajo)}</h1><p>Se lo pasamos a quien lleva la web. Podrá entrar cuando dé el visto bueno.</p>${ficha(y, null, sobre?.id ?? y.id, "Enviar")}`);
    const d = leeFicha(await req.formData(), y);
    if (d.error) return mal(d.error);
    if (await ocupado(d, "")) return mal("Ese correo no se puede usar. Prueba con otro.");
    if (!y.jefe && y.ids.filter(x => y.todos.get(x).estado === "pedido").length >= 20) return mal("Tienes muchas peticiones esperando. Espera a que las revisen.");
    await env.DB.prepare("INSERT INTO miembros (id, padre, nombre, correo, zona, reparto, estado, inventado, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), d.padre, d.nombre, d.correo, d.zona, d.reparto, y.jefe ? "activo" : "pedido", y.todos.get(d.padre)?.inventado ?? 0, Date.now()).run();
    if (!y.jefe) await escribe(env, env.AVISO_PARA, `${y.nombre} quiere añadir a alguien a su equipo`, "Hola:", "Apruébalo o recházalo desde tu panel:", `${env.WEB}/panel/equipo`).catch(e => console.error("aviso de equipo", e.message));
    return vuelve("/panel/equipo");
  }
  if (!y.jefe) return no();
  if (["inventar", "quitar-inventados"].includes(p[0])) {
    if (!post || env.MODO !== "prueba") return no();
    await (p[0] === "inventar" ? inventa : quitaInventado)(env, y);
    return vuelve("/panel/equipo");
  }
  const m = y.todos.get(p[0]);
  if (!m) return no();
  const cambia = (de, a) => env.DB.prepare("UPDATE miembros SET estado = ? WHERE id = ? AND estado = ?").bind(a, m.id, de).run();
  if (m.estado === "pedido") {
    if (p[1] === "aprobar" && post) await cambia("pedido", "activo");
    else if (p[1] === "rechazar" && post) await env.DB.prepare("DELETE FROM miembros WHERE id = ? AND estado = 'pedido'").bind(m.id).run();
    else return no();
    return vuelve("/panel/equipo");
  }
  if (p[1] === "ver" && post) return vuelve("/panel", { "set-cookie": `${GALLETA}=${m.id}; Path=/panel; Max-Age=28800; Secure; HttpOnly; SameSite=Lax` });
  if (p[1] === "pausa" && post) { await cambia(m.estado, m.estado === "pausa" ? "activo" : "pausa"); return vuelve(`/panel/equipo/${m.id}`); }
  if (p[1] === "quitar") {
    if (!post) return pagina("Quitar", `<h1>¿Quitar a ${esc(m.nombre)}?</h1><p>Deja de tener acceso. Sus solicitudes, sus clientes, sus estudios y su gente pasan a ${m.padre ? esc(y.todos.get(m.padre)?.nombre) : "ti"}. Tendrás que revisar la comisión de su gente, porque cambia de superior. No se puede deshacer.</p><form method="post"><button class="b">Sí, quitar</button></form>`);
    await env.DB.batch(quita(env, m)); return vuelve("/panel/equipo");
  }
  if (p[1]) return no();
  if (!post) return pagina(m.nombre, `<a class="vo" href="/panel/equipo">‹ Equipo</a><h1>${esc(m.nombre)}</h1>${m.estado === "pausa" ? `<p class="av">En pausa: no puede entrar, ni su gente.</p>` : ""}${ficha(y, m, m.padre, "Guardar")}<form method="post" action="/panel/equipo/${m.id}/pausa"><button class="g">${m.estado === "pausa" ? "Quitar la pausa" : "Poner en pausa"}</button></form><form action="/panel/equipo/${m.id}/quitar"><button class="b">Quitar del equipo</button></form>`);
  const d = leeFicha(await req.formData(), y, m);
  if (d.error) return mal(d.error);
  if (await ocupado(d, m.id)) return mal("Ese correo ya está en el equipo.");
  await env.DB.prepare("UPDATE miembros SET padre = ?, nombre = ?, correo = ?, zona = ?, reparto = ? WHERE id = ?").bind(d.padre, d.nombre, d.correo, d.zona, d.reparto, m.id).run();
  if (d.correo !== m.correo) await env.DB.prepare("DELETE FROM aparatos WHERE correo = ?").bind(m.correo).run(); // puede ser ya otra persona
  return vuelve("/panel/equipo");
}
// Lo que tenía pasa a quien está por encima
const quita = (env, m) => [...["solicitudes", "clientes", "comparativas", "resultados"].map(t => env.DB.prepare(`UPDATE ${t} SET canal = (SELECT padre FROM miembros WHERE id = ?1) WHERE canal = ?1`).bind(m.id)),
  env.DB.prepare("UPDATE miembros SET padre = (SELECT padre FROM miembros WHERE id = ?1), reparto = NULL WHERE padre = ?1").bind(m.id), env.DB.prepare("DELETE FROM aparatos WHERE correo = (SELECT correo FROM miembros WHERE id = ?)").bind(m.id), env.DB.prepare("DELETE FROM ajustes WHERE instr(clave, 'oferta@' || ?1 || ':') = 1 OR clave = 'firma:' || ?1").bind(m.id), env.DB.prepare("DELETE FROM miembros WHERE id = ?").bind(m.id)];

// ---------- Equipo y solicitudes inventados, para probar ----------
async function inventa(env, y) {
  if ([...y.todos.values()].some(m => m.inventado)) return;
  const id = () => crypto.randomUUID(), norte = id(), l = [
    [norte, null, "Canal Norte de ejemplo", "norte", "Asturias, Cantabria"], [id(), norte, "Lucía, comercial de ejemplo", "lucia", "Gijón, 332, 333"], [id(), norte, "Mateo, comercial de ejemplo", "mateo", "Oviedo, 330"],
    [id(), null, "Canal Centro de ejemplo", "centro", "Madrid"]];
  const s = [["contrato", { nombre: "Carmen Inventada Gijón", correo: "carmen@example.com", telefono: "600000001", nif: "12345678Z", iban: "ES9121000418450200051332", firmaNombre: "Carmen Inventada Gijón", oferta: "Oferta de ejemplo", suministro: { cups: "ES0021000000000001RK", calle: "Calle Inventada", numero: "1", piso: "", cp: "33201", municipio: "Gijón" } }],
    ["llamada", { nombre: "Pepe Inventado", telefono: "600000002", cp: "33203", oferta: "Oferta de ejemplo" }], ["negocio", { nombre: "Bar Inventado", telefono: "600000003", cp: "28013", negocio: "Bar o restaurante", oferta: "Estudio con factura" }]];
  const ahora = Date.now();
  await env.DB.batch([...l.map(([i, padre, nombre, c, zona]) => env.DB.prepare("INSERT INTO miembros (id, padre, nombre, correo, zona, estado, inventado, creado) VALUES (?, ?, ?, ?, ?, 'activo', 1, ?)").bind(i, padre, nombre, `${c}@example.com`, zona, ahora)),
    ...s.map(([tipo, d]) => env.DB.prepare("INSERT INTO solicitudes (id, tipo, estado, modo, creada, avisada, token, datos) VALUES (?, ?, 'nueva', 'prueba', ?, 1, '', ?)").bind(id(), tipo, ahora, JSON.stringify({ ...d, texto: "ejemplo", inventada: true })))]);
}
async function quitaInventado(env, y) {
  const suyas = "SELECT id FROM solicitudes WHERE json_extract(datos, '$.inventada') = 1 AND modo = 'prueba'";
  await env.DB.batch([`DELETE FROM resultados WHERE ref IN (${suyas})`, `DELETE FROM pases WHERE ref IN (${suyas})`, "DELETE FROM solicitudes WHERE json_extract(datos, '$.inventada') = 1 AND modo = 'prueba'"].map(q => env.DB.prepare(q)));
  for (const m of [...y.todos.values()].filter(m => m.inventado)) await env.DB.batch(quita(env, m));
}

// ---------- Cabecera de cada página, según quién la mira ----------
export async function conMenu(r, y, url, req) {
  if (!(r.headers.get("content-type") || "").startsWith("text/html")) return r;
  const l = [["/panel", "Inicio"], ["/panel/solicitudes", "Solicitudes"], ["/panel/clientes", "Clientes"], ["/panel/avisos", "Avisos"], ["/panel/estudio", "Estudios"], ...y.jefe ? [["/panel/facturas", "Facturas"], ["/panel/analisis", "Análisis"]] : [], ["/panel/equipo", "Equipo"]];
  const x = url.pathname.split("/")[2], dentro = !x || x === "app" ? "" : x === "marcador" ? "/panel" : l.find(([u]) => u === `/panel/${x}`)?.[0] || "/panel/solicitudes"; // una solicitud está en /panel/<id>
  const nav = `<nav>${l.map(([u, t]) => `<a href="${u}"${url.pathname === u ? ' aria-current="page"' : u === dentro ? ' aria-current="true"' : ""}>${t}</a>`).join("")}${BAJA}</nav>`;
  const banda = y.como ? `<div style="display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;background:#052a1b;color:#fff;padding:10px max(4vw,16px);font:600 16px Figtree,sans-serif"><span>Estás viendo el panel de ${esc(y.nombre)}. Lo que hagas aquí cuenta de verdad.</span><form method="post" action="/panel/equipo/salir" style="margin:0"><button style="min-height:40px;padding:6px 14px;background:#fff;color:#06402a">Volver al mío</button></form></div>` : "";
  const h = new Headers(r.headers); h.delete("content-length"); h.delete("etag");
  const csp = politica(h.get("content-security-policy"), url.origin); if (csp) h.set("content-security-policy", csp);
  return new Response(conApp(await r.text()).replace(/<nav>[\s\S]*?<\/nav><\/header>/, () => `${nav}</header>${abre(req)}${banda}`).replace("<body>", y.jefe ? "<body>" : "<body data-equipo>"), { status: r.status, headers: h });
}
