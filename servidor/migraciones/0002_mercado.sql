-- Precios diarios del mercado mayorista, en €/MWh. Solo datos oficiales: si falta un día, no hay fila.
CREATE TABLE mercado (
  mercado TEXT NOT NULL, -- luz (OMIE, España) o gas (MIBGAS, PVB diario D+1)
  dia TEXT NOT NULL,     -- día de entrega, AAAA-MM-DD
  precio REAL NOT NULL,  -- luz: media aritmética de los periodos del día. gas: precio publicado
  minimo REAL,
  maximo REAL,
  detalle TEXT,          -- luz: precio de cada cuarto de hora, en JSON
  leida INTEGER NOT NULL,
  PRIMARY KEY (mercado, dia)
) WITHOUT ROWID;
