# Volver a publicar en Cloudflare desde Claude

Se usa el conector de Cloudflare (cuenta d0d8774e2cd9b06e8b6bfa584d0b4e82) porque aquí no hay clave para `wrangler deploy`.

1. `python3 -I manifiesto.py` (escribe files.json; antes, crear /tmp/w.js con esbuild a partir de servidor/index.js).
2. Con el conector: POST workers/scripts/yosiahorro/assets-upload-session con el manifiesto. Devuelve un `jwt` y los archivos que faltan.
3. `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=~/.ccr/ca-bundle.crt node subir.mjs <jwt> <huellas que faltan>`. Devuelve el `jwt` final.
4. Con el conector: PUT workers/scripts/yosiahorro con `assets.jwt`, `assets.config` (run_worker_first y `_headers`) y las conexiones de wrangler.jsonc.
   Si solo cambia la web, el código del servidor se puede leer con GET workers/scripts/yosiahorro/content/v2 y volver a enviarlo.
El servidor publicado lleva un cambio hecho a mano sobre el código empaquetado (rutas desconocidas van a la portada), igual que servidor/index.js. Al cambiar el servidor: leer /content/v2, reemplazar texto y comprobar; o subir el paquete nuevo como archivo temporal y copiarlo.

## Mercado (OMIE y MIBGAS)

`servidor/mercado.js` lee los precios cada hora con el mismo cron que la limpieza, y solo pide lo que falta en los últimos 10 días. Los guarda en la tabla `mercado` de D1. La página es `web/mercado.html` y lee `/api/mercado`. Si una fuente cambia de formato, el error sale en los registros del Worker con la palabra "mercado" y la web sigue mostrando el último dato con su fecha.

## Subir un servidor nuevo

Empaquetar con esbuild 0.28.2, `--bundle --minify --format=esm --platform=browser`, desde la carpeta del repositorio. Antes de publicar, comprobar que el paquete de la carpeta compartida tiene la misma huella que lo publicado: si no, alguien ha publicado algo más. El código empaquetado no cabe en una llamada del conector. Se sube como archivo de un Worker temporal (`carga-temporal`), que lo copia a R2 (`despliegue/w.js`) al visitar una ruta secreta de yosiahorro.com. Después el conector lo lee, comprueba su huella y publica `yosiahorro`. Al acabar se borran la ruta, el Worker temporal y el archivo. Publicar siempre con `keep_bindings: ["secret_text"]` para no perder los secretos. Antes, aplicar en D1 las migraciones nuevas.

## Seguimiento de clientes

`servidor/clientes.js` y `servidor/correo.js`. Con precios nuevos, la tarea de cada hora prepara los avisos y manda un resumen. Nada sale sin el visto bueno en /panel/avisos. A clientes de verdad solo se escribe con MODO "real", ENVIO_CLIENTES "si" y el secreto BREVO_CLAVE.

## Estudio personalizado (/panel/estudio)

