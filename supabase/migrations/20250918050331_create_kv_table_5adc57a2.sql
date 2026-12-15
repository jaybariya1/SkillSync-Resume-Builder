CREATE TABLE IF NOT EXISTS kv_store_5adc57a2 (
    key TEXT NOT NULL PRIMARY KEY,
    value JSONB NOT NULL
);

ALTER TABLE kv_store_5adc57a2 ENABLE ROW LEVEL SECURITY;

CREATE INDEX ON kv_store_5adc57a2 (key text_pattern_ops);
