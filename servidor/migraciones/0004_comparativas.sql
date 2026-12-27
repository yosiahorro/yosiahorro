-- Comparativas hechas en el panel. Se borran solas a los 7 días de guardarse.
CREATE TABLE comparativas (
  id TEXT PRIMARY KEY,
  creada INTEGER NOT NULL,
  datos TEXT NOT NULL -- lo escrito en la herramienta: nombre, factura, oferta y nota, en JSON
);
CREATE INDEX comparativas_fecha ON comparativas (creada);
