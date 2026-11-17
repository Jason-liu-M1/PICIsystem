/* 备忘录功能端到端测试：增删改查 + 日历联动 + 刷新持久化 */
const { chromium } = require('playwright-core');

const results = [];
function check(name, actual, expected) {
  const ok = String(actual) === String(expected);
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  -> ${actual}${ok ? '' : ' (expect ' + expected + ')'}`);
}
function iso(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  await page.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });
  await page.evaluate(() => {
    window.__PI_NO_MIRROR = true;
    // 测试用干净状态：清空备忘，并把 __savedAt 设得比 data.js 种子新，避免被种子覆盖
    const st = JSON.parse(localStorage.getItem('pi_system_v1') || '{}');
    st.memos = [];
    st.__savedAt = Date.now() + 60000;
    localStorage.setItem('pi_system_v1', JSON.stringify(st));
  });
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => { window.__PI_NO_MIRROR = true; });
  await page.click('[data-page="memo"]');
  await page.waitForTimeout(300);

  // 1. 打开备忘录页
  await page.click('[data-page="memo"]');
  await page.waitForTimeout(200);
  check('备忘录页可见', await page.isVisible('#page-memo.active'), 'true');
  check('空态提示', (await page.textContent('#memo-list')).includes('暂无待办'), 'true');

  // 2. 添加三条（逾期 / 今天 / 三天后）
  const rows = [
    { t: '给 Hyphen 发尾款水单', d: iso(-2) },
    { t: '催工厂确认 12 月排产', d: iso(0) },
    { t: '整理 UTOPAtouch 新品报价', d: iso(3) },
  ];
  for (const r of rows) {
    await page.fill('#memo-text', r.t);
    await page.fill('#memo-due', r.d);
    await page.click('#memo-add');
    await page.waitForTimeout(120);
  }
  // 无日期一条
  await page.fill('#memo-text', '记得续公司域名');
  await page.press('#memo-text', 'Enter');
  await page.waitForTimeout(150);

  check('条目数', await page.locator('.memo-item').count(), 4);
  check('计数文案', (await page.textContent('#memo-count')).includes('待办 4 条'), 'true');

  // 3. 日期标签文案
  const dueTexts = await page.locator('.memo-due').allTextContents();
  check('逾期标签', dueTexts.some(t => t.includes('逾期 2 天')), 'true');
  check('今天标签', dueTexts.some(t => t.includes('今天到期')), 'true');
  check('三天后标签', dueTexts.some(t => t.includes('3 天后')), 'true');
  check('无日期标签', dueTexts.some(t => t.includes('无日期')), 'true');

  // 4. 排序：逾期在最前
  check('首条为逾期项', (await page.locator('.memo-item .memo-text').first().textContent()).includes('Hyphen'), 'true');

  // 5. 勾选完成
  const firstId = await page.locator('.memo-item').first().getAttribute('data-id');
  await page.click(`[data-memotoggle="${firstId}"]`);
  await page.waitForTimeout(300);
  check('完成后未完成计数', (await page.textContent('#memo-count')).includes('待办 3 条'), 'true');

  // 6. 编辑内容（双击文本）
  await page.locator('.memo-item .memo-text').first().dblclick();
  await page.fill('.memo-edit', '催工厂确认 12 月排产（含包装）');
  await page.press('.memo-edit', 'Enter');
  await page.waitForTimeout(200);
  check('编辑已保存', (await page.locator('.memo-item .memo-text').first().textContent()).includes('含包装'), 'true');

  // 7. 筛选已完成
  await page.selectOption('#memo-filter', 'done');
  await page.waitForTimeout(200);
  check('已完成筛选条数', await page.locator('.memo-item').count(), 1);
  await page.selectOption('#memo-filter', 'open');

  // 8. 改日期（点击日期标签 -> prompt）
  page.once('dialog', d => d.accept(iso(1)));
  await page.locator('.memo-item .memo-due').first().click();
  await page.waitForTimeout(250);
  check('改日期后标签', (await page.locator('.memo-item .memo-due').first().textContent()).includes('明天到期'), 'true');

  // 9. 搜索
  await page.fill('#memo-search', '域名');
  await page.waitForTimeout(200);
  check('搜索结果条数', await page.locator('.memo-item').count(), 1);
  await page.fill('#memo-search', '');
  await page.waitForTimeout(150);

  await page.screenshot({ path: 'memo-page.png', fullPage: false });

  // 10. 日历联动
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(400);
  const memoChips = await page.locator('#cal-grid .cal-ev.memo').count();
  check('日历出现备忘块', memoChips >= 2, 'true');
  await page.screenshot({ path: 'memo-cal.png' });

  // 点击日历备忘块跳回备忘录
  await page.locator('#cal-grid .cal-ev.memo').first().click();
  await page.waitForTimeout(400);
  check('跳回备忘录页', await page.isVisible('#page-memo.active'), 'true');

  // 11. 刷新后持久化
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.click('[data-page="memo"]');
  await page.waitForTimeout(300);
  check('刷新后条目仍在', await page.locator('.memo-item').count(), 3);
  check('刷新后计数正确', (await page.textContent('#memo-count')).includes('待办 3 条'), 'true');

  // 12. 删除（确认框）
  page.once('dialog', d => d.accept());
  await page.locator('.memo-item [data-memodel]').first().click();
  await page.waitForTimeout(300);
  check('删除后条数', await page.locator('.memo-item').count(), 2);

  // 13. 清理已完成
  page.once('dialog', d => d.accept());
  await page.click('#memo-clear-done');
  await page.waitForTimeout(300);
  check('清理已完成', (await page.textContent('#memo-count')).includes('已完成 0 条'), 'true');

  check('控制台无报错', errors.length === 0 ? '0' : errors.join(' | '), '0');

  console.log(results.join('\n'));
  const fail = results.filter(r => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - fail}/${results.length} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
