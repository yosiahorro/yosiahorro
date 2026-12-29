-- Contratos enviados para firmar a distancia. Cada uno lleva una solicitud 'incompleta', que se termina cuando el cliente firma.
CREATE TABLE firmas (
  solicitud TEXT PRIMARY KEY,
  token TEXT NOT NULL DEFAULT '',        -- huella del enlace. El enlace solo está en el correo del cliente
  estado TEXT NOT NULL DEFAULT 'preparando', -- preparando, enviado, firmado, caducado, anulado
  modo TEXT NOT NULL,
  canal TEXT,
  copia TEXT NOT NULL,                   -- estudio del que sale
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL,
  oferta TEXT NOT NULL,
  creada INTEGER NOT NULL,
  enviada INTEGER,
  veces INTEGER NOT NULL DEFAULT 0,      -- correos enviados
  caduca INTEGER NOT NULL,
  abierta INTEGER,                       -- cuándo demostró el cliente quién es
  firmada INTEGER,
  intentos INTEGER NOT NULL DEFAULT 0,   -- cifras del móvil falladas seguidas
  previo TEXT NOT NULL DEFAULT ''        -- lo que rellenó el comercial, en JSON. Se vacía al firmar, caducar o anular
);
CREATE INDEX firmas_token ON firmas (token);
CREATE INDEX firmas_copia ON firmas (copia, creada);
CREATE INDEX firmas_estado ON firmas (estado, caduca);
