-- Which categories each shop sells in (used for filtering shops; filled from offers and from applications).
CREATE TABLE shop_categories (
  shop_id     TEXT NOT NULL REFERENCES shops(id)      ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (shop_id, category_id)
);
CREATE INDEX idx_shop_categories_cat ON shop_categories(category_id);
INSERT OR IGNORE INTO shop_categories (shop_id, category_id)
  SELECT DISTINCT o.shop_id, p.category_id FROM offers o JOIN products p ON p.id = o.product_id;
