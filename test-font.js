/* 分块字体：预览 + Excel 同步测试 */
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
async function fontNames(file) {
  const z = await JSZip.loadAsync(fs.readFileSync(file));
  const s = await z.file('xl/styles.xml').async('string');
  return (s.match(/<name val="([^"]+)"/g) || []).map(x => x.slice(11, -1));
}
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  /* 隔离真实数据快照：用例断言「默认跟随全局 Arial」，真实 settings.fonts
     会覆盖默认值，必须先隔离。 */
  await page.route('**/assets/data.js', r => r.fulfill({
    status: 200, contentType: 'application/javascript', body: '/* isolated for test */'
  }));
  await page.goto(BASE);
  await page.waitForTimeout(400);
  await page.fill('#f-customer', 'Hyphen');
  await page.locator('#items-body input[data-k=model]').nth(0).fill('Silicone Sleeve 14"');
  await page.locator('#items-body input[data-k=qty]').nth(0).fill('10');
  await page.locator('#items-body input[data-k=price]').nth(0).fill('5.5');
  await page.waitForTimeout(250);

  await page.click('[data-page="settings"]');
  await page.waitForTimeout(300);
  chk('分块字体面板 13 项', await page.locator('#font-editor .align-row').count() === 13,
    await page.locator('#font-editor .align-row').count());
  chk('默认选项为「跟随全局」',
    (await page.locator('#font-editor select[data-fk=title]').inputValue()) === '');

  // 公司名用 Times New Roman，表头用 Georgia
  await page.selectOption('#font-editor select[data-fk=title]', 'Times New Roman');
  await page.selectOption('#font-editor select[data-fk=head]', 'Georgia');
  await page.selectOption('#font-editor select[data-fk=item]', 'Verdana');
  await page.waitForTimeout(300);

  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(300);
  const titleFam = await page.locator('#sheet .pi-title').evaluate(el => getComputedStyle(el).fontFamily);
  const headFam = await page.locator('#sheet .pi-head th').first().evaluate(el => getComputedStyle(el).fontFamily);
  const itemFam = await page.locator('#sheet .pi-item td').nth(1).evaluate(el => getComputedStyle(el).fontFamily);
  chk('预览公司名 = Times New Roman', /Times New Roman/.test(titleFam), titleFam.slice(0, 40));
  chk('预览表头 = Georgia', /Georgia/.test(headFam), headFam.slice(0, 40));
  chk('预览明细 = Verdana', /Verdana/.test(itemFam), itemFam.slice(0, 40));

  // 未设置的块应跟随全局 Arial
  const termFam = await page.locator('#sheet .pi-terms td').first().evaluate(el => getComputedStyle(el).fontFamily);
  chk('未设置块跟随全局 Arial', /Arial/.test(termFam), termFam.slice(0, 30));

  // 导出 Excel 校验
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#btn-xlsx')]);
  const out = path.join(__dirname, 'font-test.xlsx');
  await dl.saveAs(out);
  const names = await fontNames(out);
  chk('Excel 含 Times New Roman', names.includes('Times New Roman'), [...new Set(names)].join(','));
  chk('Excel 含 Georgia', names.includes('Georgia'));
  chk('Excel 含 Verdana', names.includes('Verdana'));
  chk('Excel 仍含全局 Arial', names.includes('Arial'));

  // 切全局字体，未单独设置的块应跟随
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.selectOption('#s-font', 'Calibri');
  await page.waitForTimeout(300);
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(250);
  const termFam2 = await page.locator('#sheet .pi-terms td').first().evaluate(el => getComputedStyle(el).fontFamily);
  chk('全局切 Calibri 后条款跟随', /Calibri/.test(termFam2), termFam2.slice(0, 30));
  const titleFam2 = await page.locator('#sheet .pi-title').evaluate(el => getComputedStyle(el).fontFamily);
  chk('已单独设置的块不受全局影响', /Times New Roman/.test(titleFam2), titleFam2.slice(0, 30));

  // 恢复
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.click('#btn-font-reset');
  await page.waitForTimeout(250);
  chk('全部跟随全局后选项清空',
    (await page.locator('#font-editor select[data-fk=title]').inputValue()) === '');

  chk('无控制台错误', errs.length === 0, errs.slice(0, 2).join(' | ') || 'none');
  await browser.close();
  fs.unlinkSync(out);
  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL PASSED') + '  (pass ' + pass + ')');
  process.exit(fail ? 1 : 0);
})();
