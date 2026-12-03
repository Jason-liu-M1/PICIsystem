/* 桌面壁纸功能测试：canvas 生成 + /api/wallpaper 落盘（不真正改桌面壁纸） */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const results = [];
function check(name, actual, expected) {
  const ok = String(actual) === String(expected) || (expected === true && actual === true);
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  -> ${actual}${ok ? '' : ' (expect ' + expected + ')'}`);
}
const WALL = path.join(process.env.LOCALAPPDATA || '', 'PI-System', 'wallpaper.png');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  await page.goto('http://127.0.0.1:8899/index.html', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(400);

  // 拦截 commit：把 apply 改成 false，避免测试真的改用户的桌面壁纸
  await page.evaluate(() => {
    const of = window.fetch;
    window.__wpResp = null;
    window.fetch = async (u, o) => {
      const isWp = String(u).includes('/api/wallpaper');
      if (isWp && o && o.body) {
        const j = JSON.parse(o.body); j.apply = false;
        o = Object.assign({}, o, { body: JSON.stringify(j) });
      }
      const r = await of(u, o);
      if (isWp) { try { window.__wpResp = await r.clone().json(); } catch (e) {} }
      return r;
    };
  });

  /* 造两张单据：一张按日期，一张按天数推算 */
  await page.fill('#f-customer', 'Hyphen');
  await page.locator('#items-body input[data-k="model"]').nth(0).fill('Silicone Sleeve 14"');
  await page.locator('#items-body input[data-k="qty"]').nth(0).fill('10');
  await page.locator('#items-body input[data-k="price"]').nth(0).fill('12');
  await page.selectOption('#f-leadmode', 'date');
  await page.fill('#f-leaddate', '2026-11-16');
  await page.waitForTimeout(200);
  await page.click('#btn-save');
  await page.waitForTimeout(250);

  await page.click('#btn-new');
  await page.waitForTimeout(200);
  await page.fill('#f-customer', 'Acme Trading');
  await page.locator('#items-body input[data-k="model"]').nth(0).fill('Sleeve 15"');
  await page.locator('#items-body input[data-k="qty"]').nth(0).fill('2');
  await page.locator('#items-body input[data-k="price"]').nth(0).fill('50');
  await page.selectOption('#f-leadmode', 'days');
  await page.fill('#f-leadtime', '9');
  await page.waitForTimeout(200);
  await page.click('#btn-save');
  await page.waitForTimeout(250);

  /* 壁纸 */
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(300);
  check('壁纸卡片存在', await page.isVisible('#btn-wallpaper'), true);
  check('服务已连接提示', (await page.textContent('#wp-hint')).includes('可直接设置'), true);

  await page.click('#btn-wallpaper');
  await page.waitForTimeout(1200);

  const resp = await page.evaluate(() => window.__wpResp);
  check('接口返回 ok', resp && resp.ok, true);
  check('后端收到图片体积 >20KB', resp && resp.bytes > 20000, true);
  check('apply=false 时未改系统壁纸', resp && resp.applied, false);
  check('预览已渲染', await page.isVisible('#wp-preview'), true);

  const px = await page.evaluate(() => {
    const img = document.querySelector('#wp-preview');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const set = new Set();
    for (let i = 0; i < d.length; i += 4 * 53) set.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return { w: c.width, h: c.height, colors: set.size };
  });
  check('壁纸尺寸为屏幕分辨率', `${px.w}x${px.h}`, '1920x1080');
  check('壁纸有内容（颜色层级 >15）', px.colors > 15, true);

  check('壁纸文件已落盘', fs.existsSync(WALL), true);
  if (fs.existsSync(WALL)) {
    const sz = fs.statSync(WALL).size;
    check('落盘文件 >20KB', sz > 20000, true);
    check('PNG 头正确', fs.readFileSync(WALL).slice(1, 4).toString(), 'PNG');
  }

  /* 深色主题 */
  await page.selectOption('#wp-theme', 'dark');
  await page.waitForTimeout(900);
  const dark = await page.evaluate(() => {
    const img = document.querySelector('#wp-preview');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const p = c.getContext('2d').getImageData(5, 5, 1, 1).data;
    return { r: p[0], g: p[1], b: p[2] };
  });
  check('深色主题背景变暗', dark.r + dark.g + dark.b < 120, true);

  /* 翻月后预览刷新 */
  await page.click('#cal-next');
  await page.waitForTimeout(900);
  const title = await page.textContent('#cal-title');
  /* 动态算「下个月」，不要写死月份：否则跨月后每月都会误报 */
  const expectTitle = await page.evaluate(() => {
    const n = new Date();
    const m = new Date(n.getFullYear(), n.getMonth() + 1, 1);
    return `${m.getFullYear()} 年 ${m.getMonth() + 1} 月`;
  });
  check('翻月后日历切到下月', title.trim() === expectTitle, true);
  const resp2 = await page.evaluate(() => window.__wpResp);
  check('翻月不自动提交（仅本地重绘）', resp2 && resp2.bytes, resp && resp.bytes);

  /* 下载壁纸 */
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#btn-wallpaper-dl')]);
  check('可下载壁纸图片', /交货日历-\d{4}年\d{1,2}月\.png$/.test(dl.suggestedFilename()), true);

  /* 选项记忆 + 打开软件自动刷新 */
  let wpCalls = 0;
  await page.route('**/api/wallpaper', async route => {
    wpCalls++;
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, applied: true, bytes: 1 }),
    });
  });
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(250);
  await page.check('#wp-auto');
  await page.waitForTimeout(300);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2600);
  check('深色主题已记忆', await page.inputValue('#wp-theme'), 'dark');
  check('打开软件自动刷新壁纸', wpCalls >= 1, true);
  await page.unroute('**/api/wallpaper');
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(250);
  await page.uncheck('#wp-auto');
  await page.waitForTimeout(200);

  check('控制台无错误', errors.length ? errors.join(' | ') : 'none', 'none');

  /* ---------- file://（双击打开）模式 ---------- */
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await p2.addInitScript(() => { window.__PI_NO_MIRROR = true; });
  const errors2 = [];
  p2.on('console', m => { if (m.type() === 'error') errors2.push(m.text()); });
  p2.on('pageerror', e => errors2.push('PAGEERROR: ' + e.message));
  await p2.goto('file:///' + __dirname.replace(/\\/g, '/') + '/index.html', { waitUntil: 'load' });
  await p2.evaluate(() => localStorage.clear());
  await p2.reload({ waitUntil: 'load' });
  await p2.waitForTimeout(600);
  check('file:// 能连上本地服务', await p2.evaluate(() => pingServer(true)), true);
  check('file:// 提示已连接', (await p2.textContent('#wp-hint')).includes('已连接'), true);

  /* 服务在跑：双击模式也直接调接口（apply 改 false，不动真实壁纸） */
  await p2.evaluate(() => {
    const of = window.fetch;
    window.__wpResp2 = null;
    window.fetch = async (u, o) => {
      const isWp = String(u).includes('/api/wallpaper');
      if (isWp && o && o.body) {
        const j = JSON.parse(o.body); j.apply = false;
        o = Object.assign({}, o, { body: JSON.stringify(j) });
      }
      const r = await of(u, o);
      if (isWp) { try { window.__wpResp2 = await r.clone().json(); } catch (e) {} }
      return r;
    };
  });
  await p2.click('[data-page="calendar"]');
  await p2.waitForTimeout(300);
  await p2.click('#btn-wallpaper');
  await p2.waitForTimeout(1500);
  const r2 = await p2.evaluate(() => window.__wpResp2);
  check('file:// 点设壁纸直接走接口', r2 && r2.ok, true);
  check('file:// 壁纸按真实分辨率生成', r2 && r2.bytes > 20000, true);

  /* 服务不可用：兜底自动下载 PNG */
  const err2Before = errors2.slice();
  await p2.route('http://127.0.0.1:8899/**', route => route.abort());
  await p2.waitForTimeout(150);
  const [dl2] = await Promise.all([p2.waitForEvent('download', { timeout: 10000 }), p2.click('#btn-wallpaper')]);
  check('服务不可用时自动下载 PNG', /交货日历-\d{4}年\d{1,2}月\.png$/.test(dl2.suggestedFilename()), true);
  await p2.unroute('http://127.0.0.1:8899/**');
  await p2.evaluate(() => { serverUp = null; lastServerPing = 0; });
  check('file:// 无报错', err2Before.length ? err2Before.join(' | ') : 'none', 'none');
  await p2.close();

  /* ---------- 自动模式（计划任务用无头浏览器打开 ?wp=auto）---------- */
  const p3 = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const err3 = [];
  p3.on('pageerror', e => err3.push(e.message));
  await p3.goto('http://127.0.0.1:8899/index.html?wp=auto', { waitUntil: 'load' });
  let autoTitle = '';
  for (let i = 0; i < 16; i++) {
    await p3.waitForTimeout(500);
    autoTitle = await p3.title();
    if (autoTitle.startsWith('PI_WP_')) break;
  }
  check('自动模式跑完并标记完成', autoTitle, 'PI_WP_DONE');
  check('自动模式无报错', err3.length ? err3.join(' | ') : 'none', 'none');
  await p3.close();

  await page.screenshot({ path: path.join(__dirname, 'wp-shot.png') });
  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('WALLPAPER TEST CRASH', e.message); process.exit(1); });
