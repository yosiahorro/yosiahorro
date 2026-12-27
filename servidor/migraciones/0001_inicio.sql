CREATE TABLE solicitudes (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'incompleta', -- incompleta, nueva, hecha
  modo TEXT NOT NULL,
  creada INTEGER NOT NULL,
  avisada INTEGER NOT NULL DEFAULT 0,
  token TEXT NOT NULL,
  datos TEXT NOT NULL
);
CREATE INDEX por_fecha ON solicitudes (estado, creada);
CREATE TABLE archivos (
  clave TEXT PRIMARY KEY,
  solicitud TEXT NOT NULL,
  campo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL,
  bytes INTEGER NOT NULL
);
CREATE INDEX por_solicitud ON archivos (solicitud);
