-- Envío automático de contratos al CRM de una compañía. Una fila por solicitud; se borra con ella.
CREATE TABLE envios (
  solicitud TEXT PRIMARY KEY,
  estado TEXT NOT NULL DEFAULT 'pendiente', -- pendiente, enviando, enviado, rechazado, revisar
  intentos INTEGER NOT NULL DEFAULT 0,
  tocado INTEGER NOT NULL,                  -- último cambio de estado
  referencia TEXT NOT NULL DEFAULT '',      -- número que da el CRM
  motivo TEXT NOT NULL DEFAULT ''           -- por qué no ha entrado
);
CREATE INDEX envios_estado ON envios (estado, tocado);
