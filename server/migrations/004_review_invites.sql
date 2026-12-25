-- Review invitations: single-use, expiring links a shop gives to its buyers.
-- Only a sha256 hash of the token is stored. The invite is a shop attestation, not proof of purchase.
CREATE TABLE review_invites (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     TEXT NOT NULL REFERENCES shops(id)    ON DELETE CASCADE,
  product_id  TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  label       TEXT,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  review_id   INTEGER REFERENCES reviews(id) ON DELETE SET NULL
);
CREATE INDEX idx_invites_shop ON review_invites(shop_id, created_at);