Herramienta privada para hacer el estudio de un cliente en PDF o imagen. `servidor/estudio.js` sirve los archivos de `web/panel/` después de comprobar el acceso, porque `/panel/*` pasa antes por el servidor. El cálculo y el dibujo se hacen en el navegador. Al descargar o compartir se guarda una copia de lo escrito en la tabla `comparativas` de D1 (migración 0004), que la tarea de cada hora borra a los 7 días. Si el cliente contrata, a los 30 desde que se marcó, con un tope de 37 desde que se guardó: lo decide `vive()` en `servidor/estudio.js`. Los logotipos de las compañías se guardan en la tabla `ajustes` de D1, con la clave `logo:<compañía>`.
Las tarifas del Excel, también las de negocio, salen de `/panel/precios`, detrás del acceso. Se leen de la tabla `ajustes`, clave `tarifas:panel`. Cada mes hay que cargar ahí `privado/tarifas-panel.json`, que escribe `actualizar.py` y nunca se sube a la web ni a GitHub. En hogar, si `web/tarifas.json` tiene una fecha más nueva, manda la web. El campo opcional `aviso` solo lo ve quien usa el panel. Con `variable: true` o `duracion: 0` (y, si se sabe, `cambia: "mensual"` y `mesPrecio: "AAAA-MM"`), el estudio dice que el precio puede cambiar y que el ahorro es el de los precios de ese mes, o de hoy si no se indica. En gas se filtra por peaje, elegido o calculado con el consumo.
También se puede escribir una oferta a mano y guardarla en `ajustes` con la clave `oferta:<id>`: solo precios y condiciones. En 3.0TD y 6.1TD los excesos, la reactiva y el contador se copian de la factura y son iguales en la oferta.
Las cuentas están en `web/panel/calculo.js`, que también usa el servidor. `web/app.js` lleva su propia copia: si cambian los impuestos, hay que cambiar los dos.
El PDF tiene dos hojas: `pagina` (el ahorro) y `hojaCuentas` (precios y cuentas), en `web/panel/dibujo.js`. La imagen para el móvil es `movil`.

## Análisis (/panel/analisis)

`web/medir.js` cuenta los pasos que se dan en la web y los manda a `/api/medir`. No usa cookies ni guarda nada en el navegador, y nunca envía lo que se escribe. `servidor/analisis.js` suma contadores por día en `medidas` y apunta en `resultados` en qué acaba cada solicitud y cada estudio (migración 0005), sin nombre ni contacto. Al borrarse la solicitud o la copia del estudio, la fila pierde la referencia. Todo se borra a los 25 meses.
Los navegadores que han abierto el panel llevan una cookie propia (`ys-panel`, solo para `/api`) y no cuentan como visitas.
`medir.js` se apoya en los id de los formularios de `web/index.html`: si cambian, hay que cambiar también su lista `PASO`.
Al publicar, incluir la conexión `LIMITE_MEDIR` y `observability` con `invocation_logs: false`, como en wrangler.jsonc. Con ese registro encendido, Cloudflare guardaría la dirección IP de cada visita.

## Informe diario

`servidor/informe.js` lo envía a `INFORME_PARA` a las 08:00 de Madrid, una vez al día, con dos tareas programadas: `0 6,7 * * *` y la de cada hora, que reintenta hasta mediodía. Las cifras salen de las mismas cuentas que `/panel/analisis`. Las tareas pendientes están en la tabla `ajustes`, clave `tareas`: `{ "actualizada": "AAAA-MM-DD", "pablo": [{ "t": "texto", "antes": "AAAA-MM-DD" }], "claude": [], "guardado": [] }`, con `antes` opcional. Para recibir uno de muestra, poner la clave `informe:ahora` en `ajustes`: sale en la siguiente tarea de cada hora.

## Ofertas de ejemplo

`web/ejemplos.json` rellena la oferta del mes y las destacadas cuando no hay ninguna de verdad. Salen con la etiqueta "Ejemplo", no se comparan ni se contratan, y no llegan al servidor. No están en el repositorio. Para quitarlas todas, borrar `ejemplos.json`, `oferta-ejemplo.mp4` y `oferta-ejemplo.jpg` de la carpeta web y publicar. Hay que hacerlo antes de abrir la web.

## Envío automático al CRM

`servidor/crm.js`. Encendido en modo ensayo desde el 28-12-2026. Con `CRM` vacío se apaga; `simulado` ensaya sin salir de aquí y `api` envía. La clave es el secreto `CRM_CLAVE`. La dirección y las equivalencias entre las tarifas de la web y las del CRM están en D1, tabla `ajustes`, clave `crm`, con copia en `privado/crm/`. No van en el repositorio.

