// Buscador, filtros y páginas de las listas del panel. El servidor solo lee y dibuja una página cada vez.
import { llano } from "./equipo.js";
import { esc } from "./pagina.js";

export const POR_PAGINA = 30;
// Tienen que estar todas las palabras, en cualquier orden. Lleva un solo dato: palabras(q). Sin LIKE: D1 lo limita a 50 letras
export const contiene = columna => `NOT EXISTS (SELECT 1 FROM json_each(?) j WHERE instr(${columna}, j.value) = 0)`;
export const palabras = q => JSON.stringify(llano(String(q || "").slice(0, 100)).split(/\s+/).filter(Boolean).slice(0, 8));
export const uno = (v, valen) => valen.includes(v) ? v : "";
// Página pedida, sin pasarse de la última
export function hoja(n, pedida, por = POR_PAGINA) { const paginas = Math.max(1, Math.ceil(n / por)), p = Math.min(paginas, Math.max(1, Math.trunc(Number(pedida)) || 1)); return { p, paginas, por, salta: (p - 1) * por }; }

const ESTILO = `<style>.pes{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}.pes a{display:flex;gap:8px;align-items:center;min-height:44px;padding:8px 16px;border-radius:10px;background:#e3fbee;color:#052a1b;text-decoration:none;font-weight:600}.pes a:hover{background:#c9f5dd}.pes a[aria-current]{background:#06402a;color:#fff}.pes b{font-variant-numeric:tabular-nums}
form.bus{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;align-items:end;margin:0 0 20px}form.bus .q{grid-column:span 2}@media(max-width:560px){form.bus .q{grid-column:1/-1}}form.bus a{align-self:center;color:#087a45;font-weight:600}.pag{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;border-top:1px solid #cfe0d7;padding-top:16px;margin-top:0}.pag .bt{margin:0}</style>`;
const dir = (ruta, f) => { const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString(); return esc(ruta + (q ? `?${q}` : "")); };

// f: filtros puestos. pes: [nombre del filtro, [[valor, texto, cuántos]]]. campos: [[nombre, texto, [[valor, texto]]]]
export function cabecera(ruta, f, pista, [cual, pes], campos) {
  const hay = f.q || campos.some(([k]) => f[k]);
  return `${ESTILO}<div class="pes" role="group" aria-label="Estado">${pes.map(([v, t, n]) => `<a href="${dir(ruta, { ...f, [cual]: v })}"${f[cual] === v ? ' aria-current="page"' : ""}>${t} <b>${n}</b></a>`).join("")}</div>
<form class="bus" method="get" action="${ruta}" role="search">${f[cual] ? `<input type="hidden" name="${cual}" value="${esc(f[cual])}">` : ""}<label class="q">Buscar<input type="search" name="q" maxlength="100" value="${esc(f.q)}" placeholder="${pista}"></label>${campos.map(([k, t, op]) => `<label>${t}<select name="${k}">${op.map(([v, x]) => `<option value="${esc(v)}"${f[k] === v ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>`).join("")}<button>Buscar</button>${hay ? `<a href="${dir(ruta, { [cual]: f[cual] })}">Quitar filtros</a>` : ""}</form>`;
}
export function pie(ruta, f, h, n) {
  if (h.paginas < 2) return "";
  return `<div class="pag"><span>Del ${h.salta + 1} al ${Math.min(n, h.salta + h.por)} de ${n}</span>${h.p > 1 ? `<a class="bt" href="${dir(ruta, { ...f, p: h.p > 2 ? h.p - 1 : "" })}">Anteriores</a>` : ""}${h.p < h.paginas ? `<a class="bt" href="${dir(ruta, { ...f, p: h.p + 1 })}">Siguientes</a>` : ""}</div>`;
}
