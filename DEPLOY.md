# راهنمای استقرار ورانو روی هاست و دامنه

## پیش‌نیاز
- Node.js نسخه **۲۲٫۱۳ یا بالاتر** (SQLite داخلی Node استفاده می‌شود؛ نیازی به نصب پکیج نیست).
  اگر هاست شما نسخه پایین‌تری دارد: `npm i better-sqlite3` را اجرا کنید (برنامه خودش آن را انتخاب می‌کند).
- هیچ وابستگی npm دیگری وجود ندارد.

## ساختار پروژه
```
server/        سرور Node (API، احراز هویت، فایل‌های استاتیک)
  migrations/  اسکیمای پایگاه داده (001_init.sql)
  seed.js      داده نمونه و ساخت حساب‌ها
  rollup.js    کار روزانه (آمار، قیمت روز، هشدار قیمت)
client/        سورس فرانت‌اند
web/           خروجی ساخته‌شده‌ی سایت (توسط npm run build)
scripts/       build.js و backup.js
test/          تست API و تست مرورگر
dist/varano-demo.html   نسخه‌ی تک‌فایلی نمایشی (بدون سرور)
```

## راه‌اندازی اولیه (هر روش استقرار)
```bash
cp .env.example .env        # مقدارها را ویرایش کنید (SITE_URL, IP_SALT, ...)
npm run build               # ساخت web/ (اگر web/ از قبل در بسته هست لازم نیست)
npm run migrate             # ساخت جدول‌ها
npm run seed                # فقط برای داده نمونه + ساخت حساب‌ها (رمزها یک‌بار چاپ می‌شود)
npm start                   # اجرا روی PORT
```
- برای سایت واقعی: `DEMO_MODE=false`. اگر نمی‌خواهید داده نمونه داشته باشید، `seed` را اجرا نکنید و حساب ادمین را با `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` و `node server/seed.js --no-users` (برای نمونه) یا درج مستقیم در جدول `users` بسازید.
- `DEMO_MODE=true` برای ارائه: پنل مدیر بدون ورود باز است و نوشتن در پایگاه داده بسته است.
- بعد از اولین ورود، رمزها را از «حساب کاربری» عوض کنید و فایل `data/initial-credentials.txt` را پاک کنید.

## روش ۱: VPS با nginx (پیشنهادی)
1. دامنه را در DNS با رکورد A به IP سرور وصل کنید.
2. کد را در `/srv/varano` بگذارید و مراحل بالا را اجرا کنید (`NODE_ENV=production`, `TRUST_PROXY=true`, `HOST=127.0.0.1`).
3. سرویس systemd (`/etc/systemd/system/varano.service`):
```ini
[Unit]
Description=Varano
After=network.target
[Service]
WorkingDirectory=/srv/varano
ExecStart=/usr/bin/node --no-warnings server/index.js
Restart=always
User=varano
EnvironmentFile=/srv/varano/.env
[Install]
WantedBy=multi-user.target
```
   سپس `systemctl enable --now varano`.
4. nginx:
```nginx
server {
  listen 80; server_name example.ir www.example.ir;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
5. گواهی HTTPS: `certbot --nginx -d example.ir -d www.example.ir`
6. کرون‌ها:
```
15 3 * * *  cd /srv/varano && npm run rollup
30 3 * * *  cd /srv/varano && npm run backup
```

## روش ۲: هاست اشتراکی با cPanel (Setup Node.js App)
1. Node.js ≥ 22.13 را انتخاب کنید (اگر موجود نیست، با پشتیبانی هاست هماهنگ کنید یا از `better-sqlite3` استفاده کنید).
2. Application root = پوشه پروژه، Startup file = `server/index.js`، Application URL = دامنه.
3. متغیرهای `.env` را در بخش Environment variables وارد کنید (`TRUST_PROXY=true`).
4. در Terminal هاست: `npm run migrate && npm run seed` (یا ساخت حساب‌ها).
5. SSL را از AutoSSL / Let's Encrypt فعال کنید و Cron Jobs را برای `rollup` و `backup` اضافه کنید.
این مسیر روی هاست شما آزموده نشده است؛ مراحل استاندارد cPanel است.

## امنیت (چک‌لیست قبل از انتشار)
- HTTPS فعال و `SITE_URL` با `https://` تنظیم شده باشد.
- `IP_SALT` یک رشته تصادفی طولانی باشد؛ `.env` و پوشه `data/` از وب در دسترس نباشد (سرور فقط پوشه `web/` را سرو می‌کند).
- رمزهای اولیه عوض و `initial-credentials.txt` پاک شود.
- از پوشه `data/` پشتیبان بگیرید (`npm run backup`) و نسخه را بیرون از سرور نگه دارید.
- در لایه nginx یا هاست، محدودیت درخواست (rate limit) اضافه کنید؛ سرور فقط محدودیت داخلی ساده دارد.

## هوش مصنوعی (اختیاری)
`ANTHROPIC_API_KEY` را روی سرور بگذارید تا دکمه «تحلیل دوباره» در برنامه رشد با Claude کار کند. بدون کلید، قاعده‌های داخلی استفاده می‌شود. مسیر با یک API شبیه‌ساز تست شده؛ با کلید واقعی هنوز آزموده نشده است.

## ورود داده واقعی
فعلاً کاتالوگ (فروشگاه و کالا) از طریق SQL یا اسکریپت درج می‌شود (جدول‌های `shops`, `products`, `offers`). مدیران فروشگاه قیمت و موجودی را از پنل (بخش «قیمت‌ها و موجودی») تغییر می‌دهند. پنل ثبت فروشگاه/کالا و ورود گروهی (CSV/فید) هنوز ساخته نشده است.

## محدودیت‌های شناخته‌شده
- SQLite روی یک سرور مناسب ترافیک متوسط است؛ برای چند سرور باید به PostgreSQL مهاجرت کرد.
- سایت یک اپلیکیشن تک‌صفحه‌ای با مسیرهای `#` است؛ صفحه کالا/فروشگاه برای موتورهای جستجو ایندکس جدا ندارد (برای سئو، رندر سمت سرور لازم است).
- فرانت کل داده ۹۰ روز اخیر را یک‌جا می‌گیرد؛ تا چند صد کالا و چند هزار نظر مناسب است، بعد از آن باید صفحه‌بندی اضافه شود.
- ارسال ایمیل هشدار قیمت پیاده نشده؛ هشدارهای فعال‌شده در `data/outbox.log` ثبت می‌شوند.
- آمار «نمایش» و «سفارش» فروشگاه‌ها نیازمند اتصال به ردیابی/فروشگاه است؛ فقط «کلیک به فروشگاه» واقعی ثبت می‌شود.
