-- Shop self-registration (admin approval) + product images.
ALTER TABLE products ADD COLUMN image_url TEXT;

CREATE TABLE shop_applications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_name      TEXT NOT NULL,
  website_url    TEXT NOT NULL,
  city           TEXT NOT NULL,
  contact_name   TEXT NOT NULL,
  email          TEXT NOT NULL COLLATE NOCASE,
  phone          TEXT,
  categories     TEXT NOT NULL DEFAULT '[]',      -- JSON array of category ids
  description    TEXT NOT NULL,
  ship_cost      INTEGER NOT NULL DEFAULT 0,
  free_ship_over INTEGER NOT NULL DEFAULT 0,
  base_days      INTEGER NOT NULL DEFAULT 2,
  return_days    INTEGER NOT NULL DEFAULT 7,
  warranty       TEXT,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note    TEXT,
  shop_id        TEXT REFERENCES shops(id) ON DELETE SET NULL,
  ip_hash        TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at     TEXT
);
CREATE INDEX idx_applications_status ON shop_applications(status, created_at);
-- one open application per e-mail
CREATE UNIQUE INDEX idx_applications_open_email ON shop_applications(email) WHERE status='pending';

-- sample illustrations that ship with the seed data (p1..p15)
UPDATE products SET image_url = '/img/p/' || id || '.svg'
 WHERE id GLOB 'p[0-9]*' AND CAST(substr(id,2) AS INTEGER) BETWEEN 1 AND 15 AND image_url IS NULL;
