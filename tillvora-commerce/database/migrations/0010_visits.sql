-- Totals for a day, nothing about a person: no address, no cookie, no page history.
CREATE TABLE visit_counts (day TEXT NOT NULL, what TEXT NOT NULL, source TEXT NOT NULL, lang TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, what, source, lang));
