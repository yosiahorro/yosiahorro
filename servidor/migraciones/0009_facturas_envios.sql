-- Correos con los que se ha enviado cada factura. "enviando": se está mandando. "dudosa": no hubo respuesta y puede que saliera.
CREATE TABLE facturas_envios (
  id TEXT PRIMARY KEY,
  factura TEXT NOT NULL,
  cuando INTEGER NOT NULL,
  estado TEXT NOT NULL,
  para TEXT NOT NULL,
  asunto TEXT NOT NULL,
  texto TEXT NOT NULL
);
CREATE INDEX facturas_envios_factura ON facturas_envios (factura);
CREATE TRIGGER envios_no_borrar BEFORE DELETE ON facturas_envios WHEN OLD.estado = 'enviada' BEGIN SELECT RAISE(ABORT, 'Un envío hecho no se borra'); END;
CREATE TRIGGER envios_no_cambiar BEFORE UPDATE ON facturas_envios WHEN OLD.estado = 'enviada' BEGIN SELECT RAISE(ABORT, 'Un envío hecho no se cambia'); END;
-- Lo que ya tiene el cliente no se cambia: hace falta una rectificativa
CREATE TRIGGER facturas_enviada_no_cambiar BEFORE UPDATE ON facturas
WHEN (NEW.datos <> OLD.datos OR NEW.fecha <> OLD.fecha) AND EXISTS (SELECT 1 FROM facturas_envios WHERE factura = OLD.id AND estado IN ('enviada', 'enviando'))
BEGIN SELECT RAISE(ABORT, 'Una factura enviada no se cambia'); END;
