-- Varano database schema (SQLite). All timestamps are ISO-8601 UTC text.
-- Money is stored as integer Toman. Booleans are 0/1.

CREATE TABLE categories (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL,
  icon  TEXT,
  sort  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE shops (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  tagline         TEXT,
  city            TEXT,
  since_year      INTEGER,                         -- Jalali year
  hue             INTEGER NOT NULL DEFAULT 170,    -- avatar colour
  website_url     TEXT,
  traffic_weight  REAL NOT NULL DEFAULT 1,
  ship_cost       INTEGER NOT NULL DEFAULT 0,
  free_ship_over  INTEGER NOT NULL DEFAULT 0,
  base_days       INTEGER NOT NULL DEFAULT 2,
  return_days     INTEGER NOT NULL DEFAULT 7,
  warranty        TEXT,
  resp_rate       REAL NOT NULL DEFAULT 0 CHECK (resp_rate BETWEEN 0 AND 1),
  reply_hours     REAL NOT NULL DEFAULT 24,
  verified_rate   REAL NOT NULL DEFAULT 0 CHECK (verified_rate BETWEEN 0 AND 1),
  aov             INTEGER NOT NULL DEFAULT 0,      -- average order value
  dim_quality     REAL NOT NULL DEFAULT 3 CHECK (dim_quality   BETWEEN 0 AND 5),
  dim_delivery    REAL NOT NULL DEFAULT 3 CHECK (dim_delivery  BETWEEN 0 AND 5),
  dim_packaging   REAL NOT NULL DEFAULT 3 CHECK (dim_packaging BETWEEN 0 AND 5),
  dim_support     REAL NOT NULL DEFAULT 3 CHECK (dim_support   BETWEEN 0 AND 5),
  dim_returns     REAL NOT NULL DEFAULT 3 CHECK (dim_returns   BETWEEN 0 AND 5),
  dim_price       REAL NOT NULL DEFAULT 3 CHECK (dim_price     BETWEEN 0 AND 5),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','pending')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE products (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  short_name  TEXT NOT NULL,
  brand       TEXT,
  category_id TEXT NOT NULL REFERENCES categories(id),
  base_price  INTEGER NOT NULL DEFAULT 0,
  hue         INTEGER NOT NULL DEFAULT 170,
  icon        TEXT,
  specs       TEXT NOT NULL DEFAULT '[]',          -- JSON array of strings
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','hidden')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_products_category ON products(category_id);

CREATE TABLE offers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     TEXT NOT NULL REFERENCES shops(id)    ON DELETE CASCADE,
  product_id  TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  price       INTEGER NOT NULL CHECK (price > 0),
  ship_cost   INTEGER NOT NULL DEFAULT 0 CHECK (ship_cost >= 0),   -- effective shipping for this offer
  days        INTEGER NOT NULL DEFAULT 2 CHECK (days BETWEEN 0 AND 30),
  stock_label TEXT NOT NULL DEFAULT 'موجود',
  in_stock    INTEGER NOT NULL DEFAULT 1,
  url         TEXT,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (shop_id, product_id)
);
CREATE INDEX idx_offers_product ON offers(product_id);

CREATE TABLE offer_price_log (            -- every price change by a shop
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id  INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  price     INTEGER NOT NULL,
  ship_cost INTEGER NOT NULL,
  user_id   INTEGER,
  at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_offer_log_offer ON offer_price_log(offer_id, at);

CREATE TABLE price_snapshots (            -- lowest total price per product per day
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,               -- YYYY-MM-DD
  min_total  INTEGER NOT NULL,
  PRIMARY KEY (product_id, date)
);

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name          TEXT,
  role          TEXT NOT NULL CHECK (role IN ('admin','manager')),
  shop_id       TEXT REFERENCES shops(id) ON DELETE SET NULL,   -- required for managers
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_login_at TEXT,
  CHECK (role <> 'manager' OR shop_id IS NOT NULL)
);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,            -- sha256(token); the raw token only lives in the cookie
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  ip         TEXT,
  user_agent TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_exp  ON sessions(expires_at);

CREATE TABLE reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     TEXT NOT NULL REFERENCES shops(id)    ON DELETE CASCADE,
  product_id  TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        TEXT NOT NULL,
  verified    INTEGER NOT NULL DEFAULT 0,           -- verified purchase
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('published','pending','rejected')),
  flagged     INTEGER NOT NULL DEFAULT 0,           -- suspicious: excluded from scores
  flag_reason TEXT,
  helpful     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ip_hash     TEXT
);
CREATE INDEX idx_reviews_shop    ON reviews(shop_id, created_at);
CREATE INDEX idx_reviews_product ON reviews(product_id, created_at);
CREATE INDEX idx_reviews_status  ON reviews(status);

CREATE TABLE review_topics (
  review_id INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  topic     TEXT NOT NULL CHECK (topic IN ('quality','delivery','packaging','support','returns','price')),
  positive  INTEGER NOT NULL CHECK (positive IN (0,1)),
  PRIMARY KEY (review_id, topic)
);
CREATE INDEX idx_review_topics_topic ON review_topics(topic);

CREATE TABLE review_replies (
  review_id   INTEGER PRIMARY KEY REFERENCES reviews(id) ON DELETE CASCADE,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body        TEXT NOT NULL,
  reply_hours REAL NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE review_disputes (            -- a shop objects to a suspicious/unfair review
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  review_id  INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  shop_id    TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason     TEXT,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (review_id, shop_id)
);

CREATE TABLE price_alerts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id   TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  email        TEXT NOT NULL COLLATE NOCASE,
  target_total INTEGER NOT NULL CHECK (target_total > 0),
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  triggered_at TEXT,
  UNIQUE (product_id, email)
);
CREATE INDEX idx_alerts_product ON price_alerts(product_id, active);

CREATE TABLE outbound_clicks (            -- "go to shop" clicks (the basis of shop analytics)
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id   INTEGER REFERENCES offers(id) ON DELETE SET NULL,
  shop_id    TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ip_hash    TEXT
);
CREATE INDEX idx_clicks_shop ON outbound_clicks(shop_id, at);

CREATE TABLE shop_weekly_metrics (        -- impressions / clicks / orders per week
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  week_start  TEXT NOT NULL,              -- YYYY-MM-DD
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks      INTEGER NOT NULL DEFAULT 0,
  orders      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, week_start)
);

CREATE TABLE shop_hour_heat (             -- buying intensity by weekday x 2-hour block
  shop_id   TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  dow       INTEGER NOT NULL CHECK (dow BETWEEN 0 AND 6),
  block     INTEGER NOT NULL CHECK (block BETWEEN 0 AND 11),
  intensity REAL NOT NULL,
  PRIMARY KEY (shop_id, dow, block)
);

CREATE TABLE plan_steps (                 -- checkbox progress of the growth plan
  shop_id    TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  step_key   TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (shop_id, step_key)
);

CREATE TABLE ai_plans (                   -- generated growth plans (history)
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id    TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  source     TEXT NOT NULL,               -- 'claude' | 'template'
  model      TEXT,
  payload    TEXT NOT NULL,               -- JSON
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_ai_plans_shop ON ai_plans(shop_id, created_at);

CREATE TABLE audit_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER,
  action    TEXT NOT NULL,
  entity    TEXT,
  entity_id TEXT,
  meta      TEXT,
  at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_audit_at ON audit_log(at);
