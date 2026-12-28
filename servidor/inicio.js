// Portada del panel: lo que cada uno tiene pendiente, y de un clic a la lista ya filtrada.
import { deQuien, suyo } from "./equipo.js";
import { DIAS_COMPARATIVA } from "./estudio.js";
import { lugarDe } from "./lugar.js";
import { esc, pagina } from "./pagina.js";

const ESTILO = `<style>.ini{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:space-between;margin-bottom:22px}.ini h1{margin:0}.ini .bt{margin:0;display:flex;align-items:center}.pen{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin:0 0 8px}.pen a{display:flex;flex-direction:column;gap:2px;min-height:148px;padding:18px 20px;border-radius:18px;background:#e3fbee;color:#052a1b;text-decoration:none}.pen a.si{background:#06402a;color:#fff}.pen a.ur{background:#ffe27a;color:#052a1b}.pen a:hover{outline:3px solid #1fe082}.pen b{font:700 46px/1 Gabarito,sans-serif}.pen .si b{color:#1fe082}.pen strong{font-size:17px}.pen span{font-size:15px;margin-top:auto}</style>`;
const hace = t => { const h = Math.floor((Date.now() - t) / 36e5), d = Math.floor(h / 24); return d ? `hace ${d} ${d === 1 ? "día" : "días"}` : h ? `hace ${h} ${h === 1 ? "hora" : "horas"}` : "hace un momento"; };

export async function inicio(env, y, TIPO) {
  const uno = (q, ...v) => env.DB.prepare(q).bind(...v).first(), nada = { n: 0 }, viven = Date.now() - DIAS_COMPARATIVA * 864e5;
  const [sol, est, avi, crm, ult] = await Promise.all([
    uno(`SELECT count(*) n, min(creada) desde FROM solicitudes WHERE estado = 'nueva' AND ${suyo(y, "canal")}`, y.v),
    uno(`SELECT count(DISTINCT r.grupo) n, min(c.creada) desde FROM comparativas c JOIN resultados r ON r.ref = c.id WHERE r.resultado = 'pendiente' AND c.creada >= ? AND ${suyo(y, "c.canal")}`, viven, y.v),
    uno(`SELECT count(*) n FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE a.estado = 'preparado' AND ${suyo(y, "c.canal")}`, y.v),
    y.jefe ? uno("SELECT count(*) n FROM envios WHERE estado IN ('rechazado', 'revisar') OR accion = 1") : nada,
    env.DB.prepare(`SELECT id, tipo, creada, canal, datos FROM solicitudes WHERE estado = 'nueva' AND ${suyo(y, "canal")} ORDER BY creada LIMIT 5`).bind(y.v).all(),
  ]);
  const pide = y.ids.filter(x => y.todos.get(x).estado === "pedido").length, dia = est.desde ? Math.max(0, Math.ceil((est.desde - viven) / 864e5)) : 0;
  // Amarillo: lleva más de dos días esperando, o un estudio está a punto de borrarse
  const caja = (n, uno, varios, pie, u, urge) => `<a href="${u}" class="${n ? urge ? "ur" : "si" : ""}"><b>${n}</b><strong>${n === 1 ? uno : varios}</strong><span>${n ? pie : "Todo al día"}</span></a>`;
  return pagina("Inicio", `${ESTILO}<div class="ini"><h1>${y.jefe ? "Lo que tienes pendiente" : `Hola, ${esc(y.nombre)}`}</h1><a class="bt p" href="/panel/estudio#nuevo">+ Nuevo estudio</a></div>
<div class="pen">${caja(sol.n, "solicitud sin atender", "solicitudes sin atender", sol.desde && `La más antigua, ${hace(sol.desde)}`, "/panel/solicitudes?ver=nueva", sol.desde < Date.now() - 2 * 864e5)}${caja(est.n, "cliente con estudio sin marcar", "clientes con estudio sin marcar", dia > 1 ? `El primero se borra en ${dia} días` : "El primero se borra hoy o mañana", "/panel/estudio#sin-marcar", dia <= 2)}${caja(avi.n, "aviso de ahorro por revisar", "avisos de ahorro por revisar", "Salen cuando das el visto bueno", "/panel/avisos")}${y.jefe && crm.n ? caja(crm.n, "contrato que mirar en el CRM", "contratos que mirar en el CRM", "No ha entrado bien o piden corregir algo", "/panel/solicitudes?crm=mal", true) : ""}${y.jefe && pide ? caja(pide, "persona espera tu visto bueno", "personas esperan tu visto bueno", "Quieren entrar en el equipo", "/panel/equipo", true) : ""}</div>
${ult.results.length ? `<h2>Las que más llevan esperando</h2><ul>${ult.results.map(s => { const d = JSON.parse(s.datos), l = lugarDe(d), q = deQuien(y, s.canal); return `<li><a class="f" href="/panel/${s.id}"><b>${TIPO[s.tipo]}</b><span>${esc(d.nombre || d.titular?.nombre || d.correo)}${l ? `<br>${esc(l.texto)}` : ""}</span><span>${q ? `<b>${esc(q)}</b><br>` : ""}${hace(s.creada)}</span></a></li>`; }).join("")}</ul>` : ""}`);
}
