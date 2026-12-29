-- Un estudio, o una solicitud, puede llevar varios suministros: al contratarlo son varios contratos, de un solo cliente
ALTER TABLE resultados ADD COLUMN contratos INTEGER NOT NULL DEFAULT 1;
-- Un contrato por suministro en el CRM. En envios queda el resumen de la solicitud entera
CREATE TABLE envios_partes (
  solicitud TEXT NOT NULL,
  n INTEGER NOT NULL,                       -- el orden del suministro en la solicitud, desde 1. En el CRM es <solicitud>-<n>
  estado TEXT NOT NULL DEFAULT 'pendiente', -- los mismos que en envios
  intentos INTEGER NOT NULL DEFAULT 0,
  tocado INTEGER NOT NULL,
  motivo TEXT NOT NULL DEFAULT '',
  situacion TEXT NOT NULL DEFAULT '',
  accion INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (solicitud, n)
) WITHOUT ROWID;
-- 1 si quedan contratos de esta solicitud para la siguiente tanda
ALTER TABLE envios ADD COLUMN sigue INTEGER NOT NULL DEFAULT 0;
