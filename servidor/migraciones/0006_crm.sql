-- Envío automático de contratos al CRM. Una fila por solicitud; se borra con ella.
CREATE TABLE envios (
  solicitud TEXT PRIMARY KEY,
  estado TEXT NOT NULL DEFAULT 'pendiente', -- pendiente, enviando, enviado, rechazado, revisar
  intentos INTEGER NOT NULL DEFAULT 0,
  tocado INTEGER NOT NULL,                  -- último cambio de estado
  motivo TEXT NOT NULL DEFAULT '',          -- por qué no ha entrado, o qué ha quedado pendiente
  situacion TEXT NOT NULL DEFAULT '',       -- cómo va el contrato según el CRM. Se consulta una vez al día
  accion INTEGER NOT NULL DEFAULT 0         -- 1 si el CRM pide corregir algo
);
CREATE INDEX envios_estado ON envios (estado, tocado);
