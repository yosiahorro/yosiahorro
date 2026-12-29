// Correo de aviso a un cliente: el texto, el diseño y el envío.
import { slug } from "./calculo.js";
import { esc } from "./pagina.js";

export const euros = n => Math.round(n).toLocaleString("es-ES", { useGrouping: "always" }) + " €";
export const hoyES = (t = Date.now()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(t));
export const diaES = d => d ? d.split("-").reverse().join("/") : "";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// Mes al que corresponden los precios de una tarifa variable
export const mesDe = o => { const [a, m] = (o.mesPrecio || hoyES()).split("-"); return `${MESES[m - 1]} de ${a}`; };
export const nombreDe = o => `${o.compania}, ${o.tarifa}`;
export function sumaMeses(dia, n) { const [a, m, d] = dia.split("-").map(Number), fin = new Date(Date.UTC(a, m + n, 0)).getUTCDate(); return new Date(Date.UTC(a, m - 1 + n, Math.min(d, fin))).toISOString().slice(0, 10); }

// BREVO_LISTO pasa a "si" cuando un correo enviado por Brevo llega a Gmail. Hasta entonces, las pruebas salen por Cloudflare.
// La clave de Brevo es un secreto de Cloudflare. Los clientes de verdad solo reciben correos con todo puesto.
const brevoListo = env => env.BREVO_LISTO === "si" && !!env.BREVO_CLAVE;
export const puedeEnviar = env => env.MODO === "real" && env.ENVIO_CLIENTES === "si" && brevoListo(env);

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
  if (c.tarifa?.variable) return `Además, pasarías a tener el precio fijo durante ${meses} meses.`;
  const acaba = c.tarifa?.duracion && sumaMeses(c.contratada, Number(c.tarifa.duracion));
  if (!acaba || sumaMeses(hoy, meses) <= acaba) return "";
  return acaba <= hoy ? `Además, volverías a tener el precio fijo durante ${meses} meses.` : `Además, ganas tranquilidad: tendrías el precio fijo durante ${meses} meses más. El de ahora termina el ${diaES(acaba)}.`;
}

