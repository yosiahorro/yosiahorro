# YoSíAhorro

Comparador de luz y gas para hogares, con un apartado para negocios.

- `web/`: la página. `tarifas.json` lleva las ofertas del mes, con precios sin impuestos.
- `servidor/`: recibe las solicitudes (Cloudflare Workers, D1 y R2) y sirve el panel privado en `/panel`.
- `servidor/facturas.js`: facturas del titular, solo en el panel. Sus datos están en la base de datos, no aquí.
- `herramientas/`: `plantilla.py` crea la hoja de precios y `actualizar.py` la convierte en `web/tarifas.json`.

## Estado

El servidor está desplegado en Cloudflare en modo `prueba` (`MODO` en `wrangler.jsonc`). Los modos son `apagado`, `prueba` y `real`. Las solicitudes y sus documentos se borran a los 60 días.

Las páginas `web/legal/aviso-legal.html` y `web/legal/privacidad.html` están publicadas, pero no en este repositorio.

## Probar en local

    npm install
    npm run local
    npm run probar

## Cambiar los precios

    python3 herramientas/actualizar.py precios.xlsx web/tarifas.json privado/condiciones.json

La hoja lleva luz (hogar, 2.0TD, 3.0TD y 6.1TD) y gas (RL.1 a RL.5). Las tarifas de negocio, que la web todavía no enseña, y los datos internos van solo a `privado/`, que no se publica ni se sube aquí. Las ofertas con No en Disponible, las vencidas y las que desaparecen de la hoja dejan de ofrecerse, pero se guardan en `privado/catalogo.json`. También lee la plantilla antigua.

La hoja de precios no se sube al repositorio.
