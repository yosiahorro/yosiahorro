-- Análisis de la web. Solo contadores por día: ninguna fila corresponde a una persona o a una visita.
CREATE TABLE medidas (
  modo TEXT NOT NULL,        -- prueba o real
  dia TEXT NOT NULL,         -- AAAA-MM-DD, hora de Madrid
  evento TEXT NOT NULL,
  ambito TEXT NOT NULL,      -- hogar, negocio o vacío
  energia TEXT NOT NULL,     -- luz, luz3 (3.0TD), gas o vacío
  detalle TEXT NOT NULL,
  origen TEXT NOT NULL,
  dispositivo TEXT NOT NULL, -- movil u ordenador
  n INTEGER NOT NULL,
  PRIMARY KEY (modo, dia, evento, ambito, energia, detalle, origen, dispositivo)
) WITHOUT ROWID;
-- En qué acaba cada solicitud y cada estudio. Sin nombre, contacto, documentos ni importes de factura.
CREATE TABLE resultados (
  id TEXT PRIMARY KEY,
  ref TEXT UNIQUE,           -- solicitud o comparativa. Se vacía al borrarla, y ya no se puede saber de quién era
  clase TEXT NOT NULL,       -- contrato, llamada, negocio (estudio pedido en la web) o estudio (hecho en el panel)
  modo TEXT NOT NULL,
  dia TEXT NOT NULL,
  ambito TEXT NOT NULL,
  energia TEXT NOT NULL,
  compania TEXT NOT NULL,
  oferta TEXT NOT NULL,
  origen TEXT NOT NULL,
  comparo INTEGER NOT NULL,  -- 1 si comparó su factura en esa misma visita
  ahorro INTEGER,            -- solo estudios: € al año, redondeado a decenas
  grupo TEXT NOT NULL,       -- los estudios de un mismo cliente llevan el mismo número al azar
  resultado TEXT NOT NULL DEFAULT 'pendiente', -- pendiente, contratado, perdido o excluido
  cerrado TEXT
);
CREATE INDEX resultados_dia ON resultados (dia);
CREATE INDEX resultados_grupo ON resultados (grupo);
