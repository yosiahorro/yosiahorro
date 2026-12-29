-- Canales, comerciales y sus subgrupos, con los niveles que hagan falta. Quien lleva la web no está aquí: es la variable JEFE.
CREATE TABLE miembros (
  id TEXT PRIMARY KEY,
  padre TEXT,                            -- de quién depende. Vacío: directamente de quien lleva la web
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL UNIQUE,           -- en minúsculas: con él entra en el panel
  zona TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'pedido', -- pedido: lo ha pedido un canal y espera el visto bueno. activo. pausa: no entra, ni quien dependa de él
  inventado INTEGER NOT NULL DEFAULT 0,
  creado INTEGER NOT NULL
);
-- De quién es cada cosa. Vacío: de quien lleva la web
ALTER TABLE solicitudes ADD COLUMN canal TEXT;
ALTER TABLE clientes ADD COLUMN canal TEXT;
ALTER TABLE comparativas ADD COLUMN canal TEXT;
ALTER TABLE resultados ADD COLUMN canal TEXT;
CREATE INDEX solicitudes_canal ON solicitudes (canal);
CREATE INDEX clientes_canal ON clientes (canal);
-- Por qué manos ha pasado cada solicitud o cliente. Se borra con ellos
CREATE TABLE pases (
  ref TEXT NOT NULL,                     -- solicitud o cliente
  de TEXT,
  a TEXT,
  por TEXT,                              -- quién lo pasó
  cuando INTEGER NOT NULL
);
CREATE INDEX pases_ref ON pases (ref, cuando);
