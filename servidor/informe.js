// Informe de cada mañana para quien lleva la web: las cifras de ayer y las tareas pendientes. Solo totales, sin datos de clientes.
import { conversion, lee, ORIGENES, resume } from "./analisis.js";
import { diaES, enviaInterno, hoyES } from "./correo.js";
import { esc } from "./pagina.js";

const HORA = 8, HASTA = 12; // sale a las 08:00 de Madrid. Si falla, la tarea de cada hora lo intenta otra vez hasta mediodía
const masDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), nf = n => n.toLocaleString("es-ES", { useGrouping: "always" });
const largo = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

// Las mismas cuentas que el panel, para que las cifras coincidan
function cifras(datos) {
  const { cuenta, web, estudios } = resume(datos), de = c => web.filter(r => r.clase === c).length;
  return { visitas: cuenta("visita"), empiezan: cuenta("empieza"), comparan: cuenta("compara"), interes: cuenta("interes"), comparten: cuenta("comparte"), contrato: de("contrato"), llamada: de("llamada"), negocio: de("negocio"), estudios: conversion(estudios).total,
    origenes: Object.keys(ORIGENES).map(o => [ORIGENES[o], cuenta("visita", x => x.origen === o)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]) };
}
const FILAS = [["Visitas", "visitas"], ["Empiezan a rellenar su factura", "empiezan"], ["Comparan", "comparan"], ["Pulsan una oferta después de comparar", "interes"], ["Comparten una oferta", "comparten"], ["Piden contrato", "contrato"], ["Piden llamada", "llamada"], ["Piden estudio de negocio", "negocio"], ["Clientes con estudio tuyo", "estudios"], ["Contratos que has marcado", "marcados"]];

