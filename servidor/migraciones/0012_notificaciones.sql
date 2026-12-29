-- Aparatos en los que alguien ha pulsado "Activar notificaciones". Se mira de quién es cada correo en el momento de enviar.
CREATE TABLE aparatos (
  punto TEXT PRIMARY KEY,                -- dirección que da el navegador para ese aparato
  correo TEXT NOT NULL,                  -- con el que entra en el panel, en minúsculas
  clave TEXT NOT NULL,                   -- clave pública del aparato: cada notificación va cifrada para él
  secreto TEXT NOT NULL,
  creado INTEGER NOT NULL
);
CREATE INDEX aparatos_correo ON aparatos (correo, creado);
-- 1: el contrato de esta solicitud ya lo cuenta su estudio. Sin esto, el mismo cliente sumaba dos contratos
ALTER TABLE resultados ADD COLUMN doble INTEGER NOT NULL DEFAULT 0;
UPDATE resultados SET doble = 1 WHERE clase <> 'estudio' AND ref IN (SELECT json_extract(c.datos, '$.campos.solicitud') FROM comparativas c JOIN resultados r ON r.ref = c.id WHERE r.resultado = 'contratado');
CREATE INDEX resultados_cerrado ON resultados (cerrado);
