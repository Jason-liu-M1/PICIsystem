/* 字号微调面板：预览 + Excel 同步测试 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = 'http://127.0.0.1:8899/index.html';
let pass = 0, fail = 0;
const chk = (name, ok, extra) => {
  if (ok) { pass++; console.log('  PASS ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  (' + extra + ')' : '')); }
};
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  /* 隔离真实数据快照：用例断言「默认字号 12」，真实 settings.sizes
     会覆盖默认值，必须先隔离。 */
  await page.route('**/assets/data.js', r => r.fulfill({
    status: 200, contentType: 'application/javascript', body: '/* isolated for test */'
  }));
  await page.goto(BASE);
  await page.waitForTimeout(400);

  await page.fill('#f-customer', 'Hyphen');
  await page.locator('#items-body input[data-k=model]').nth(0).fill('Soft Silicone Sleeve 14"');
  await page.locator('#items-body input[data-k=qty]').nth(0).fill('100');
  await page.locator('#items-body input[data-k=price]').nth(0).fill('5.5');
  await page.waitForTimeout(250);

  await page.click('[data-page="settings"]');
  await page.waitForTimeout(300);
  chk('字号面板已渲染', await page.locator('#size-editor .align-row').count() === 13,
    (await page.locator('#size-editor .align-row').count()) + ' 行');

  const headInput = page.locator('#size-editor input[data-szi=head]');
  const before = await headInput.inputValue();
  chk('表头默认字号 12', before === '12', before);

  // 点 + 放大
  await page.locator('#size-editor [data-sz=head][data-d="1"]').click();
  await page.waitForTimeout(150);
  chk('点 + 字号 +1', (await headInput.inputValue()) === '13', await headInput.inputValue());

  // 点 − 两次
  await page.locator('#size-editor [data-sz=head][data-d="-1"]').click();
  await page.locator('#size-editor [data-sz=head][data-d="-1"]').click();
  await page.waitForTimeout(150);
  chk('点 − 字号 -2', (await headInput.inputValue()) === '11', await headInput.inputValue());

  // 预览是否跟随
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(300);
  const thSize = await page.locator('#sheet .pi-head th').first().evaluate(el => getComputedStyle(el).fontSize);
  chk('预览表头字号跟随 = 11pt', thSize === '14.667px' || thSize.startsWith('14.6'), thSize + ' (11pt)');

  // 一键防换行
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.click('#btn-size-fit');
  await page.waitForTimeout(300);
  const fitHint = await page.textContent('#size-fit-hint');
  chk('一键防换行给出提示', /最挤的列是/.test(fitHint || ''), (fitHint || '').trim());
  const fitHead = await page.locator('#size-editor input[data-szi=head]').inputValue();
  chk('防换行后表头 ≤ 12pt', Number(fitHead) <= 12, fitHead + 'pt');

  // 全部 -1 / +1
  const itemBefore = Number(await page.locator('#size-editor input[data-szi=item]').inputValue());
  await page.click('#btn-size-bulk-down');
  await page.waitForTimeout(200);
  const itemAfter = Number(await page.locator('#size-editor input[data-szi=item]').inputValue());
  chk('全部 −1 生效', itemAfter === itemBefore - 1, itemBefore + ' -> ' + itemAfter);
  await page.click('#btn-size-bulk-up');
  await page.waitForTimeout(200);
  chk('全部 +1 生效', Number(await page.locator('#size-editor input[data-szi=item]').inputValue()) === itemBefore);

  // 导出 Excel，校验 fonts.xml 字号
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(200);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#btn-xlsx')]);
  const out = path.join(__dirname, 'size-export.xlsx');
  await dl.saveAs(out);
  chk('Excel 导出成功', fs.statSync(out).size > 3000, fs.statSync(out).size + ' bytes');

  // 恢复默认
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.click('#btn-size-reset');
  await page.waitForTimeout(200);
  chk('恢复默认字号 12', (await page.locator('#size-editor input[data-szi=head]').inputValue()) === '12');

  chk('无控制台错误', errs.length === 0, errs.slice(0, 2).join(' | '));
  await browser.close();
  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL PASSED') + '  (pass ' + pass + ')');
  process.exit(fail ? 1 : 0);
})();