- Antes de publicar esta versión, aplicar en D1 la migración 0006, aunque el CRM siga apagado: borrar solicitudes usa la tabla `envios`.
- Solo van al CRM las tarifas con equivalente. En esas, el formulario pide además titular, DNI, CUPS y dirección, y en luz 2.0TD si la potencia pasa de 10 kW: con `mas10`, la equivalencia lleva la tarifa que toca por encima de esa potencia. Si el Excel del mes cambia el nombre de una tarifa, hay que actualizar su equivalencia.
- Una solicitud de prueba siempre va en modo ensayo (`dry_run`): el CRM valida y no guarda. Las de verdad exigen además `"real": true` en la configuración.
- Repetir un envío es seguro: el CRM lo reconoce por su identificador. Si no contesta, se repite cada hora hasta 6 veces.
- Una vez al día, desde las 06:00, se consulta cómo va cada contrato y se enseña en el panel.
- Probar: `npm run probar`.

## Contratar desde un estudio (cuarto paso)
- `web/panel/contratar.js` y la ruta `/panel/contratar` (`contrata()` en `servidor/index.js`). El cliente firma en la pantalla de quien hace el estudio y entra como una solicitud de contrato normal, con DNI, factura y firma. Se borra a los 60 días, como las demás. No necesita migración.
- Firmar a distancia: `servidor/firma.js`, `web/firma.html` y la tabla `firmas` (migración 0013). El comercial envía un enlace; el cliente pone las 4 últimas cifras de su móvil, completa y firma. Nada va al CRM hasta que firma. El enlace vale 3 días, una sola firma y 5 intentos; al firmar, caducar o anular se borra lo que llevaba. En la base solo está la huella del enlace.
- En MODO "prueba" el correo del enlace va siempre a AVISO_PARA. En "real" sale por Brevo al cliente; no depende de ENVIO_CLIENTES.
- El formulario y el texto que se firma están en un solo sitio, `web/contrato.js`, para el panel y para el cliente. Es público: no poner ahí nada interno. El texto de la autorización está pendiente del bufete: no cambiarlo.
- DNI, IBAN, CUPS y firma nunca se guardan en la copia del estudio ni en el navegador. Si la oferta cambia después de firmar, hay que firmar otra vez.
- `tarifaDeEstudio()` (`servidor/tarifa.js`) busca la tarifa por sus precios. Si no coincide, o es una oferta escrita a mano, queda `mano: true` y nunca va sola al CRM: se tramita desde Solicitudes.
- Mismo ensayo que el resto de envíos: con MODO "prueba", el CRM comprueba y no guarda nada.
- Un contrato por estudio, salvo que el CRM rechazara el anterior. La solicitud cuenta una sola vez en Análisis (`resultados.doble`).

## Facturas (/panel/facturas)

`servidor/facturas.js` y `web/panel/factura*.js`. Migraciones 0007, 0008 y 0009. Los datos de quien factura están en la tabla `ajustes`, clave `factura:emisor`, y los clientes en `factura:cliente:<id>`. Nunca en el repositorio.

- Al emitir se da el número siguiente y se guardan los datos y el PDF. Cada año empieza en el 1: `2027-001`. Las de 2026 van sin año y siguen desde `inicial`, en `factura:emisor`.
- Histórico y botón "Editar": si la factura no se ha enviado, se corrige la misma y la versión anterior queda en `facturas_versiones` (migración 0008). Si ya se envió, sale una rectificativa (serie R), con los importes corregidos y la diferencia. La base de datos impide borrar facturas o cambiarlas sin guardar la anterior. No emitir pruebas en la base real: usar `npm run probar`.
- Botón "Enviar": manda el PDF por Brevo desde facturacion@yosiahorro.com, con copia a esa dirección, y lo apunta en `facturas_envios` (migración 0009). Lo pulsa siempre una persona, así que no depende de `MODO` ni de `ENVIO_CLIENTES`; sí de `BREVO_LISTO` y `BREVO_CLAVE`. Una factura enviada ya no se cambia: "Editar" saca la rectificativa. Un envío "dudosa" es que Brevo no contestó: mirar si llegó la copia. No probar con correos de clientes.
- Las cuentas y el dibujo están en `web/panel/factura.js`, que usan la vista previa y el servidor. `factura-piezas.js` lleva los anchos de la letra y el logotipo en trazos.
- Las facturas no se borran solas: hay que conservarlas.
- Válido hasta el 5-10-2028. Desde el 6-10-2028 un programa de facturación tiene que cumplir el reglamento VERI*FACTU (RDL 43/2026) y las facturas entre empresas y autónomos tienen que ser electrónicas (RD 238/2026).

