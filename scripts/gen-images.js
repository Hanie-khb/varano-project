'use strict';
/* Generates original product artwork (web/img/p/<id>.svg) using scripts/art.js.
   They are illustrations, not photographs: real photos are uploaded from the admin panel. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { render } = require('./art');
const root = path.join(__dirname, '..');
const code = ['algo.js', 'data-core.js', 'data-gen.js'].map(f => fs.readFileSync(path.join(root, 'client', f), 'utf8')).join('\n') + '\n;generateRaw()';
const raw = vm.runInContext(code, vm.createContext({}));
const out = path.join(root, 'web', 'img', 'p');
fs.mkdirSync(out, { recursive: true });
for (const p of raw.products) fs.writeFileSync(path.join(out, p.id + '.svg'), render(p));
console.log('generated ' + raw.products.length + ' product illustrations');
