// Correo de aviso a un cliente: el texto, el diseño y el envío.
import { slug } from "./calculo.js";
import { esc } from "./pagina.js";

export const euros = n => Math.round(n).toLocaleString("es-ES", { useGrouping: "always" }) + " €";
export const hoyES = (t = Date.now()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(t));
export const diaES = d => d ? d.split("-").reverse().join("/") : "";
export const nombreDe = o => `${o.compania}, ${o.tarifa}`;
export function sumaMeses(dia, n) { const [a, m, d] = dia.split("-").map(Number), fin = new Date(Date.UTC(a, m + n, 0)).getUTCDate(); return new Date(Date.UTC(a, m - 1 + n, Math.min(d, fin))).toISOString().slice(0, 10); }

// Los clientes de verdad solo reciben correos con las tres llaves puestas. La clave de Brevo es un secreto de Cloudflare.
export const puedeEnviar = env => env.MODO === "real" && env.ENVIO_CLIENTES === "si" && !!env.BREVO_CLAVE;

function enlace(env, c, a) {
  const o = a.oferta, d = c.consumo, factor = d.dias / 365, n = x => Math.round(x * 100), k = c.energia;
  const v = k === "luz" ? [d.p1, d.p2, d.c1, d.c2, d.c3, d.dias, a.antes * factor, d.uno ? 1 : 0] : [d.fijo, d.kwh, d.dias, a.antes * factor, Number(d.peaje.slice(3))];
  return `${env.WEB}/oferta/${k}-${Math.round(a.antes)}-${Math.round(a.despues)}-${Math.round(a.antes - a.despues)}-${slug(o)}#ver-${k}-${v.map(n).join("-")}-t${n(a.despues * factor)}-${slug(o)}`;
}

// La estabilidad solo se menciona si de verdad alarga el tiempo de precio fijo de esa persona
function estabilidad(c, o, hoy) {
  const meses = Number(o.duracion);
  if (!meses) return "";
  if (c.estado !== "contratado" || !c.contratada) return `Además, tendrías el precio fijo durante ${meses} meses.`;
  const acaba = c.tarifa?.duracion && sumaMeses(c.contratada, Number(c.tarifa.duracion));
  if (!acaba || sumaMeses(hoy, meses) <= acaba) return "";
  return acaba <= hoy ? `Además, volverías a tener el precio fijo durante ${meses} meses.` : `Además, ganas tranquilidad: tendrías el precio fijo durante ${meses} meses más. El de ahora termina el ${diaES(acaba)}.`;
}

export function mensaje(env, c, a, hoy = hoyES()) {
  const o = a.oferta, ahorro = euros(a.antes - a.despues), actual = c.estado === "contratado" ? "tu tarifa actual" : c.tarifa ? `${nombreDe(c.tarifa)}, la que miraste` : "lo que pagas ahora";
  const hola = `Hola${c.nombre ? `, ${c.nombre}` : ""}:`, intro = `Nos pediste que te avisáramos si aparecía una tarifa de ${c.energia} que mejorase la tuya. Ha aparecido.`;
  const extra = [estabilidad(c, o, hoy), c.estado === "contratado" && c.permanencia > hoy ? `Tu permanencia termina el ${diaES(c.permanencia)}. Podemos preparar el cambio para después de ese día.` : ""].filter(Boolean);
  const letra = `${o.permanencia ? `Permanencia de ${o.permanencia} meses` : "Sin permanencia"}. Cálculo estimado con el consumo que nos diste, impuestos incluidos.${o.hasta ? ` Oferta válida hasta el ${diaES(o.hasta)}.` : ""}`;
  const ver = enlace(env, c, a), baja = `${env.WEB}/baja/${c.token}`, legal = `${env.WEB}/legal/aviso-legal.html`;
  const pie = "Comunicación comercial de YoSíAhorro. La recibes porque marcaste la casilla de avisos. Como mucho, te escribimos una vez al mes.";
  const p = (x, s = "") => `<p style="margin:0 0 16px;${s}">${x}</p>`, celda = (t, v, s) => `<td width="50%" style="padding:14px 16px;${s}"><span style="font-size:14px">${esc(t)}</span><br><b style="font-size:24px">${v}</b><br><span style="font-size:14px">al año</span></td>`;
  return {
    asunto: `Puedes pagar ${ahorro} menos al año en ${c.energia}`,
    texto: `${hola}\n\n${intro}\n\n${nombreDe(o)}: unos ${euros(a.despues)} al año, en vez de ${euros(a.antes)} con ${actual}. Son ${ahorro} menos al año.\n\n${extra.map(x => x + "\n\n").join("")}${letra}\n\nMira la oferta: ${ver}\n\nSi te interesa, contesta a este correo y te preparamos el contrato.\n\n${pie}\nDarte de baja: ${baja}\nQuiénes somos: ${legal}`,
    html: `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>YoSíAhorro</title></head><body style="margin:0;background:#ffffff;color:#052a1b;font:17px/1.5 Figtree,Helvetica,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#1fe082;padding:24px 24px 28px;color:#052a1b"><b style="font-size:20px">YoSíAhorro</b><div style="font-size:42px;line-height:1.1;font-weight:bold;margin-top:26px">${ahorro} menos</div><div style="font-size:19px">al año en tu ${c.energia === "gas" ? "gas" : "luz"}</div></td></tr>
<tr><td style="padding:26px 24px">${p(esc(hola))}${p(esc(intro))}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>${celda(`Con ${actual}`, euros(a.antes), "background:#eef3f0;vertical-align:top")}${celda(`Con ${nombreDe(o)}`, euros(a.despues), "background:#c9f8df;vertical-align:top")}</tr></table>
${extra.map(x => p(esc(x))).join("")}<p style="margin:0 0 18px"><a href="${esc(ver)}" style="display:inline-block;background:#06402a;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:10px">Ver la oferta</a></p>${p("Si te interesa, contesta a este correo y te preparamos el contrato.")}${p(esc(letra), "font-size:14px;color:#4a6458")}</td></tr>
<tr><td style="padding:18px 24px 30px;border-top:1px solid #cfe0d7;font-size:14px;color:#4a6458">${esc(pie)}<br><a href="${baja}" style="color:#087a45">Darme de baja</a> &nbsp; <a href="${legal}" style="color:#087a45">Quiénes somos</a></td></tr></table></td></tr></table></body></html>`,
    baja,
  };
}

// Un cliente de prueba nunca hace salir un correo a otra persona: va siempre a quien lleva la web
export async function envia(env, c, a, soloPrueba = false) {
  const m = mensaje(env, c, a), cab = { "List-Unsubscribe": `<${m.baja}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, de = { email: env.CORREO_CLIENTES, name: "YoSíAhorro" };
  if (soloPrueba || c.modo !== "real") return void await env.CORREO.send({ from: de, to: env.AVISO_PARA, subject: `[Prueba] ${m.asunto}`, text: m.texto, html: m.html, headers: cab });
  if (!puedeEnviar(env)) throw new Error("envío a clientes apagado");
  const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": env.BREVO_CLAVE, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: de, to: [{ email: c.correo }], replyTo: { email: env.CORREO_CLIENTES }, subject: m.asunto, htmlContent: m.html, textContent: m.texto, headers: cab }) });
  if (!r.ok) throw Object.assign(new Error(`Brevo ${r.status}`), { espera: [401, 402, 403, 429].includes(r.status) || r.status >= 500 }); // el fallo no es de este cliente
}
