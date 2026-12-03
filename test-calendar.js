/* 交期日历 + 删除 Variant 回归测试 */
const path = require('path');
const { chromium } = require('playwright-core');

const results = [];
function check(name, actual, expected) {
  const ok = String(actual) === String(expected) || (expected === true && actual === true);
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  -> ${actual}${ok ? '' : ' (expect ' + expected + ')'}`);
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  /* 隔离真实数据快照：用例按「全新空数据」设计断言，assets/data.js 里的
     真实单据/抬头/设置会让前提失效（属测试环境问题，非产品 BUG）。 */
  await page.route('**/assets/data.js', r => r.fulfill({
    status: 200, contentType: 'application/javascript', body: '/* isolated for test */'
  }));
  await page.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(400);

  /* ---------- 1. Variant 已移除 ---------- */
  await page.selectOption('#f-showmv', '1');
  await page.waitForTimeout(200);
  let pv = await page.textContent('#sheet');
  check('开启 Modelcode 后无 Variant 列', pv.includes('Variant'), false);
  const heads = await page.$$eval('#items-head th', th => th.map(x => x.textContent.trim()));
  check('明细表头无 Variant', heads.some(h => /Variant/i.test(h)), false);
  await page.selectOption('#f-showmv', '0');

  /* ---------- 2. 交期按日期 ---------- */
  await page.fill('#f-customer', 'Hyphen');
  await page.locator('#items-body input[data-k="model"]').nth(0).fill('Silicone Sleeve 14"');
  await page.locator('#items-body input[data-k="qty"]').nth(0).fill('10');
  await page.locator('#items-body input[data-k="price"]').nth(0).fill('12');
  await page.waitForTimeout(150);

  await page.selectOption('#f-leadmode', 'date');
  await page.waitForTimeout(150);
  check('日期模式显示日期输入', await page.isVisible('#f-leaddate'), true);
  check('日期模式隐藏天数输入', await page.isVisible('#f-leadtime'), false);
  await page.fill('#f-leaddate', '2026-12-26');
  await page.waitForTimeout(250);

  let term2 = await page.locator('#terms-list textarea').nth(1).inputValue();
  check('条款第二条为 Cargo ready date', term2, 'Cargo ready date: before 26th December 2026');
  pv = await page.textContent('#sheet');
  check('预览含交期日期句', pv.includes('Cargo ready date: before 26th December 2026'), true);
  check('交期提示为距今天数', /距今 \d+ 天/.test(await page.textContent('#f-leadhint')), true);

  // 序数后缀检查（1st / 2nd / 3rd / 4th）
  for (const [iso, want] of [['2026-12-01', '1st'], ['2026-12-02', '2nd'], ['2026-12-03', '3rd'], ['2026-12-04', '4th'], ['2026-12-11', '11th'], ['2026-12-21', '21st']]) {
    await page.fill('#f-leaddate', iso);
    await page.waitForTimeout(80);
    const t = await page.locator('#terms-list textarea').nth(1).inputValue();
    check(`序数 ${iso}`, t.includes(want), true);
  }
  await page.fill('#f-leaddate', '2026-12-26');
  await page.waitForTimeout(150);

  // 切回天数模式
  await page.selectOption('#f-leadmode', 'days');
  await page.waitForTimeout(150);
  term2 = await page.locator('#terms-list textarea').nth(1).inputValue();
  check('切回天数恢复 Leadtime 句', term2, 'Leadtime : 30 days after deposit');
  await page.selectOption('#f-leadmode', 'date');
  await page.fill('#f-leaddate', '2026-12-26');
  await page.waitForTimeout(200);

  await page.click('#btn-save');
  await page.waitForTimeout(250);

  /* ---------- 3. 推算型（按天数）单据 ---------- */
  await page.click('#btn-new');
  await page.waitForTimeout(200);
  await page.fill('#f-customer', 'Acme');
  await page.locator('#items-body input[data-k="model"]').nth(0).fill('Sleeve 15"');
  await page.locator('#items-body input[data-k="qty"]').nth(0).fill('2');
  await page.locator('#items-body input[data-k="price"]').nth(0).fill('50');
  await page.selectOption('#f-leadmode', 'days');
  await page.fill('#f-leadtime', '2');
  await page.waitForTimeout(200);
  await page.click('#btn-save');
  await page.waitForTimeout(250);

  /* ---------- 4. 日历页 ---------- */
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(300);
  check('日历标题为当前月', /^\d{4} 年 \d{1,2} 月$/.test((await page.textContent('#cal-title')).trim()), true);
  check('当月显示推算事件 Acme', (await page.textContent('#cal-grid')).includes('Acme'), true);
  check('推算事件有虚线样式', await page.locator('#cal-grid .cal-ev.est').count() > 0, true);
  check('本月清单含 Acme', (await page.textContent('#cal-list')).includes('Acme'), true);
  check('清单状态含推算', (await page.textContent('#cal-list')).includes('推算'), true);

  // 翻到 12 月（按当前月份动态翻页，跨年也适用）
  for (let i = 0; i < 12; i++) {
    if ((await page.textContent('#cal-title')).trim().endsWith('12 月')) break;
    await page.click('#cal-next');
    await page.waitForTimeout(120);
  }
  check('翻到 12 月', (await page.textContent('#cal-title')).includes('12 月'), true);
  const dec = await page.textContent('#cal-grid');
  check('12/26 显示客户 Hyphen', dec.includes('Hyphen'), true);
  const noText = await page.locator('#items-body').count();
  check('12 月清单含 Hyphen', (await page.textContent('#cal-list')).includes('Hyphen'), true);
  check('12 月事件非推算', await page.locator('#cal-grid .cal-ev:not(.est)').count() > 0, true);

  // 客户筛选
  await page.selectOption('#cal-filter', 'Hyphen');
  await page.waitForTimeout(250);
  const filtered = await page.textContent('#cal-grid');
  check('筛选后仅 Hyphen', filtered.includes('Hyphen') && !filtered.includes('Acme'), true);
  await page.selectOption('#cal-filter', '');
  await page.waitForTimeout(200);

  // 点击「日期模式」那张（Hyphen / 12-26）载入单据。
  // 12 月里还有推算单据 Acme（排在 12/26 之前），用 first() 会点错。
  const badge = page.locator('#cal-grid .cal-ev').filter({ hasText: 'Hyphen' }).first();
  const badgeText = (await badge.textContent()).trim();
  await badge.click();
  await page.waitForTimeout(300);
  check('点击后跳到制单页', await page.locator('#page-invoice').evaluate(e => e.classList.contains('active')), true);
  check('载入的客户名一致', badgeText.includes(await page.inputValue('#f-customer')), true);
  check('载入后交期模式保留', await page.inputValue('#f-leadmode'), 'date');
  check('载入后交期日期保留', await page.inputValue('#f-leaddate'), '2026-12-26');

  // 隐藏推算
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(200);
  await page.click('#cal-today');
  await page.waitForTimeout(200);
  await page.uncheck('#cal-est');
  await page.waitForTimeout(250);
  check('关闭推算后当月无事件', (await page.textContent('#cal-grid')).includes('Acme'), false);
  await page.check('#cal-est');

  /* ---------- 5. PO 号显示 + 撤回保存 ---------- */
  // 当前在制单页，载入的是 Hyphen（12/26）单
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(250);
  await page.locator('#items-body input[data-k="po"]').nth(0).fill('PO-8899');
  await page.waitForTimeout(150);
  check('撤回按钮初始不可点', await page.isDisabled('#btn-undo'), true);
  await page.click('#btn-save');
  await page.waitForTimeout(250);
  check('覆盖保存后可撤回', await page.isEnabled('#btn-undo'), true);

  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(250);
  for (let i = 0; i < 12; i++) {
    if ((await page.textContent('#cal-title')).trim().endsWith('12 月')) break;
    await page.click('#cal-next');
    await page.waitForTimeout(120);
  }
  check('日历含 PO 号', (await page.textContent('#cal-grid')).includes('PO-8899'), true);
  check('清单含 PO 号', (await page.textContent('#cal-list')).includes('PO-8899'), true);

  // 覆盖成错误内容 -> 撤回
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(150);
  await page.locator('#items-body input[data-k="po"]').nth(0).fill('PO-WRONG');
  await page.fill('#f-customer', '改错的客户');
  await page.click('#btn-save');
  await page.waitForTimeout(250);
  const savedCust = await page.evaluate(() =>
    state.pis.find(p => p.leadDate === '2026-12-26' && p.leadMode === 'date').customer);
  check('覆盖后存档被改错', savedCust, '改错的客户');
  await page.click('#btn-undo');
  await page.waitForTimeout(300);
  check('撤回后客户恢复', await page.inputValue('#f-customer'), 'Hyphen');
  check('撤回后 PO 恢复', await page.locator('#items-body input[data-k="po"]').nth(0).inputValue(), 'PO-8899');
  check('仍有更早的撤回记录可用', await page.isEnabled('#btn-undo'), true);
  await page.click('#btn-undo');
  await page.waitForTimeout(300);
  check('再次撤回后按钮置灰', await page.isDisabled('#btn-undo'), true);

  /* ---------- 6. 导出 Excel 仍正常（无 Variant 列） ---------- */
  await page.click('[data-page="invoice"]');
  await page.waitForTimeout(150);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#btn-xlsx')]);
  check('可导出 Excel', /\.xlsx$/.test(dl.suggestedFilename()), true);

  check('控制台无错误', errors.length ? errors.join(' | ') : 'none', 'none');

  await page.screenshot({ path: path.join(__dirname, 'calendar.png') });
  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CALENDAR TEST CRASH', e.message); process.exit(1); });
