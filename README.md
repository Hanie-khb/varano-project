# ورانو (Varano)
مقایسه هوشمند فروشگاه‌های آنلاین: سایت خریدار + پنل مدیر فروشگاه + API + پایگاه داده SQLite.

    npm run build && npm run migrate && npm run seed && npm start

راهنمای کامل استقرار: DEPLOY.md. تست‌ها: `npm test` (API)، `npm run test:algo` (الگوریتم‌ها)، و برای مرورگر (نیازمند playwright): `test:e2e`، `test:register`، `test:routes`، `test:images` (با سرور روشن).

## اشتراک و پرداخت (sandbox) و آمادگی انتشار
- درگاه پرداخت **آزمایشی** است و هیچ پول واقعی جابه‌جا نمی‌کند؛ جزئیات و کارت‌های تست در `DEPLOY.md`.
- صفحه‌های درباره/قوانین/حریم خصوصی/تماس (نمونه، نیازمند بازبینی حقوقی)، پنل «کاربران» برای بازنشانی رمز، `npm run init-admin`، `/healthz`، Dockerfile و CI اضافه شده‌اند.
- تست‌ها: `npm test` (API)، `test:algo`، `test:e2e`، `test:register`، `test:routes`، `test:images`، `test:pay`.
