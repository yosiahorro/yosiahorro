# YoSíAhorro

Comparador de luz y gas para hogares, con un apartado para negocios.

- `web/`: la página. `tarifas.json` lleva las ofertas del mes, con precios sin impuestos.
- `servidor/`: recibe las solicitudes (Cloudflare Workers, D1 y R2) y sirve el panel privado en `/panel`.
- `herramientas/`: `plantilla.py` crea la hoja de precios y `actualizar.py` la convierte en `web/tarifas.json`.

## Estado

El servidor arranca apagado (`MODO` en `wrangler.jsonc`): la página funciona como demostración y no recoge datos. Los modos son `apagado`, `prueba` y `real`.

Faltan aquí las páginas `web/legal/aviso-legal.html` y `web/legal/privacidad.html`. Hay que añadirlas antes de pasar a `prueba` o `real`.

## Probar en local

    npm install
    npm run local

## Cambiar los precios

    python3 herramientas/actualizar.py precios.xlsx web/tarifas.json

La hoja de precios no se sube al repositorio.
