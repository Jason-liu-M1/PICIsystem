/* 文案替换：预览 + Excel 同步测试 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const JSZip = require('jszip');
const BASE = 'http://127.0.0.1:8899/index.html';
let pass = 0, fail = 0;
const chk = (n, ok, extra) => {
  ok ? pass++ : fail++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + n + (extra !== undefined ? '  -> ' + extra : ''));
};
async function sheetStrings(file) {
  const z = await JSZip.loadAsync(fs.readFileSync(file));
  const s = await z.file('xl/worksheets/sheet1.xml').async('string');
  const out = [];
  const re = /<c r="[A-Z]+\d+"[^>]*><is><t[^>]*>([\s\S]*?)<\/t><\/is>/g;
  let m; while ((m = re.exec(s))) out.push(m[1]);
  const re2 = /<c r="[A-Z]+\d+"[^>]*><v>([\s\S]*?)<\/v>/g;
  return { inline: out, xml: s };
}
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(BASE);
  await page.waitForTimeout(400);
  await page.fill('#f-customer', 'Demo Buyer');
  await page.locator('#items-body input[data-k=model]').nth(0).fill('Backcover Samsung A37');
  await page.locator('#items-body input[data-k=qty]').nth(0).fill('500');
  await page.locator('#items-body input[data-k=price]').nth(0).fill('6.9');
  await page.selectOption('#f-taxon', '1');
  await page.selectOption('#f-say', '1');
  await page.waitForTimeout(300);

  await page.click('[data-page="settings"]');
  await page.waitForTimeout(300);
  chk('文案面板已渲染', await page.locator('#text-editor input[data-tk]').count() === 22,
    await page.locator('#text-editor input[data-tk]').count());

  // 荷兰语文案
  const set = async (k, v) => { await page.fill(`#text-editor input[data-tk=${k}]`, v); };
  await set('docProforma', 'PROFORMA FACTUUR');
  await set('to', 'Aan:');
  await set('colModel', 'Artikel');
  await set('colQty', 'Aantal');
  await set('grandTotal', 'Totaal:');
  await set('taxPoint', 'Belastingtarief:');
  await set('bankTitle', 'Bankgegevens');
  await page.waitForTimeout(400);

  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(350);
  const txt = await page.textContent('#sheet');
  chk('预览标题改为荷语', txt.includes('PROFORMA FACTUUR'), 'PROFORMA FACTUUR');
  chk('预览 To: → Aan:', txt.includes('Aan:') && !txt.includes('To: A'), 'Aan: Demo Buyer');
  chk('预览列名 Artikel', txt.includes('Artikel'));
  chk('预览列名 Aantal', txt.includes('Aantal'));
  chk('预览税点标签替换', txt.includes('Belastingtarief:'));
  chk('预览总计标签替换', txt.includes('Totaal:'));
  chk('预览银行标题替换', txt.includes('Bankgegevens'));

  // 编辑器内明细表头也应同步
  const head = await page.textContent('#items-head');
  chk('编辑器表头同步 Artikel', head.includes('Artikel'), head.replace(/\s+/g, ' ').slice(0, 40));

  // 导出 Excel 校验
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#btn-xlsx')]);
  const out = path.join(__dirname, 'text-test.xlsx');
  await dl.saveAs(out);
  const { xml } = await sheetStrings(out);
  chk('Excel 含 PROFORMA FACTUUR', xml.includes('PROFORMA FACTUUR'));
  chk('Excel 含 Aan:', xml.includes('Aan:'));
  chk('Excel 含 Artikel', xml.includes('Artikel'));
  chk('Excel 含 Belastingtarief', xml.includes('Belastingtarief'));
  chk('Excel 含 Bankgegevens', xml.includes('Bankgegevens'));
  chk('Excel 公式仍在', /=SUM\(|F9\*G9|=I10\+I12|\*/.test(xml) || xml.includes('SUM('));

  // 清空单项 → 恢复默认
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.fill('#text-editor input[data-tk=docProforma]', '');
  await page.waitForTimeout(300);
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(300);
  chk('清空后恢复默认 PROFORMA INVOICE', (await page.textContent('#sheet')).includes('PROFORMA INVOICE'));

  // 恢复默认
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.click('#btn-text-reset');
  await page.waitForTimeout(250);
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(300);
  const t2 = await page.textContent('#sheet');
  chk('一键恢复全部默认', t2.includes('PROFORMA INVOICE') && t2.includes('Model name') && t2.includes('Bank Information'));

  chk('无控制台错误', errs.length === 0, errs.slice(0, 2).join(' | ') || 'none');
  await browser.close();
  fs.unlinkSync(out);
  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL PASSED') + '  (pass ' + pass + ')');
  process.exit(fail ? 1 : 0);
})();
