/* 生成当前样式的 PL xlsx 供视觉检查 */
const fs = require('fs');
const dir = 'C:/Users/lenovo/WorkBuddy/2026-10-23-11-25-41/pi-system';

global.window = undefined;
const src = fs.readFileSync(dir + '/vendor/jszip.min.js', 'utf8')
  + '\n' + fs.readFileSync(dir + '/xlsx.js', 'utf8').replace("'use strict';", '')
  + '\n;global.__x = { buildPlXlsx, JSZip };';
(0, eval)(src);

// 从 data.js 取真实公司（含 logo base64）
const seed = fs.readFileSync(dir + '/assets/data.js', 'utf8');
const m = seed.match(/window\.PI_SEED_DATA = (\{[\s\S]*\});?\s*$/);
const data = JSON.parse(m[1]);
const co = data.companies[0];
const logoB64 = co.logo.split(',')[1];

global.state = {
  customers: [{
    name: 'Hyphen',
    country: 'Netherlands', hsCode: '8473300000',
    shipTo: ' Handelsweg 25, 2988 AA Ridderkerk, Netherlands',
    contact: 'Mr. de Vries', phone: '+31 6 1234 5678',
    address: ' Handelsweg 25, 2988 AA Ridderkerk',
  }],
};
co.__stampB64 = logoB64;

const pi = {
  no: 'PL202611101146', date: '2026.11.10', customer: 'Hyphen',
  docType: 'PROFORMA',
  plDestination: '', plHsCode: '', plShipTo: '', plContact: '', plTel: '', plAddress: '',
  plCno: '', plOrigin: 'China',
  items: [
    { po: 'SC-2601', model: 'Laptop Sleeve 14 inch A9068-black', modelcode: 'A9068', color: 'Black', ctns: 120, qty: 1200, nw: 6.5, gw: 8.2, meas: '52*41*61.5' },
    { po: 'SC-2602', model: 'Laptop Sleeve 15 inch A9069-grey', modelcode: 'A9069', color: 'Grey', ctns: 80, qty: 800, nw: 6.8, gw: 8.5, meas: '52*41*61.5' },
    { po: 'SC-2603', model: 'Backpack B1024-navy', modelcode: 'B1024', color: 'Navy', ctns: 60, qty: 300, nw: 9.2, gw: 11.0, meas: '60*50*55' },
  ],
};

global.__x.buildPlXlsx(pi, co, 'Arial', {}).then(({ blob, filename }) => {
  blob.arrayBuffer().then(ab => {
    fs.writeFileSync(dir + '/pl-current.xlsx', Buffer.from(ab));
    console.log('written pl-current.xlsx', filename);
  });
}).catch(e => { console.error(e); process.exit(1); });
