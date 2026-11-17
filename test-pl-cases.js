/* PL 导出边界用例：多行明细（跨页）与无 logo 公司 */
const fs = require('fs');
const dir = 'C:/Users/lenovo/WorkBuddy/2026-10-23-11-25-41/pi-system';

global.window = undefined;
const src = fs.readFileSync(dir + '/vendor/jszip.min.js', 'utf8')
  + '\n' + fs.readFileSync(dir + '/xlsx.js', 'utf8').replace("'use strict';", '')
  + '\n;global.__x = { buildPlXlsx };';
(0, eval)(src);

const seed = fs.readFileSync(dir + '/assets/data.js', 'utf8');
const data = JSON.parse(seed.match(/window\.PI_SEED_DATA = (\{[\s\S]*\});?\s*$/)[1]);
const co = Object.assign({}, data.companies[0], { __stampB64: data.companies[0].logo.split(',')[1] });
const coNoLogo = Object.assign({}, data.companies[0], { __stampB64: null });

global.state = {
  customers: [{ name: 'Hyphen', country: 'Netherlands', hsCode: '8473300000', shipTo: 'Handelsweg 25, 2988 AA Ridderkerk, Netherlands', contact: 'Mr. de Vries', phone: '+31 6 1234 5678', address: 'Handelsweg 25' }],
};

function mkItems(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      po: 'SC-26' + String(i + 1).padStart(2, '0'),
      model: `Laptop Sleeve ${13 + (i % 3)} inch A90${60 + i}-${['black', 'grey', 'navy'][i % 3]}`,
      modelcode: 'A90' + (60 + i), color: ['Black', 'Grey', 'Navy'][i % 3],
      ctns: 40 + i, qty: (40 + i) * 10, nw: 6.5, gw: 8.2, meas: '52*41*61.5',
    });
  }
  return out;
}

const base = {
  no: 'PL202611101146', date: '2026.11.10', customer: 'Hyphen', docType: 'PROFORMA',
  plDestination: '', plHsCode: '', plShipTo: '', plContact: '', plTel: '', plAddress: '', plCno: '', plOrigin: 'China',
};

(async () => {
  const cases = [
    ['pl-many', co, Object.assign({}, base, { items: mkItems(16) })],
    ['pl-nologo', coNoLogo, Object.assign({}, base, { items: mkItems(3) })],
  ];
  for (const [name, company, pi] of cases) {
    const { blob, filename } = await global.__x.buildPlXlsx(pi, company, 'Arial', {});
    fs.writeFileSync(dir + '/' + name + '.xlsx', Buffer.from(await blob.arrayBuffer()));
    const { default: JSZip } = { default: global.JSZip };
    console.log(name, '->', filename, 'ok');
  }
})().catch(e => { console.error(e); process.exit(1); });
