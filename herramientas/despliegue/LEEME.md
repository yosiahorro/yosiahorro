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
