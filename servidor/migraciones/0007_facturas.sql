-- Facturas que emite el titular desde el panel. No se borran solas: hay que conservarlas.
CREATE TABLE facturas (
  id TEXT PRIMARY KEY,
  serie TEXT NOT NULL, -- vacía: facturas normales. R: rectificativas
  numero INTEGER NOT NULL,
  fecha TEXT NOT NULL,
  creada INTEGER NOT NULL,
  rectifica TEXT UNIQUE, -- id de la factura que corrige, si se hizo aquí
  datos TEXT NOT NULL, -- copia de todo lo que sale en la factura, en JSON
  pdf TEXT, -- el PDF tal como se hizo, en base64
  UNIQUE (serie, numero)
);
CREATE TABLE facturas_borradores (
  id TEXT PRIMARY KEY,
  guardado INTEGER NOT NULL,
  datos TEXT NOT NULL
);
-- Una factura emitida no se cambia ni se borra: se rectifica con otra
CREATE TRIGGER facturas_no_borrar BEFORE DELETE ON facturas BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se borra'); END;
CREATE TRIGGER facturas_no_cambiar BEFORE UPDATE ON facturas
WHEN OLD.pdf IS NOT NULL OR NEW.id <> OLD.id OR NEW.serie <> OLD.serie OR NEW.numero <> OLD.numero OR NEW.fecha <> OLD.fecha OR NEW.creada <> OLD.creada OR NEW.rectifica IS NOT OLD.rectifica OR NEW.datos <> OLD.datos
BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se cambia'); END;