## Equipo: canales y comerciales (/panel/equipo)

`servidor/equipo.js`, tabla `miembros` (migración 0010). Cada uno depende de otro (`padre`) sin límite de niveles. Quien lleva la web es la variable `JEFE`: si falta al publicar, nadie entra en el panel. `canal` en `solicitudes`, `clientes`, `comparativas` y `resultados` dice de quién es cada cosa; vacío, de quien lleva la web.

- Todo lo que se lee o se cambia en el panel pasa por `suyo(y, columna)`: cada uno ve lo suyo y lo de quien depende de él. Una consulta nueva en el panel tiene que llevarlo. `servidor/equipo.test.js` lo comprueba.
- Facturas, Análisis, borrar, los logotipos y los botones del CRM son solo de quien lleva la web.
- Un canal pide a alguien nuevo y queda en `pedido` hasta que se aprueba. En `pausa` no entra, ni su gente.
- Para que una persona entre hacen falta las dos cosas: estar en el equipo y tener su correo en la política de Cloudflare Access.
- El menú de todas las páginas del panel lo pone `conMenu()`.
- En modo prueba, el aviso de que han pasado una solicitud llega a `AVISO_PARA`, no al comercial.

## Inicio, listas y portada de Estudios

- `/panel` es la portada con lo pendiente (`servidor/inicio.js`). Las solicitudes están en `/panel/solicitudes`; cada una sigue en `/panel/<id>`.
- `servidor/lista.js`: buscador, filtros y páginas de Solicitudes, Clientes y Estudios. Se busca en la columna `busca` (migración 0011), que la base de datos calcula al leer. Aplicar la migración ANTES de publicar: sin ella no se abren las listas. Solo añade columnas y un índice, así que la versión anterior del servidor funciona con ella puesta.
- El filtro «De quién» (`filtroDe`) va siempre además de `suyo()`, nunca en su lugar.
- Estudios: `/panel/comparativas` devuelve 24 tarjetas por página, sin la factura; `/panel/comparativas/<id>`, el estudio entero. Las cifras por persona salen de `resultados` (`/panel/rendimiento`), que no lleva nombres de clientes y dura 25 meses.
- Duplicar pone un código en `campos.suministro`: así el segundo suministro cuenta como otro cliente en el análisis y no como una corrección del primero.
- La firma de cada uno está en `ajustes`, clave `firma:<miembro>` (`firma:` la de quien lleva la web).
- Si dos personas tocan lo mismo a la vez: marcar dice siempre el estado final, y pasar una solicitud o guardar una ficha de cliente se para con un aviso si otra persona la ha cambiado antes.

## Estudios y contratos con varios suministros

