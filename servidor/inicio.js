// Portada del panel: lo que cada uno tiene pendiente, y de un clic a la lista ya filtrada.
import { hoyES } from "./correo.js";
import { suyo } from "./equipo.js";
import { DIAS_COMPARATIVA } from "./estudio.js";
import { filaSolicitud } from "./index.js";
import { cifras, esc, hace, pagina, vacio } from "./pagina.js";

const ESTILO = `<style>.pen{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin:0 0 8px}.pen a{display:flex;flex-direction:column;gap:2px;min-height:158px;padding:20px 22px;border-radius:20px;background:#e3fbee;color:#052a1b;text-decoration:none;transition:box-shadow .15s}.pen a.ur{background:#ffe27a}.pen a.cero{background:#f1f5f3;color:#4a6458}.pen a:hover{box-shadow:0 10px 26px #052a1b26}.pen b{font:700 50px/1 Gabarito,sans-serif;font-variant-numeric:tabular-nums}.pen strong{font-size:17px;line-height:1.3}.pen span{font-size:15px;margin-top:auto;padding-top:8px}@media(max-width:560px){.pen{grid-template-columns:1fr 1fr;gap:10px}.pen a{min-height:150px;padding:16px}.pen b{font-size:38px}.pen strong{font-size:16px}.pen span{font-size:14px}}.fi2{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:baseline;justify-content:space-between;margin:34px 0 14px}.fi2 h2{margin:0}.fi2 a{color:#087a45;font-weight:600}</style>`;

export async function inicio(env, y) {
  const uno = (q, ...v) => env.DB.prepare(q).bind(...v).first(), nada = { n: 0 }, ahora = Date.now(), viven = ahora - DIAS_COMPARATIVA * 864e5, hoy = hoyES();
  const [sol, est, fir, avi, mes, crm, ult] = await Promise.all([
    uno(`SELECT count(*) n, min(creada) desde FROM solicitudes WHERE estado = 'nueva' AND ${suyo(y, "canal")}`, y.v),
    uno(`SELECT count(DISTINCT r.grupo) n, min(c.creada) desde FROM comparativas c JOIN resultados r ON r.ref = c.id WHERE r.resultado = 'pendiente' AND c.creada >= ? AND ${suyo(y, "c.canal")}`, viven, y.v),
    uno(`SELECT count(*) n, min(cerrado) desde FROM resultados WHERE resultado = 'firma' AND ${suyo(y, "canal")}`, y.v),
    uno(`SELECT count(*) n FROM avisos a JOIN clientes c ON c.id = a.cliente WHERE a.estado = 'preparado' AND ${suyo(y, "c.canal")}`, y.v),
    uno(`SELECT count(CASE WHEN clase <> 'estudio' AND dia >= ?1 THEN 1 END) sol, count(CASE WHEN clase = 'estudio' AND dia >= ?1 THEN 1 END) est, count(DISTINCT CASE WHEN resultado = 'contratado' AND cerrado >= ?1 THEN grupo END) si FROM resultados WHERE resultado <> 'excluido' AND ${suyo(y, "canal").replace("?", "?2")}`, `${hoy.slice(0, 8)}01`, y.v),
    y.jefe ? uno("SELECT count(*) n FROM envios WHERE estado IN ('rechazado', 'revisar') OR accion = 1") : nada,
    env.DB.prepare(`SELECT s.id, s.tipo, s.estado, s.modo, s.creada, s.canal, s.datos, c.estado crm, c.situacion, c.accion FROM solicitudes s LEFT JOIN envios c ON c.solicitud = s.id WHERE s.estado = 'nueva' AND ${suyo(y, "s.canal")} ORDER BY s.creada LIMIT 6`).bind(y.v).all(),
  ]);
  const pide = y.ids.filter(x => y.todos.get(x).estado === "pedido").length, dia = est.desde ? Math.max(0, Math.ceil((est.desde - viven) / 864e5)) : 0, enFirma = fir.desde ? Math.round((Date.parse(hoy) - Date.parse(fir.desde)) / 864e5) : 0;
  // Amarillo: lleva más de dos días esperando, un estudio está a punto de borrarse o una firma se retrasa
  const caja = (n, uno, varios, pie, u, urge) => `<a href="${u}" class="${n ? urge ? "ur" : "" : "cero"}"><b>${n}</b><strong>${n === 1 ? uno : varios}</strong><span>${n ? pie : "Todo al día"}</span></a>`;
  const fechaHoy = new Date(ahora).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" });
  return pagina("Inicio", `${ESTILO}<div class="cab"><div><h1>${y.jefe ? "Lo que tienes pendiente" : `Hola, ${esc(y.nombre)}`}</h1><p class="s" style="margin:4px 0 0">Hoy es ${fechaHoy}</p></div><a class="bt p" href="/panel/estudio#nuevo">+ Nuevo estudio</a></div>
<div class="pen">${caja(sol.n, "solicitud sin atender", "solicitudes sin atender", sol.desde && `La más antigua, ${hace(sol.desde)}`, "/panel/solicitudes?ver=nueva&amp;orden=antes", sol.desde < ahora - 2 * 864e5)}${caja(est.n, "cliente con estudio sin marcar", "clientes con estudio sin marcar", dia > 1 ? `El primero se borra en ${dia} días` : "El primero se borra hoy o mañana", "/panel/estudio#sin-marcar", dia <= 2)}${caja(fir.n, "enviado a firma", "enviados a firma", enFirma > 1 ? `El más antiguo, hace ${enFirma} días` : "Enviados hace poco", "/panel/clientes?ver=firma", enFirma > 5)}${caja(avi.n, "aviso de ahorro por revisar", "avisos de ahorro por revisar", "Salen cuando das el visto bueno", "/panel/avisos")}${y.jefe && crm.n ? caja(crm.n, "contrato que mirar en el CRM", "contratos que mirar en el CRM", "No ha entrado bien o piden corregir algo", "/panel/solicitudes?crm=mal", true) : ""}${y.jefe && pide ? caja(pide, "persona espera tu visto bueno", "personas esperan tu visto bueno", "Quieren entrar en el equipo", "/panel/equipo", true) : ""}</div>
<div class="fi2"><h2>Este mes</h2>${y.jefe ? `<a href="/panel/analisis?p=mes">Ver el análisis</a>` : ""}</div>${cifras([[mes.sol, mes.sol === 1 ? "solicitud" : "solicitudes"], [mes.est, mes.est === 1 ? "estudio" : "estudios"], [mes.si, mes.si === 1 ? "contrato" : "contratos", "/panel/clientes?ver=contratado"]])}
<div class="fi2"><h2>Las que más llevan esperando</h2>${sol.n > ult.results.length ? `<a href="/panel/solicitudes?ver=nueva&amp;orden=antes">Ver las ${sol.n}</a>` : ""}</div>${ult.results.length ? `<ul class="fs">${ult.results.map(s => filaSolicitud(y, s, `<form method="post" action="/panel/${s.id}/hecha"><input type="hidden" name="vuelve" value="inicio"><button class="g" name="a" value="hecha">Hecha</button></form>`)).join("")}</ul>` : vacio("No te espera nadie", "Todas las solicitudes están atendidas.")}`);
}