export async function datosInforme(env, hoy = hoyES()) {
  const modo = env.MODO === "real" ? "real" : "prueba", ayer = masDias(hoy, -1), tramos = [[ayer, ayer], [masDias(hoy, -7), ayer], [masDias(hoy, -14), masDias(hoy, -8)]];
  const c = await Promise.all(tramos.map(async ([desde, hasta]) => cifras(await lee(env, modo, { desde, hasta }))));
  const marcados = env.DB.prepare("SELECT coalesce(sum(contratos), 0) n FROM resultados WHERE resultado = 'contratado' AND doble = 0 AND (clase = 'estudio' OR modo = ?) AND cerrado BETWEEN ? AND ?");
  const r = await env.DB.batch([...tramos.map(t => marcados.bind(modo, ...t)),
    env.DB.prepare("SELECT count(*) n FROM solicitudes WHERE estado = 'nueva'"),
    env.DB.prepare("SELECT count(DISTINCT grupo) n FROM resultados WHERE resultado = 'pendiente' AND (clase = 'estudio' OR modo = ?)").bind(modo),
    env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'tareas'")]);
  c.forEach((x, i) => { x.marcados = r[i].results[0].n; });
  let tareas = null; try { tareas = JSON.parse(r[5].results[0]?.valor || "null"); } catch (e) { console.error("tareas", e.message); }
  return { modo, hoy, ayer, dia: c[0], semana: c[1], antes: c[2], nuevas: r[3].results[0].n, sinMarcar: r[4].results[0].n, tareas };
}

// Una tarea puede llevar "antes", el día límite: entonces se avisa de lo que queda, y las más urgentes van primero
function lista(l, hoy) {
  return (Array.isArray(l) ? l : []).filter(x => typeof x?.t === "string").map(x => { const n = x.antes ? Math.round((Date.parse(x.antes) - Date.parse(hoy)) / 864e5) : NaN; return { t: x.t, n, plazo: Number.isNaN(n) ? "" : n < 0 ? `el plazo acabó el ${diaES(x.antes)}` : n === 0 ? "es para hoy" : n === 1 ? "es para mañana" : `quedan ${n} días` }; })
    .sort((a, b) => (Number.isNaN(a.n) ? 1e9 : a.n) - (Number.isNaN(b.n) ? 1e9 : b.n));
}
const GRUPOS = [["Para ti", "pablo"], ["Las hace Claude", "claude"], ["Guardado hasta que lo pidas", "guardado"]];

export function correoInforme(env, d) {
  const { dia, semana, antes, tareas: T, hoy } = d, hayAntes = antes.visitas > 0, filas = FILAS.map(([t, k]) => [t, dia[k], semana[k], antes[k]]), pocos = T?.actualizada;
  const avisos = [d.nuevas && [`${nf(d.nuevas)} ${d.nuevas === 1 ? "solicitud sin atender" : "solicitudes sin atender"}`, "/panel/solicitudes?ver=nueva"], d.sinMarcar && [`${nf(d.sinMarcar)} ${d.sinMarcar === 1 ? "cliente sin marcar" : "clientes sin marcar"} como contratado o perdido`, "/panel/analisis/marcar"]].filter(Boolean);
  const prueba = d.modo === "prueba" ? "La web sigue en fase de prueba: las visitas y solicitudes son de prueba. Tus estudios sí son reales." : "", or = semana.origenes.slice(0, 5).map(([o, n]) => `${o} (${nf(n)})`).join(", ");
  const grupos = GRUPOS.map(([t, k]) => [t, lista(T?.[k], hoy)]).filter(g => g[1].length), sin = "La lista de tareas no está cargada.";
  const asunto = `Informe del ${largo(hoy)}: ${nf(dia.visitas)} ${dia.visitas === 1 ? "visita" : "visitas"} ayer`;
  const texto = [`Buenos días. Esto pasó ayer, ${largo(d.ayer)}.`, prueba, ...avisos.map(([t, u]) => `${t}: ${env.WEB}${u}`), "ESTADÍSTICAS (ayer / últimos 7 días)\n" + filas.map(f => `${f[0]}: ${nf(f[1])} / ${nf(f[2])}`).join("\n"), or && `De dónde vienen, últimos 7 días: ${or}.`, "TAREAS PENDIENTES", ...grupos.length ? grupos.map(([t, l]) => `${t}\n${l.map(x => `- ${x.t}${x.plazo ? ` (${x.plazo})` : ""}`).join("\n")}`) : [sin], pocos && `Lista actualizada el ${diaES(T.actualizada)}.`, `Análisis completo: ${env.WEB}/panel/analisis`].filter(Boolean).join("\n\n");
  const p = (x, s = "") => `<p style="margin:0 0 14px;${s}">${x}</p>`, h = x => `<h2 style="font-size:21px;line-height:1.2;margin:30px 0 10px">${x}</h2>`, cel = (x, s = "") => `<td align="right" style="padding:9px 0 9px 14px;border-top:1px solid #cfe0d7;${s}">${x}</td>`, cab = x => `<td align="right" style="padding:0 0 6px 14px;font-size:14px;color:#4a6458">${x}</td>`, a = (u, t) => `<a href="${env.WEB}${u}" style="color:#087a45;font-weight:bold">${t}</a>`;
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Informe</title></head><body style="margin:0;background:#ffffff;color:#052a1b;font:17px/1.5 Figtree,Helvetica,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td style="background:#1fe082;padding:18px 22px;font-size:23px;font-weight:bold">YoSíAhorro</td></tr><tr><td style="padding:24px 22px 34px">
<h1 style="font-size:28px;line-height:1.15;margin:0 0 10px">Buenos días</h1>${p(`Esto pasó ayer, ${largo(d.ayer)}.`)}${prueba ? p(prueba, "background:#ffe27a;border-radius:10px;padding:10px 14px") : ""}${avisos.length ? p(avisos.map(([t, u]) => a(u, t)).join("<br>")) : ""}
${h("Estadísticas de la web")}<table width="100%" cellpadding="0" cellspacing="0" style="font-size:16px"><tr><td></td>${cab("Ayer")}${cab("7 días")}${hayAntes ? cab("7 anteriores") : ""}</tr>${filas.map(f => `<tr><td style="padding:9px 0;border-top:1px solid #cfe0d7">${f[0]}</td>${cel(nf(f[1]), "font-weight:bold")}${cel(nf(f[2]))}${hayAntes ? cel(nf(f[3]), "color:#4a6458") : ""}</tr>`).join("")}</table>${or ? p(`<b>De dónde vienen (7 días):</b> ${or}.`, "margin-top:14px") : ""}${p(a("/panel/analisis", "Ver el análisis completo"), "margin-top:14px")}
${h("Tareas pendientes")}${grupos.length ? grupos.map(([t, l], i) => `<h3 style="font-size:17px;margin:${i ? 20 : 0}px 0 6px">${t}</h3><ul style="margin:0;padding:0 0 0 20px">${l.map(x => `<li style="margin:0 0 7px">${esc(x.t)}${x.plazo ? ` <b style="color:${x.n <= 3 ? "#b3261e" : "#087a45"}">(${x.plazo})</b>` : ""}</li>`).join("")}</ul>`).join("") : p(sin)}${pocos ? p(`Lista actualizada el ${esc(diaES(T.actualizada))}. Para cambiarla, díselo a Claude en el chat.`, "font-size:14px;color:#4a6458;margin-top:16px") : ""}
</td></tr></table></td></tr></table></body></html>`;
  return { asunto, texto, html };
}

const PON = "INSERT INTO ajustes (clave, valor) VALUES (?1, ?2) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor WHERE valor <> excluded.valor RETURNING clave";
// Las dos tareas programadas pasan por aquí. Sale una sola vez al día, y otra si alguien pone "informe:ahora" en ajustes
export async function informe(env, ahora = Date.now()) {
  if (!env.INFORME_PARA) return false;
  const hoy = hoyES(ahora), hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date(ahora)));
  const pedido = await env.DB.prepare("DELETE FROM ajustes WHERE clave = 'informe:ahora' RETURNING clave").first();
  // Se apunta antes de enviar, para que dos tareas a la vez no manden dos. Si no sale, se borra y se reintenta
  const toca = hora >= HORA && hora < HASTA && await env.DB.prepare(PON).bind("informe", hoy).first();
  if (!pedido && !toca) return false;
  try { const m = correoInforme(env, await datosInforme(env, hoy)); await enviaInterno(env, env.INFORME_PARA, pedido && !toca ? { ...m, asunto: `[Muestra] ${m.asunto}` } : m); return true; }
  catch (e) { console.error("informe", e.message); await env.DB.prepare(toca ? "DELETE FROM ajustes WHERE clave = 'informe'" : PON).bind(...toca ? [] : ["informe:ahora", "1"]).run(); return false; }
}
