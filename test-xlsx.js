/* 用 Node 验证 xlsx.js 生成器逻辑 */
const fs = require('fs');
const path = require('path');
/* 用本地 vendor 的 JSZip，避免依赖 npm 安装 */
const jsSrc = fs.readFileSync(path.join(__dirname, 'vendor', 'jszip.min.js'), 'utf8').replace("'use strict';", '');
const jsMod = { exports: {} };
new Function('module', 'exports', jsSrc)(jsMod, jsMod.exports);
const JSZip = jsMod.exports;
globalThis.JSZip = JSZip;

// 载入 xlsx.js（浏览器全局脚本）
const src = fs.readFileSync(path.join(__dirname, 'xlsx.js'), 'utf8').replace("'use strict';", '') + '\nmodule.exports = { buildPiXlsx };';
const mod = { exports: {} };
new Function('module', 'exports', 'require', src)(mod, mod.exports, require);
const { buildPiXlsx } = mod.exports;

/* 演示数据：公开仓库不要放真实抬头 / 银行账号 */
const company = {
  name: 'DEMO TRADING CO., LIMITED',
  website: 'https://www.example.com',
  address: 'Room 1001, 10/F, Sample Commercial Building, 88 Example Road, Kowloon, Hong Kong',
  logo: '', __stampB64: null,
};
const bank = {
  label: '美金账 (USD)',
  rows: [
    ['Beneficiary', 'DEMO TRADING CO., LIMITED'],
    ['Bank', 'SAMPLE BANK LTD.'],
    ['T/T Account (USD)', '000-000000-000'],
    ['Swift Code', 'SAMPLEHKHH'],
  ],
};

const piCS = {
  customer: 'Hyphen', no: '202601121200', date: '2026.01.12',
  currency: 'USD', showCS: true, incoterm: 'EXW', leadtime: 30,
  items: [
    { po: '', model: 'Soft Silicone Sleeve (With NFC) 14"', color: 'Black', size: "13.6'-14'", qty: 1, price: 50 },
    { po: '', model: 'Soft Silicone Sleeve (With NFC) 14"', color: 'Pink', size: "13.6'-14'", qty: 2, price: 50 },
  ],
  remarkOn: true, remark: 'Samples charge will return back after the first order .',
  terms: ['Above price is EXW, w/o tax', 'Leadtime : 30 days after deposit', 'Payment term : 50% deposit;  50% balance before shipment.', 'Packing : Customized Packing'],
  bankKey: 'usd',
};
const piNoCS = Object.assign({}, piCS, { showCS: false, currency: 'RMB' });
const piTax = Object.assign({}, piCS, { taxOn: true, taxPoint: 10 });

(async () => {
  const piMV = Object.assign({}, piCS, { showMC: true, showCS: false, sayTotal: true, docType: 'COMMERCIAL', currency: 'RMB' });
  for (const [name, pi] of [['with-cs', piCS], ['no-cs', piNoCS], ['tax', piTax], ['mv-say-ci', piMV]]) {
    const { blob, filename } = await buildPiXlsx(pi, company, bank, 'Arial');
    const buf = Buffer.from(await blob.arrayBuffer());
    const out = path.join(__dirname, `test-${name}.xlsx`);
    fs.writeFileSync(out, buf);
    console.log(name, '->', filename, buf.length, 'bytes');
    // 用 JSZip 自检结构
    const z = await JSZip.loadAsync(buf);
    const names = Object.keys(z.files);
    console.log('  parts:', names.join(', '));
    const sheet = await z.file('xl/worksheets/sheet1.xml').async('string');
    const fCount = (sheet.match(/<f>/g) || []).length;
    console.log('  formulas:', fCount, '| merges:', (sheet.match(/<mergeCell /g) || []).length);
  }
  console.log('DONE');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