- `web/panel/varios.js` lleva la lista (hasta 50) y la compañía para todos; `web/panel/dibujo-varios.js`, las hojas. Solo está en el formulario el suministro abierto: el resto del estudio trabaja siempre con uno. Los que no ahorran no entran. El PDF de un solo suministro sale igual que antes.
- La copia guardada lleva `suministros` y `campos.k = "varios"`. En `resultados`, la columna `contratos` dice cuántos son: marcador, Análisis, Inicio y Equipo suman esa columna.
- Pedido por Pablo: el primer paso ofrece Hogar, Negocio y Multipunto. Hogar y Negocio admiten varios suministros, todos de lo mismo. En Multipunto (`campos.multi`), cada suministro elige cualquier tipo de luz o gas. Al contratar, los de hogar van a nombre de la persona como particular; con una sociedad no se admiten y hay que hacer su contrato aparte.
- En el paso Oferta se ve siempre la lista entera de ofertas del suministro abierto. La compañía para todos es solo el punto de partida.
- El PDF lleva una portada con el ahorro total y una hoja por suministro solo con sus cuentas y su ahorro (`hojaCuentas`, la segunda hoja de un estudio suelto), pedido por Pablo. Solo están dibujadas las hojas que se ven (`cuelga`), y el PDF las hace de una en una. Con más de 12 hojas baja la resolución para que se pueda enviar.
- Al contratar hay UNA solicitud y una firma, con `datos.suministros` (oferta, CUPS y dirección de cada uno). Los documentos son el DNI y `factura-1`, `factura-2`…
- Al CRM va un contrato por suministro, con el identificador `<solicitud>-<n>`. Cada uno está en `envios_partes`; `envios` es el resumen. Van de 20 en 20: la pantalla del comercial pide la tanda siguiente mientras espera y, si no, la tarea de cada hora. Solo queda «rechazado» si no ha entrado ninguno; así no se contrata dos veces lo que ya está dentro.
- Una oferta escrita a mano o sin equivalente queda en «Revisar», para tramitarla a mano y pulsar «Ya lo he metido yo».
- Sin comprobar: si el CRM admite varios contratos con el mismo DNI o CIF. Su guía da `conflict` cuando el titular ya consta. Probarlo antes de pasar a real.
- Aplicar la migración 0014 ANTES de publicar, y antes la 0013 (firma a distancia). Solo añaden: la versión anterior funciona igual con ellas.

## Clientes, firmas y listas del panel

- **Clientes** (`listaClientes` en `servidor/clientes.js`) solo enseña a quien tiene un resultado `firma` (enviado a firma) o `contratado`, venga de la tabla `clientes`, de una solicitud o de un estudio. Cada persona sale una vez: la ficha manda sobre su solicitud y la solicitud sobre el estudio hecho desde ella (`campos.solicitud`). Cuando se borran los datos de un estudio (7 días, o 30 desde el contrato) o de una solicitud (`DIAS`), deja de salir.
- **Avisos > Apuntados** (`/panel/avisos/personas`) son todos los que marcaron la casilla, también quien solo preguntó. A todos se les sigue buscando ahorro.
- `firma` es un valor más de `resultados.resultado`, sin migración. No cuenta como contrato. Al marcar un estudio se marca también su solicitud. Una versión anterior del servidor lo enseñaría sin nombre: antes de volver atrás, pasar los `firma` a `pendiente`.
- Las piezas comunes de las páginas (tira de cifras, etiquetas, filas) están en `servidor/pagina.js`. Pruebas: `servidor/clientes.test.js`.

## Conservar a los contratados (apagado)

`CONSERVA_MESES` en `wrangler.jsonc`. Vacío o 0, todo se borra como siempre. Con un número, al borrarse sola la solicitud (`DIAS`) o el estudio (30 días desde el contrato) de alguien marcado como contratado queda una ficha en `clientes` con nombre, contacto, tarifa, día del contrato, permanencia y quién lo lleva. Nunca DNI, IBAN, CUPS, dirección, firma, factura ni consumo. Se borra al cumplirse los meses desde el contrato, o a mano.

- La ficha no tiene permiso para avisos (`consentimiento` sin `texto`): no sale en Apuntados ni se le escribe.
- Quien se da de baja de los avisos y tiene contrato pierde el permiso y sigue como cliente.
- Antes de encenderlo: plazo del bufete, página de privacidad cambiada y sí de quien lleva la web. No recupera a los que ya se hayan borrado.
- Al apagarlo no se borran de golpe las fichas ya guardadas: caen a los `MESES_SEGUIMIENTO`.

