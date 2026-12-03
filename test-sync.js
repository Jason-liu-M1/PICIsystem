/* 换电脑场景测试：同步数据到文件夹 -> 清空浏览器数据 -> 重新打开自动恢复 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const URL = 'http://127.0.0.1:8899/index.html';
const DATA = path.join(__dirname, 'assets', 'data.js');
let pass = 0, fail = 0;
function chk(name, cond, extra) {
  (cond ? pass++ : fail++);
  console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (extra !== undefined ? '  -> ' + extra : ''));
}
const PLACEHOLDER = '/* 数据快照：整个文件夹拷到别的电脑，打开即自动载入（会在你保存单据时自动更新） */\n'
  + 'window.PI_SEED_DATA = {"__savedAt":0,"companies":[],"customers":[],"pis":[],"banks":{},"settings":{}};\n';

/* 关键：assets/data.js 存的是用户真实数据。本测试会临时改写它，结束时必须
   把原始内容原样写回；早期版本统一写成空占位，会清空真实客户库 / 历史单据。 */
const ORIGINAL_DATA = fs.existsSync(DATA) ? fs.readFileSync(DATA, 'utf8') : null;
if (!fs.existsSync(DATA)) fs.writeFileSync(DATA, PLACEHOLDER, 'utf8');

function restoreData() {
  try {
    fs.writeFileSync(DATA, ORIGINAL_DATA !== null ? ORIGINAL_DATA : PLACEHOLDER, 'utf8');
  } catch (e) {
    console.log('WARN  未能还原 assets/data.js：' + e.message);
  }
}

(async () => {
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));

    /* 造数据阶段隔离真实快照，避免真实单据 / 抬头混进断言 */
    await page.route('**/assets/data.js', r => r.fulfill({
      status: 200, contentType: 'application/javascript', body: '/* isolated for test */'
    }));
    await page.goto(URL);
    await page.waitForTimeout(400);

    // 造点数据：客户 + 单据（客户库现在是「左列表 + 右详情」结构）
    await page.click('[data-page="customers"]');
    await page.click('#btn-add-customer');
    await page.locator('#cust-detail input[data-ck="name"]').fill('Accezz');
    await page.locator('#cust-detail input[data-ck="email"]').fill('buy@accezz.nl');
    await page.click('[data-page="invoice"]');
    await page.fill('#f-customer', 'Accezz');
    await page.locator('#items-body input[data-k=model]').nth(0).fill('Backcover A37');
    await page.locator('#items-body input[data-k=qty]').nth(0).fill('500');
    await page.locator('#items-body input[data-k=price]').nth(0).fill('6.9');
    await page.waitForTimeout(200);
    await page.click('#btn-save');
    await page.waitForTimeout(300);

    // 同步到文件夹：前端 POST /api/save-data 写 assets/data.js
    // page.route 只拦 /assets/data.js 的加载，不拦这个 POST，所以能正常写入
    await page.click('[data-page="settings"]');
    await page.waitForTimeout(200);
    await page.click('#btn-sync-folder');
    await page.waitForTimeout(700);
    chk('生成 assets/data.js', fs.existsSync(DATA), fs.existsSync(DATA) ? fs.statSync(DATA).size + ' bytes' : 'missing');
    const seedTxt = fs.existsSync(DATA) ? fs.readFileSync(DATA, 'utf8') : '';
    chk('快照含客户 Accezz', seedTxt.includes('Accezz'));
    chk('快照含单据 Backcover', seedTxt.includes('Backcover A37'));
    chk('快照含 __savedAt', seedTxt.includes('__savedAt'));

    // 模拟换电脑：全新浏览器上下文（localStorage 为空，会读刚写好的快照）
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    const errs2 = [];
    page2.on('pageerror', e => errs2.push('PAGEERROR: ' + e.message));
    await page2.goto(URL);
    await page2.waitForTimeout(700);
    await page2.click('[data-page="customers"]');
    await page2.waitForTimeout(300);
    const names = await page2.locator('#cust-list [data-pick] b').evaluateAll(
      els => els.map(e => e.textContent.trim()));
    chk('新电脑自动恢复客户库', names.includes('Accezz'), JSON.stringify(names));
    await page2.click('[data-page="history"]');
    await page2.waitForTimeout(300);
    const hist = await page2.textContent('#history-body');
    chk('新电脑自动恢复历史单据', hist.includes('Accezz'));
    chk('新电脑无报错', errs2.length === 0, errs2.slice(0, 2).join(' | ') || 'none');
    chk('原机无报错', errs.length === 0, errs.slice(0, 2).join(' | ') || 'none');
  } catch (e) {
    fail++;
    console.log('FAIL  测试异常  -> ' + (e && e.message ? e.message : String(e)));
  } finally {
    if (browser) { try { await browser.close(); } catch (_) {} }
    restoreData();   // 无论成功 / 崩溃，都把真实快照原样写回
  }
  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL PASSED') + '  (pass ' + pass + ')');
  process.exit(fail ? 1 : 0);
})();
