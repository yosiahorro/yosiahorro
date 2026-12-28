-- Cambios en una factura que todavía no se ha enviado al cliente. La versión anterior se guarda siempre.
CREATE TABLE facturas_versiones (
  factura TEXT NOT NULL,
  version INTEGER NOT NULL,
  hasta INTEGER NOT NULL, -- cuándo dejó de valer
  motivo TEXT NOT NULL,
  fecha TEXT NOT NULL,
  datos TEXT NOT NULL,
  pdf TEXT,
  PRIMARY KEY (factura, version)
);
CREATE TRIGGER versiones_no_borrar BEFORE DELETE ON facturas_versiones BEGIN SELECT RAISE(ABORT, 'El histórico no se borra'); END;
CREATE TRIGGER versiones_no_cambiar BEFORE UPDATE ON facturas_versiones BEGIN SELECT RAISE(ABORT, 'El histórico no se cambia'); END;
DROP TRIGGER facturas_no_cambiar;
-- El número nunca cambia. Lo demás, solo si antes se ha guardado la versión que se va a cambiar y nadie la ha rectificado
CREATE TRIGGER facturas_no_cambiar BEFORE UPDATE ON facturas
WHEN NEW.id <> OLD.id OR NEW.serie <> OLD.serie OR NEW.numero <> OLD.numero OR NEW.creada <> OLD.creada OR NEW.rectifica IS NOT OLD.rectifica
  OR EXISTS (SELECT 1 FROM facturas WHERE rectifica = OLD.id AND (NEW.datos <> OLD.datos OR NEW.fecha <> OLD.fecha))
  OR ((OLD.pdf IS NOT NULL OR NEW.datos <> OLD.datos OR NEW.fecha <> OLD.fecha)
    AND NOT EXISTS (SELECT 1 FROM facturas_versiones v WHERE v.factura = OLD.id AND v.datos = OLD.datos AND v.fecha = OLD.fecha AND v.version = (SELECT max(version) FROM facturas_versiones WHERE factura = OLD.id)))
BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se cambia sin guardar la anterior'); END;