## Ofertas y comisiones en Estudios
- La lista de ofertas es `web/panel/ofertas.js`: buscador, orden y filtros. Un filtro que no distingue nada no sale. Mientras nadie elija otra, va puesta la que más ahorra al cliente, también si se ordena por comisión.
- Las comisiones son privadas: `actualizar.py` escribe `privado/comisiones.json` y se carga en `ajustes`, clave `comisiones:panel`, igual que `tarifas:panel` y a la vez. Nunca en GitHub, la web pública, el PDF, la imagen ni las copias de los estudios.
- `/panel/comisiones` da a cada uno solo la suya, ya descontada. `miembros.reparto` es cuánto menos cobra que su superior, en %. Vacío: 15 si depende de quien lleva la web; más abajo, sin comisiones hasta ponerlo. Al quitar a alguien, su gente cambia de superior y vuelve a vacío.
- `resultados.reparto` guarda el reparto que había al contratar, de quien lo llevaba hacia arriba. Todavía no lo enseña ninguna página.
- Aplicar la migración 0015 ANTES de publicar. Solo añade dos columnas: la versión anterior funciona igual con ella.

## App del panel
El panel se instala desde el navegador, sin tiendas. `servidor/app.js` añade a cada página el manifiesto, el icono, el botón "Descargar la app" del menú y la página `/panel/app` con los pasos. `web/panel/app.js` es lo que se ejecuta en el navegador.

- No hay copias en el aparato: la app abre siempre lo publicado, y publicar no cambia. El único service worker, `web/panel/avisador.js`, solo enseña notificaciones; no debe llevar `fetch` ni guardar páginas. Solo se apunta en el navegador si ya se ha instalado (`ys-app`).
- El manifiesto y los iconos están en `web/app/`, que es público, porque algunos móviles los piden sin identificarse.
- En iPhone, descargar un archivo deja la app sin salida (fallo 290847 de WebKit). Por eso los archivos pasan por `window.guardaEnIphone`, que abre el menú Compartir. Una descarga nueva en el panel tiene que usarlo.
- Las páginas de `pagina()` solo admiten el programa `/panel/app.js`: lo permite `politica()`.
- En móvil y tablet, la app instalada carga además `web/app/movil.css` (condición `MOVIL`, en `servidor/app.js`): barra abajo o a la izquierda, tarjetas y animaciones. Solo es estilo sobre las mismas páginas; el navegador y el ordenador no la cargan. Un color o un tamaño de la app se cambia ahí. Se respeta "reducir movimiento".
- La cookie `ys-abierta` (solo `/panel`, media hora) evita que la portada del cerdito salga en cada página.
- Notificaciones (`servidor/notifica.js`, migración 0012, tabla `aparatos`): cada persona las activa en cada aparato con el botón de Inicio. Una solicitud nueva avisa a `JEFE`; al pasarla, a quien la recibe y a quien está por encima y no la veía. Nunca llevan datos del cliente. A quién pertenece un aparato se decide al enviar, por el correo: en pausa o quitado no recibe. Con `MODO` en prueba solo llegan a `JEFE`.
- La clave que firma las notificaciones la crea el servidor la primera vez y queda en `ajustes` (`notificaciones:clave`). No borrarla: habría que activarlas otra vez en todos los aparatos.
- Marcador del mes: `servidor/marcador.js`, en Inicio y en `/panel/marcador`. Cuenta los `contratado` por la fecha en que se marcaron. `resultados.doble = 1` es una solicitud cuyo contrato ya cuenta su estudio.
- Aplicar la migración 0012 ANTES de publicar: sin ella no abren Inicio ni Equipo. Solo añade una tabla, una columna y dos índices: la versión anterior del servidor funciona igual con ella.
- El botón "Ver" de un estudio es `web/panel/ensena.js`: las dos hojas del PDF a pantalla completa (se acerca con dos dedos, sin botones de zoom, pedido por Pablo), sin los avisos internos de la tarifa. La imagen de móvil ("Para WhatsApp") es solo para compartir.
- "Descargar la app" sale siempre en el menú del navegador, también si ya está instalada (pedido por Pablo). Dentro de la app instalada no.
