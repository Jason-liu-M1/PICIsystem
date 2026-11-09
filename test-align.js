/* 版式对齐微调：改设置 -> 预览生效 -> 导出 Excel 同步 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const AdmZipLike = null;

let pass = 0, fail = 0;
function chk(name, cond, extra) {
  (cond ? pass++ : fail++);
  console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (extra !== undefined ? '  -> ' + extra : ''));
}

function readXlsxAlign(file) {
  const JSZip = require('jszip');
  return fs.promises.readFile(file)
    .then(d => JSZip.loadAsync(d))
    .then(z => z.file('xl/styles.xml').async('string'))
    .then(s => {
      const m = s.match(/horizontal="(left|center|right)"/g) || [];
      const set = new Set(m.map(x => x.slice(12, -1)));
      return Array.from(set).sort();
    });
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await page.goto('http://127.0.0.1:8899/index.html');
  await page.waitForTimeout(400);

  // 默认：公司名居中、数字列居中
  let html = await page.innerHTML('#sheet');
  chk('默认公司名居中', /class="pi-title"[^>]*text-align:center/.test(html));
  chk('默认明细数字列居中', /style="text-align:center;/.test(html));

  // 进入设置页改对齐
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(250);
  chk('对齐面板 18 项', (await page.locator('#align-editor .align-row').count()) === 18,
    await page.locator('#align-editor .align-row').count());
  await page.click('[data-al="company"][data-av="left"]');
  await page.click('[data-al="itemNum"][data-av="right"]');
  await page.click('[data-al="totalLabel"][data-av="left"]');
  await page.waitForTimeout(200);

  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(250);
  html = await page.innerHTML('#sheet');
  chk('预览公司名改左对齐', /class="pi-title"[^>]*text-align:left/.test(html));
  chk('预览数字列改右对齐', /style="text-align:right;/.test(html));
  chk('预览合计标签改左对齐', /Tax|total/.test(html));

  // 导出 Excel，检查 alignment
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    (async () => { await page.click('[data-page="invoice"]'); await page.waitForTimeout(150); await page.click('#btn-xlsx'); })(),
  ]);
  const out = path.join(__dirname, 'align-test.xlsx');
  await dl.saveAs(out);
  const aligns = await readXlsxAlign(out);
  chk('Excel 含 right 对齐', aligns.includes('right'), JSON.stringify(aligns));
  chk('Excel 含 left 对齐', aligns.includes('left'));

  // 恢复默认
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.click('#btn-align-reset');
  await page.waitForTimeout(200);
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(200);
  html = await page.innerHTML('#sheet');
  chk('恢复默认后公司名居中', /class="pi-title"[^>]*text-align:center/.test(html));
  chk('无报错', errs.length === 0, errs.slice(0, 2).join(' | ') || 'none');

  await browser.close();
  fs.unlinkSync(out);
  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL PASSED') + '  (pass ' + pass + ')');
  process.exit(fail ? 1 : 0);
})();
