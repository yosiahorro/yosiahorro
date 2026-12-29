-- Cuánto menos cobra cada persona que quien tiene encima, en %. Vacío: 15 si depende de quien lleva la web; si no, sin poner
ALTER TABLE miembros ADD COLUMN reparto REAL;
-- El reparto que había al contratar: [[persona, % menos], ...], de quien lo llevaba hacia arriba. No cambia aunque luego cambien los porcentajes
ALTER TABLE resultados ADD COLUMN reparto TEXT;
