const { chromium } = require('playwright'); const { spawn, execFileSync } = require('child_process'); const os=require('os'),fs=require('fs'),path=require('path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vr-empty-')); const env={...process.env,DB_PATH:path.join(dir,'e.db'),PORT:'3112',DEMO_MODE:'false',NODE_ENV:'test',SEED_ADMIN_PASSWORD:'admin-pass-123456'};
const cwd=path.join(__dirname,'..'); execFileSync('node',['--no-warnings','server/seed.js'],{env,cwd});
const { DatabaseSync }=require('node:sqlite'); const db=new DatabaseSync(env.DB_PATH);
db.exec("INSERT INTO shops (id,name,city) VALUES ('s99','فروشگاه تازه','قم')");
const srv=spawn('node',['--no-warnings','server/index.js'],{env,cwd});
(async()=>{await new Promise(r=>setTimeout(r,800));const b=await chromium.launch();const p=await b.newPage();const errs=[];
p.on('pageerror',e=>errs.push(e.message));await p.goto('http://127.0.0.1:3112/');await p.waitForSelector('.hero');
for(const h of ['shop-s99','compare','shops'])await p.evaluate(x=>{location.hash=x},h).then(()=>p.waitForTimeout(250));
await p.evaluate(()=>{location.hash='admin-overview'});await p.waitForSelector('#lgEmail');await p.fill('#lgEmail','admin@example.com');await p.fill('#lgPass','admin-pass-123456');await p.click('.login button[type=submit]');await p.waitForSelector('.kpi');
await p.selectOption('#ashop','s99');await p.waitForTimeout(600);
for(const h of ['admin-overview','admin-reviews','admin-topics','admin-competitors','admin-plan','admin-sim','admin-offers','admin-moderation','admin-account']){await p.evaluate(x=>{location.hash=x},h);await p.waitForTimeout(350);const t=await p.evaluate(()=>document.getElementById('app').innerText);if(/NaN|undefined|Infinity/.test(t))errs.push(h+' shows NaN/undefined')}
console.log('EMPTY-SHOP ERRORS:',errs.length?errs:'none');await b.close();srv.kill();process.exit(0)})().catch(e=>{console.error(e);srv.kill();process.exit(1)});