export function mensaje(env, c, a, hoy = hoyES()) {
  const o = a.oferta, suya = c.tarifa?.variable, vario = o.variable || suya, ahorro = euros(a.antes - a.despues), actual = c.estado === "contratado" ? "tu tarifa actual" : c.tarifa ? `${nombreDe(c.tarifa)}, la que miraste` : "lo que pagas ahora";
  const hola = `Hola${c.nombre ? `, ${c.nombre}` : ""}:`, intro = `Nos pediste que te avisáramos si aparecía una tarifa de ${c.energia} que mejorase la tuya. Ha aparecido.`;
  // Con un precio variable, el ahorro nunca se presenta como seguro
  const riesgo = [o.variable && `El precio de ${nombreDe(o)} es variable: cambia cada mes y puede subir. El cálculo usa sus precios de ${mesDe(o)}, así que el ahorro no está garantizado.`,
    suya && `Tu tarifa ${nombreDe(c.tarifa)} es de precio variable. Hemos usado sus últimos precios, así que el ahorro real puede ser mayor o menor.`].filter(Boolean);
  const extra = [...riesgo, estabilidad(c, o, hoy), c.estado === "contratado" && c.permanencia > hoy ? `Tu permanencia termina el ${diaES(c.permanencia)}. Podemos preparar el cambio para después de ese día.` : ""].filter(Boolean);
  if (o.descuento) extra.push(`El precio de la potencia lleva un ${o.descuento} % de descuento que solo dura el primer año. Después sube.`);
  const letra = `${o.permanencia ? `Permanencia de ${o.permanencia} meses` : "Sin permanencia"}. Cálculo estimado con el consumo que nos diste, impuestos incluidos.${o.hasta ? ` Oferta válida hasta el ${diaES(o.hasta)}.` : ""}`;
  const ver = enlace(env, c, a), baja = `${env.WEB}/baja/${c.token}`, legal = `${env.WEB}/legal/aviso-legal.html`;
  const pie = "Comunicación comercial de YoSíAhorro. La recibes porque marcaste la casilla de avisos. Como mucho, te escribimos una vez al mes.";
  const p = (x, s = "") => `<p style="margin:0 0 16px;${s}">${x}</p>`, celda = (t, v, s) => `<td width="50%" style="padding:14px 16px;${s}"><span style="font-size:14px">${esc(t)}</span><br><b style="font-size:24px">${v}</b><br><span style="font-size:14px">al año</span></td>`;
  return {
    asunto: vario ? `Podrías pagar ${ahorro} menos al año en ${c.energia}` : `Puedes pagar ${ahorro} menos al año en ${c.energia}`,
    texto: `${hola}\n\n${intro}\n\n${nombreDe(o)}: unos ${euros(a.despues)} al año, en vez de ${euros(a.antes)} con ${actual}. ${vario ? "Serían" : "Son"} ${ahorro} menos al año.\n\n${extra.map(x => x + "\n\n").join("")}${letra}\n\nMira la oferta: ${ver}\n\nSi te interesa, contesta a este correo y te preparamos el contrato.\n\n${pie}\nDarte de baja: ${baja}\nQuiénes somos: ${legal}`,
    html: `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>YoSíAhorro</title></head><body style="margin:0;background:#ffffff;color:#052a1b;font:17px/1.5 Figtree,Helvetica,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#1fe082;padding:24px 24px 28px;color:#052a1b"><b style="font-size:20px">YoSíAhorro</b><div style="font-size:42px;line-height:1.1;font-weight:bold;margin-top:26px">${ahorro} menos</div><div style="font-size:19px">al año en tu ${c.energia === "gas" ? "gas" : "luz"}${vario ? ", estimado con un precio variable" : ""}</div></td></tr>
<tr><td style="padding:26px 24px">${p(esc(hola))}${p(esc(intro))}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>${celda(`Con ${actual}`, euros(a.antes), "background:#eef3f0;vertical-align:top")}${celda(`Con ${nombreDe(o)}`, euros(a.despues), "background:#c9f8df;vertical-align:top")}</tr></table>
${extra.map(x => p(esc(x))).join("")}<p style="margin:0 0 18px"><a href="${esc(ver)}" style="display:inline-block;background:#06402a;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:10px">Ver la oferta</a></p>${p("Si te interesa, contesta a este correo y te preparamos el contrato.")}${p(esc(letra), "font-size:14px;color:#4a6458")}</td></tr>
<tr><td style="padding:18px 24px 30px;border-top:1px solid #cfe0d7;font-size:14px;color:#4a6458">${esc(pie)}<br><a href="${baja}" style="color:#087a45">Darme de baja</a> &nbsp; <a href="${legal}" style="color:#087a45">Quiénes somos</a></td></tr></table></td></tr></table></body></html>`,
    baja,
  };
}

async function brevo(env, metodo, ruta, cuerpo) {
  const r = await fetch(`https://api.brevo.com/v3/${ruta}`, { method: metodo, headers: { "api-key": env.BREVO_CLAVE, accept: "application/json", ...(cuerpo && { "content-type": "application/json" }) }, body: cuerpo && JSON.stringify(cuerpo) });
  // "espera": el fallo es de la cuenta o del servicio, no de este cliente
  if (!r.ok) throw Object.assign(new Error(`Brevo ${r.status}`), { estado: r.status, espera: [401, 402, 403, 429].includes(r.status) || r.status >= 500 });
  return r.status === 204 ? null : r.json();
}

