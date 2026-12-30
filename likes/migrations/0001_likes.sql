-- La clave impide duplicados incluso entre pestañas o peticiones simultáneas.
CREATE TABLE votes (
  visitor TEXT NOT NULL,
  item TEXT NOT NULL,
  PRIMARY KEY (visitor, item)
) WITHOUT ROWID;

-- Un documento pequeño para leer todo el ranking en una sola fila de D1.
-- Los triggers se ejecutan solo al cambiar de verdad una fila de votes.
CREATE TABLE ranking (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  totals TEXT NOT NULL CHECK (json_valid(totals))
);
INSERT INTO ranking VALUES (1, '{}');

CREATE TRIGGER add_vote AFTER INSERT ON votes BEGIN
  UPDATE ranking SET totals = json_set(totals, '$."' || NEW.item || '"',
    coalesce(json_extract(totals, '$."' || NEW.item || '"'), 0) + 1)
  WHERE id = 1;
END;

CREATE TRIGGER remove_vote AFTER DELETE ON votes BEGIN
  UPDATE ranking SET totals = CASE
    WHEN json_extract(totals, '$."' || OLD.item || '"') > 1
    THEN json_set(totals, '$."' || OLD.item || '"', json_extract(totals, '$."' || OLD.item || '"') - 1)
    ELSE json_remove(totals, '$."' || OLD.item || '"')
  END WHERE id = 1;
END;
