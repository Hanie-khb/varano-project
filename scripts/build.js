'use strict';
/* Builds:
   web/            -> the real site (index.html + app.css + app.js, served by server/)
   dist/varano-demo.html -> the single-file offline demo (no server, generated data) */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
const rd = f => fs.readFileSync(path.join(root, 'client', f), 'utf8');
const css = rd('style.css') + '\n' + rd('extra.css') + '\n' + rd('soft.css') + '\n' + rd('energy.css') + '\n' + rd('calm.css') + '\n' + rd('responsive.css');
const common = ['ui.js', 'shop.js', 'admin1.js', 'admin2.js', 'live.js', 'pages.js', 'app.js'];
const FONTS = 'https://fonts.googleapis.com/css2?family=Lalezar&family=Vazirmatn:wght@400;500;600;700;800&display=swap';

// ---- live site
const js = [rd('algo.js'), rd('data-core.js'), ...common.map(rd), rd('boot-live.js')].join('\n;\n');
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
fs.mkdirSync(path.join(root, 'web'), { recursive: true });
fs.writeFileSync(path.join(root, 'web', 'app.css'), css);
fs.writeFileSync(path.join(root, 'web', 'app.js'), js);
fs.writeFileSync(path.join(root, 'web', 'index.html'), `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>ورانو | مقایسه هوشمند فروشگاه‌های آنلاین</title>
<meta name="description" content="ورانو قیمت، هزینه ارسال، سرعت تحویل و رضایت واقعی خریداران را کنار هم می‌گذارد تا بهترین فروشگاه را برای خرید آنلاین پیدا کنید.">
<meta name="theme-color" content="#C2512A">
<meta property="og:title" content="ورانو | مقایسه هوشمند فروشگاه‌های آنلاین">
<meta property="og:description" content="بهترین فروشگاه را از نظر قیمت، کیفیت و خدمات پیدا کنید.">
<meta property="og:type" content="website">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/app.css?v=${hash(css)}">
</head>
<body>
<div id="app"></div>
<noscript><p style="padding:40px;text-align:center">برای استفاده از ورانو جاوااسکریپت را فعال کنید.</p></noscript>
<script src="/app.js?v=${hash(js)}"></script>
</body>
</html>
`);

// ---- offline single file demo (artwork is inlined as data URIs so the file works on its own)
require('./gen-images');
const imgMap = {};
for (const f of fs.readdirSync(path.join(root, 'web', 'img', 'p'))) if (f.endsWith('.svg')) imgMap[f.replace('.svg', '')] = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'web', 'img', 'p', f)).toString('base64');
const jsOff = [rd('algo.js'), rd('data-core.js'), rd('data-gen.js'), ...common.map(rd), 'window.__IMGS=' + JSON.stringify(imgMap) + ';', rd('boot-offline.js')].join('\n;\n');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'varano-demo.html'), `<title>ورانو</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<style>
${css}
</style><div id="app"></div><script>
${jsOff}
</script>
`);
console.log('built web/ (' + Math.round(js.length / 1024) + ' KB js, ' + Math.round(css.length / 1024) + ' KB css) and dist/varano-demo.html');
