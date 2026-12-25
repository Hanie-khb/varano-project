-- Subscription plans, payments and the sandbox bank (a fake payment gateway used for demos/tests: no real money).
CREATE TABLE plans (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL CHECK (price >= 0), days INTEGER NOT NULL,
  features TEXT NOT NULL DEFAULT '[]', sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
INSERT INTO plans (id,name,price,days,features,sort) VALUES
 ('free','رایگان',0,0,'["ثبت کالا و قیمت","پنل نظرات و رضایت","تا ۲۰ لینک دعوت خریدار در ماه","برنامهٔ رشد با قاعده‌های داخلی"]',0),
 ('pro-month','حرفه‌ای (ماهانه)',490000,30,'["نشان «فروشگاه حرفه‌ای» کنار نام فروشگاه","تحلیل و برنامهٔ رشد با هوش مصنوعی","لینک دعوت خریدار نامحدود","پشتیبانی اولویت‌دار"]',1),
 ('pro-year','حرفه‌ای (سالانه)',4900000,365,'["همهٔ امکانات حرفه‌ای","دو ماه رایگان نسبت به پرداخت ماهانه"]',2);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES plans(id),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','canceled')),
  provider TEXT NOT NULL,
  authority TEXT UNIQUE,
  ref_id TEXT,
  card_mask TEXT,
  message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  paid_at TEXT
);
CREATE INDEX idx_payments_shop ON payments(shop_id, created_at);

CREATE TABLE subscriptions (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES plans(id),
  starts_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  payment_id INTEGER REFERENCES payments(id)
);

-- the "bank" side of the sandbox gateway (kept apart from our own payments table on purpose)
CREATE TABLE sandbox_transactions (
  authority TEXT PRIMARY KEY, amount INTEGER NOT NULL, description TEXT, callback_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','success','failed','canceled')),
  ref_id TEXT, card_mask TEXT, message TEXT, verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
