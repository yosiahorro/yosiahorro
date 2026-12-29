// Marcador del mes: contratos y ahorro de cada uno. Cada persona ve el suyo y el de su gente, nunca el de otros.
import { hoyES, sumaMeses } from "./correo.js";
import { suyo } from "./equipo.js";
import { esc, pagina, vacio } from "./pagina.js";

const nf = n => n.toLocaleString("es-ES", { useGrouping: "always" }), nombreMes = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("es-ES", { month: "long", year: "numeric", timeZone: "Europe/Madrid" });
const mueve = (m, n) => sumaMeses(`${m}-01`, n).slice(0, 7);
const ESTILO = `<style>.mr{display:grid;gap:8px;counter-reset:m}.mr li{position:relative;display:grid;grid-template-columns:44px minmax(0,1fr) auto auto;gap:4px 20px;align-items:center;padding:12px 20px 16px 14px;border-radius:16px;background:#f1f5f3;overflow:hidden}.mr li.hay{background:#e3fbee}.mr .po{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:#fff;font:700 20px/1 Gabarito,sans-serif}.mr .n1 .po{background:#1fe082}.mr strong{font:700 20px/1.2 Gabarito,sans-serif;overflow-wrap:anywhere}.mr a{color:inherit}.mr .va{text-align:right;font-size:14px;line-height:1.3;color:#4a6458;min-width:84px}.mr .va b{display:block;font:700 26px/1.1 Gabarito,sans-serif;color:#052a1b;font-variant-numeric:tabular-nums}.mr i{position:absolute;left:0;bottom:0;height:5px;background:#1fe082;border-radius:0 5px 5px 0;animation:mr .7s ease-out}@keyframes mr{from{width:0}}@media(prefers-reduced-motion:reduce){.mr i{animation:none}}@media(max-width:560px){.mr li{grid-template-columns:38px minmax(0,1fr) auto;column-gap:12px;padding:12px 14px 16px 12px}.mr .po{width:38px;height:38px;grid-row:span 2}.mr strong{grid-column:2/-1;font-size:18px}.mr .va{text-align:left;min-width:0}.mr .va b{display:inline;font-size:20px;margin-right:4px}}</style>`;

async function puestos(env, y, mes) {
  const { results } = await env.DB.prepare(`SELECT canal, count(DISTINCT grupo) n, sum(max(coalesce(ahorro, 0), 0)) ahorro FROM resultados WHERE resultado = 'contratado' AND doble = 0 AND cerrado >= ? AND cerrado < ? AND ${suyo(y, "canal")} GROUP BY canal`).bind(`${mes}-01`, `${mueve(mes, 1)}-01`, y.v).all();
  const de = new Map(results.map(r => [r.canal, r])), l = [y.id, ...y.ids.filter(x => x !== y.id)].map(id => ({ id, nombre: id === y.id ? "Tú" : y.todos.get(id).nombre, ver: id === y.id || y.activo(id), n: de.get(id)?.n || 0, ahorro: de.get(id)?.ahorro || 0 })).filter(p => p.n || p.ver);
  l.sort((a, b) => b.n - a.n || b.ahorro - a.ahorro || a.nombre.localeCompare(b.nombre, "es"));
  l.forEach((p, i) => { const q = l[i - 1]; p.puesto = !p.n ? 0 : q && q.n === p.n && q.ahorro === p.ahorro ? q.puesto : i + 1; }); // empatados, mismo puesto
  return l;
}
const lista = (l, max) => `<ol class="mr" style="list-style:none;margin:0;padding:0">${l.map(p => `<li class="${p.n ? "hay" : ""}${p.puesto === 1 ? " n1" : ""}"><span class="po">${p.puesto ? `${p.puesto}.º` : "–"}</span><strong>${esc(p.nombre)}</strong><span class="va"><b>${nf(p.n)}</b>${p.n === 1 ? "contrato" : "contratos"}</span><span class="va"><b>${nf(p.ahorro)} €</b>de ahorro al año</span>${p.n ? `<i style="width:${Math.round(p.n / max * 100)}%"></i>` : ""}</li>`).join("")}</ol>`;

// En Inicio, los cinco primeros, y uno mismo aunque no esté entre ellos
export async function marcadorInicio(env, y) {
  const mes = hoyES().slice(0, 7), l = await puestos(env, y, mes), top = l.slice(0, 5), yo = l.find(p => p.id === y.id);
  if (!top.includes(yo)) top[4] = yo;
  return `${ESTILO}<div class="fi2"><h2>Marcador del mes</h2><a href="/panel/marcador">${l.length > 5 ? "Ver a todos" : "Ver otros meses"}</a></div>${lista(top, l[0].n)}`;
}
export async function paginaMarcador(env, y, url) {
  const este = hoyES().slice(0, 7), primero = mueve(este, -12), q = url.searchParams.get("mes") || "", mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(q) && q >= primero && q < este ? q : este;
  const l = await puestos(env, y, mes), n = l.reduce((s, p) => s + p.n, 0), ah = l.reduce((s, p) => s + p.ahorro, 0), ir = (m, t) => `<a class="bt" style="margin:0" href="/panel/marcador?mes=${m}">${t}</a>`;
  return pagina("Marcador", `${ESTILO}<a class="vo" href="/panel">‹ Inicio</a><div class="cab"><div><h1>Marcador de ${nombreMes(mes)}</h1><p class="s" style="margin:4px 0 0">${n ? `${nf(n)} ${n === 1 ? "contrato" : "contratos"} y ${nf(ah)} € de ahorro al año para los clientes` : mes === este ? "Todavía no hay contratos este mes" : "No se marcó ningún contrato"}</p></div><div class="mar">${mes > primero ? ir(mueve(mes, -1), "‹ Mes anterior") : ""}${mes < este ? ir(mueve(mes, 1), "Mes siguiente ›") : ""}</div></div>${n ? lista(l, l[0].n) : vacio(mes === este ? "El primero está por llegar" : "Sin contratos ese mes", "Cuenta cada contrato el día que se marca.")}<p class="s" style="margin-top:24px;max-width:75ch">Cuentan los marcados como «Contratado». El ahorro sale del estudio de cada cliente: un contrato sin estudio suma como contrato, pero no como ahorro.${y.ids.length > 1 || y.jefe ? " Cada persona ve su marcador y el de su gente." : ""}</p>`);
}
