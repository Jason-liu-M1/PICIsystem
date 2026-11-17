/* 验证：双击模式（file://）下能否通过本地服务直接设置系统壁纸 */
const path = require('path');
const { chromium } = require('playwright-core');

const FILE_URL = 'file:///C:/Users/lenovo/WorkBuddy/2026-10-23-11-25-41/pi-system/index.html';
const uses = [];
function chk(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  uses.push(ok);
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' => ' + JSON.stringify(got) + (ok ? '' : ' (want ' + JSON.stringify(want) + ')'));
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  // 测试不写 assets/data.js，避免测试数据污染真实快照
  await page.addInitScript(() => { window.__PI_NO_MIRROR = true; });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(FILE_URL, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  chk('页面协议是 file:', await page.evaluate(() => location.protocol), 'file:');

  // 1. 跨域能否连上本地服务
  const up = await page.evaluate(() => pingServer(true));
  chk('file:// 下能连到本地服务', up, true);

  // 2. API 地址是绝对地址
  chk('API 地址', await page.evaluate(() => apiUrl('screen')),
    'http://127.0.0.1:8899/api/screen');

  // 3. 真实读分辨率
  chk('读到真实分辨率', await page.evaluate(() => wpTargetSize()), { w: 1920, h: 1080 });

  // 4. 真实设置壁纸（这一步会真的改桌面）
  const r = await page.evaluate(() => buildWallpaper(true, true));
  chk('壁纸设置成功', { ok: r.ok, applied: r.applied }, { ok: true, applied: true });
  chk('壁纸按真实分辨率生成', r.bytes > 20000, true);

  // 5. 状态提示应该显示已连接
  await page.click('[data-page="calendar"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => wpStatusHint());
  await page.waitForTimeout(400);
  const hint = await page.textContent('#wp-hint');
  chk('提示为“已连接”', hint.includes('已连接'), true);

  // 6. 自动刷新壁纸默认勾选
  chk('自动刷新壁纸默认开启', await page.isChecked('#wp-auto'), true);

  chk('控制台无错误', errors.length ? errors.join(' | ') : 'none', 'none');

  await browser.close();
  const bad = uses.filter(x => !x).length;
  console.log(bad ? `\n${bad} 项失败` : '\n全部通过');
  process.exit(bad ? 1 : 0);
})();
