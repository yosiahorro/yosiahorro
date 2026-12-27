-- Seguimiento de clientes de hogar. Solo entra quien marca la casilla de avisos.
CREATE TABLE clientes (
  id TEXT PRIMARY KEY,
  modo TEXT NOT NULL,              -- prueba o real
  creado INTEGER NOT NULL,
  estado TEXT NOT NULL,            -- interesado, contratado, descartado
  nombre TEXT NOT NULL DEFAULT '',
  correo TEXT NOT NULL DEFAULT '',
  telefono TEXT NOT NULL DEFAULT '',
  energia TEXT NOT NULL,           -- luz o gas
  consumo TEXT,                    -- datos de su comparativa, en JSON
  tarifa TEXT,                     -- tarifa contratada o solicitada, con los precios de ese día
  contratada TEXT,                 -- día del contrato, AAAA-MM-DD
  permanencia TEXT,                -- último día de permanencia, AAAA-MM-DD
  consentimiento TEXT NOT NULL,    -- cuándo aceptó y con qué texto
  token TEXT NOT NULL UNIQUE,      -- enlace de baja
  avisado INTEGER                  -- último aviso enviado
);
CREATE TABLE avisos (
  id TEXT PRIMARY KEY,
  cliente TEXT NOT NULL,
  creado INTEGER NOT NULL,
  estado TEXT NOT NULL,            -- preparado, enviado, descartado
  oferta TEXT NOT NULL,
  antes REAL NOT NULL,             -- € al año con su tarifa
  despues REAL NOT NULL            -- € al año con la oferta
);
CREATE INDEX avisos_cliente ON avisos (cliente, estado);
CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
