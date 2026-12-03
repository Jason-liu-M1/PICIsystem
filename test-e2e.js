/* 端到端冒烟：Edge headless 打开页面，覆盖全部主要功能 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const results = [];
function check(name, actual, expected) {
  const ok = String(actual) === String(expected) || (expected === true && actual === true);
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  -> ${actual}${ok ? '' : ' (expect ' + expected + ')'}`);
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1400, height: 1000 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  /* 隔离真实数据快照：用例按「全新空数据」设计断言（如「抬头下拉含两个主体」），
     assets/data.js 里的真实抬头/自定义文本会让前提失效。 */
  await page.route('**/assets/data.js', r => r.fulfill({
    status: 200, contentType: 'application/javascript', body: '/* isolated for test */'
  }));
  await page.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(400);

  // 1. 基础制单
  await page.fill('#f-customer', 'Hyphen');
  await page.locator('#items-body input[data-k="model"]').nth(0).fill('Soft Silicone Sleeve 14"');
  await page.click('#btn-add-item');
  await page.locator('#items-body input[data-k="model"]').nth(1).fill('Sleeve 15"');
  await page.locator('#items-body input[data-k="qty"]').nth(1).fill('3');
  await page.locator('#items-body input[data-k="price"]').nth(1).fill('45');
  await page.fill('#f-remark', 'Samples charge will return back.');
  await page.waitForTimeout(200);
  let pv = await page.textContent('#sheet');
  check('预览含 PROFORMA', pv.includes('PROFORMA INVOICE'), true);
  check('预览含客户', pv.includes('Hyphen'), true);
  check('合计金额 135', await page.textContent('#sum-amount'), '135.00');

  // 2. 含税金
  await page.selectOption('#f-taxon', '1');
  await page.waitForTimeout(200);
  pv = await page.textContent('#sheet');
  check('含税显示 Tax point', pv.includes('Tax point'), true);
  check('含税总计 148.50', await page.textContent('#sum-total'), '148.50');

  // 3. SAY TOTAL
  await page.selectOption('#f-say', '1');
  await page.waitForTimeout(200);
  pv = await page.textContent('#sheet');
  check('SAY TOTAL 大写', /SAY TOTAL: ONE HUNDRED FORTY EIGHT US DOLLARS/.test(pv), true);

  // 4. 单据类型 -> COMMERCIAL
  await page.selectOption('#f-doctype', 'COMMERCIAL');
  await page.waitForTimeout(200);
  pv = await page.textContent('#sheet');
  check('切换 COMMERCIAL INVOICE', pv.includes('COMMERCIAL INVOICE'), true);

  // 5. Modelcode 列（Variant 已移除）
  await page.selectOption('#f-showmv', '1');
  await page.waitForTimeout(200);
  pv = await page.textContent('#sheet');
  check('显示 Modelcode 列', pv.includes('Modelcode'), true);
  check('不含 Variant 列', pv.includes('Variant'), false);

  // 6. 粘贴导入
  await page.click('#btn-paste-items');
  await page.fill('#paste-text', 'PO1\tModel A\tmcode\tBlack\t14in\t10\t2.5\nPO2\tModel B\tmcode2\tWhite\t15in\t5\t4');
  await page.uncheck('#paste-append');
  await page.click('#btn-paste-apply');
  await page.waitForTimeout(200);
  check('粘贴行数 2', await page.locator('#items-body tr').count(), 2);

  // 7. 多公司抬头
  await page.click('[data-page="settings"]');
  await page.waitForTimeout(200);
  await page.click('#btn-add-company');
  await page.waitForTimeout(150);
  await page.fill('#s-name', '深圳市恒翊科技有限公司');
  await page.waitForTimeout(150);
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(150);
  const companyOpts = await page.$$eval('#f-company option', o => o.map(x => x.textContent));
  check('抬头下拉含两个主体', companyOpts.length, 2);
  await page.selectOption('#f-company', { index: 1 });
  await page.waitForTimeout(200);
  pv = await page.textContent('#sheet');
  check('切换抬头生效', pv.includes('深圳市恒翊科技有限公司'), true);

  // 8. 保存 + 历史
  await page.click('#btn-save');
  await page.waitForTimeout(200);
  await page.click('[data-page="history"]');
  await page.waitForTimeout(200);
  check('历史含记录', (await page.textContent('#history-body')).includes('Hyphen'), true);

  // 9. 统计
  await page.click('[data-page="stats"]');
  await page.waitForTimeout(250);
  const stat = await page.textContent('#stat-cards');
  check('统计有卡片', stat.includes('累计单据'), true);
  check('客户占比有内容', (await page.textContent('#stat-customer')).includes('Hyphen'), true);

  // 10. 导出 Excel（文件名前缀 CI）
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(150);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#btn-xlsx')]);
  const out = path.join(__dirname, 'e2e-export.xlsx');
  await dl.saveAs(out);
  check('导出文件前缀 CI', dl.suggestedFilename().startsWith('CI'), true);
  check('导出体积 >10KB', fs.statSync(out).size > 10000, true);

  check('控制台无错误', errors.length ? errors.join(' | ') : 'none', 'none');

  await page.screenshot({ path: path.join(__dirname, 'smoke.png') });
  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('E2E FAIL', e.message); process.exit(1); });
