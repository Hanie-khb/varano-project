-- Products created by a shop itself (the shop may then edit that product's photo).
ALTER TABLE products ADD COLUMN created_by_shop TEXT REFERENCES shops(id) ON DELETE SET NULL;