// Un cliente de prueba nunca hace salir un correo a otra persona: va siempre a quien lleva la web
export async function envia(env, c, a, soloPrueba = false) {
  const m = mensaje(env, c, a), prueba = soloPrueba || c.modo !== "real", para = prueba ? env.AVISO_PARA : c.correo, asunto = prueba ? `[Prueba] ${m.asunto}` : m.asunto;
  if (!prueba && !puedeEnviar(env)) throw new Error("envío a clientes apagado");
  const cab = { "List-Unsubscribe": `<${m.baja}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, de = { email: env.CORREO_CLIENTES, name: "YoSíAhorro" };
  if (!brevoListo(env)) return void await env.CORREO.send({ from: de, to: para, subject: asunto, text: m.texto, html: m.html, headers: cab });
  await brevo(env, "POST", "smtp/email", { sender: de, to: [{ email: para }], replyTo: de, subject: asunto, htmlContent: m.html, textContent: m.texto, headers: cab });
}

// Correo para quien lleva la web, no para clientes. Sale por Brevo porque Cloudflare solo escribe a direcciones verificadas.
// Si Brevo falla, va por Cloudflare a AVISO_PARA, el buzón donde acaban todas las direcciones.
export async function enviaInterno(env, para, m) {
  const de = { email: env.AVISO_DESDE, name: "YoSíAhorro" };
  if (brevoListo(env)) try { return void await brevo(env, "POST", "smtp/email", { sender: de, to: [{ email: para }], subject: m.asunto, htmlContent: m.html, textContent: m.texto }); } catch (e) { console.error("correo interno por Brevo", e.message); }
  await env.CORREO.send({ from: de, to: env.AVISO_PARA, subject: m.asunto, text: m.texto, html: m.html });
}

// El enlace para firmar. Lo pide alguien desde el panel para un cliente suyo, así que no depende de ENVIO_CLIENTES, que es para los avisos.
// En pruebas va siempre a quien lleva la web. No lleva DNI, cuenta, dirección ni CUPS: solo se ven tras comprobar quién es
export async function enviaFirma(env, { nombre, correo, oferta, energia, suministros: l0, modo, caduca, enlace, de: quien, falta: tiene }) {
  const prueba = modo !== "real" || env.MODO !== "real", hasta = new Date(caduca).toLocaleString("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  if (!prueba && !brevoListo(env)) throw new Error("envío a clientes sin configurar");
  const asunto = `${prueba ? "[Prueba] " : ""}Revisa tus datos y firma para ${l0 ? `tus contratos de ${["luz", "gas"].filter(e => l0.includes(e)).join(" y ")}` : `tu contrato de ${energia}`}`, mano = ["tu DNI", ...l0 ? l0.every((_, i) => tiene.includes(`factura-${i + 1}`)) ? [] : ["una factura de cada suministro"] : tiene.includes("factura") ? [] : ["tu factura"], "tu número de cuenta"];
  const l = [`Hola, ${nombre}:`, `${quien ? `${quien}, de YoSíAhorro, te ha preparado` : "Te hemos preparado"} ${l0 ? `el cambio de ${oferta.replace(" con ", " a ").replace(/^(\d+ sum)/, l0.length > 1 ? "tus $1" : "$1")}` : `el cambio a ${oferta}`}. Para seguir, revisa tus datos y firma la autorización. Se hace desde el móvil.`];
  const m = [`Ten a mano ${mano.slice(0, -1).join(", ")} y ${mano.at(-1)}.`, "Para abrirlo te pediremos las 4 últimas cifras de tu móvil.", `El enlace vale hasta el ${hasta} y sirve para una sola firma.`, l0 ? "Firmas una sola vez para todos. Esta firma no contrata nada: los contratos te llegarán aparte y solo valdrán si los firmas." : "Esta firma no contrata nada. El contrato te llegará aparte y solo valdrá si lo firmas."], pie = "Si no esperabas este correo, no hagas nada. No reenvíes el enlace a nadie.", legal = `${env.WEB}/legal/privacidad.html`;
  const p = x => `<p style="margin:0 0 14px">${esc(x)}</p>`;
  const texto = `${l.join("\n\n")}\n\nRevisar y firmar: ${enlace}\n\n${m.join("\n\n")}\n\n${pie}\nPrivacidad: ${legal}`;
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#ffffff;color:#052a1b;font:17px/1.5 Figtree,Helvetica,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td bgcolor="#1fe082" style="background:#1fe082;padding:20px 24px"><img src="${env.WEB}/logo-correo.png" width="196" height="40" alt="YoSíAhorro" style="display:block;border:0;color:#052a1b;font:bold 24px/40px Helvetica,Arial,sans-serif"></td></tr><tr><td style="padding:26px 24px">${l.map(p).join("")}<p style="margin:20px 0 22px"><a href="${esc(enlace)}" style="display:inline-block;background:#06402a;color:#ffffff;text-decoration:none;font-weight:bold;padding:15px 26px;border-radius:10px">Revisar y firmar</a></p>${m.map(p).join("")}</td></tr><tr><td style="padding:18px 24px 30px;border-top:1px solid #cfe0d7;font-size:14px;color:#4a6458">${esc(pie)}<br><a href="${legal}" style="color:#087a45">Qué hacemos con tus datos</a></td></tr></table></td></tr></table></body></html>`;
  const de = { email: env.CORREO_CLIENTES || env.AVISO_DESDE, name: "YoSíAhorro" }, para = prueba ? env.AVISO_PARA : correo;
  if (!brevoListo(env)) return void await env.CORREO.send({ from: de, to: para, subject: asunto, text: texto, html });
  await brevo(env, "POST", "smtp/email", { sender: de, to: [{ email: para }], replyTo: de, subject: asunto, htmlContent: html, textContent: texto });
}

// Una factura con su PDF. La manda el titular a mano desde el panel, así que no depende de MODO ni de ENVIO_CLIENTES.
// Se envía copia al propio remitente para que quede en su buzón. El logo es un PNG de la web, porque el correo no admite SVG; si el lector no carga imágenes, se lee el nombre. Un error sin "estado", o de 500 en adelante, deja la duda de si salió.
export const FACTURACION = "facturacion@yosiahorro.com";
export const puedeFacturar = brevoListo;
export async function enviaFactura(env, { nombre, para, asunto, texto, pdf, archivo }) {
  const de = { email: FACTURACION, name: nombre };
  await brevo(env, "POST", "smtp/email", { sender: de, to: [{ email: para }], ...para.toLowerCase() !== FACTURACION && { bcc: [{ email: FACTURACION }] }, replyTo: de, subject: asunto, textContent: texto,
    htmlContent: `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#ffffff;color:#052a1b;font:16px/1.5 Helvetica,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td bgcolor="#1fe082" style="background:#1fe082;padding:20px 24px"><img src="${env.WEB}/logo-correo.png" width="196" height="40" alt="YoSíAhorro" style="display:block;border:0;color:#052a1b;font:bold 24px/40px Helvetica,Arial,sans-serif"></td></tr><tr><td style="padding:24px">${esc(texto).replace(/\n/g, "<br>")}</td></tr></table></body></html>`, attachment: [{ content: pdf, name: archivo }] });
}

// Quien se da de baja con el botón de su correo queda apuntado en Brevo, no aquí. Se recoge una vez al día.
// Esta llamada también evita que Brevo desactive la clave, que caduca a los 90 días sin uso.
export async function recogeBajas(env, borra) {
  if (!env.BREVO_CLAVE) return;
  const hoy = hoyES(), ya = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'bajas'").first();
  if (ya?.valor === hoy) return;
  const l = [];
  for (let n = 0; n < 500; n += 100) {
    const { contacts = [] } = await brevo(env, "GET", `smtp/blockedContacts?limit=100&offset=${n}&sort=desc`);
    l.push(...contacts.filter(x => x.email).map(x => [x.email.toLowerCase(), Date.parse(x.blockedAt) || Date.now()]));
    if (contacts.length < 100) break;
  }
  const { results } = await env.DB.prepare("SELECT c.id, lower(c.correo) correo, max(b.value ->> 1) baja, json_extract(c.consentimiento, '$.cuando') cuando FROM clientes c JOIN json_each(?) b ON lower(c.correo) = b.value ->> 0 WHERE c.modo = 'real' GROUP BY c.id").bind(JSON.stringify(l)).all();
  const fuera = results.filter(r => r.baja > r.cuando), vuelven = new Set(results.filter(r => r.baja <= r.cuando).map(r => r.correo));
  if (fuera.length) await borra(fuera.map(r => r.id));
  // Pidió avisos otra vez después de la baja: se quita el bloqueo
  for (const e of [...vuelven].slice(0, 5)) await brevo(env, "DELETE", `smtp/blockedContacts/${encodeURIComponent(e)}`).catch(x => console.error("quitar bloqueo", x.message));
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES ('bajas', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(hoy).run();
}
