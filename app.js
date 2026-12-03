/* 外贸 PI 制单系统 - 主逻辑 */
'use strict';

const LS_KEY = 'pi_system_v1';
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

/* ---------- 本地服务（壁纸接口）----------
   双击 index.html 打开时页面在 file://，本地服务跑在 127.0.0.1:8899，
   用绝对地址跨域调用；http:// 打开时用相对地址。 */
const API_BASE = location.protocol === 'file:' ? 'http://127.0.0.1:8899' : '';
const apiUrl = (p) => `${API_BASE}/api/${p}`;
let serverUp = null;   // null=未检测 true=可用 false=不可用
let lastServerPing = 0;

async function pingServer(force) {
  const now = Date.now();
  if (!force && serverUp !== null && now - lastServerPing < 8000) return serverUp;
  lastServerPing = now;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch(apiUrl('screen'), { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    serverUp = r.ok;
  } catch (e) {
    serverUp = false;
  }
  return serverUp;
}

/* ---------- 默认数据 ---------- */
const DEFAULT_BANK_USD = [
  ['Beneficiary', 'DEMO TRADING CO., LIMITED'],
  ['Address', 'Room 1001, 10/F, Sample Commercial Building, 88 Example Road, Kowloon, Hong Kong'],
  ['Bank', 'SAMPLE BANK LTD.'],
  ['Bank Address', "1 Demo Street, Central, Hong Kong"],
  ['T/T Account (USD)', '000-000000-000'],
  ['Swift Code', 'SAMPLEHKHH'],
];
const DEFAULT_BANK_CORP = [
  ['户名', '（请填写公司户名）'],
  ['开户行', '（请填写开户银行）'],
  ['账号', '（请填写对公账号）'],
  ['联行号', ''],
];
const DEFAULT_BANK_PERSONAL = [
  ['户名', '（请填写姓名）'],
  ['开户行', '（请填写开户银行）'],
  ['账号', '（请填写卡号）'],
];
const DEFAULT_TERMS = [
  'Above price is {INCOTERM}, w/o tax',
  'Leadtime : {DAYS} days after deposit',
  'Payment term : 50% deposit;  50% balance before shipment.',
  'Packing : Customized Packing',
];

function defaultState() {
  return {
    company: null,
    companies: [
      {
        id: 'co_hk', name: 'DEMO TRADING CO., LIMITED',
        website: 'https://www.example.com',
        address: 'Room 1001, 10/F, Sample Commercial Building, 88 Example Road, Kowloon, Hong Kong',
        logo: (typeof window.PI_DEFAULT_LOGO === 'string' && window.PI_DEFAULT_LOGO) ? window.PI_DEFAULT_LOGO : 'assets/logo.png',
      },
    ],
    companyId: 'co_hk',
    banks: {
      usd: { label: '美金账 (USD)', rows: DEFAULT_BANK_USD.map(r => r.slice()) },
      corp: { label: '内地公账 (RMB)', rows: DEFAULT_BANK_CORP.map(r => r.slice()) },
      personal: { label: '内地私账 (RMB)', rows: DEFAULT_BANK_PERSONAL.map(r => r.slice()) },
    },
    defaultTerms: DEFAULT_TERMS.slice(),
    settings: {
      font: 'Arial',
      align: Object.assign({}, (typeof window.PI_DEFAULT_ALIGN === 'object' ? window.PI_DEFAULT_ALIGN : {})),
      sizes: Object.assign({}, (typeof window.PI_DEFAULT_SIZES === 'object' ? window.PI_DEFAULT_SIZES : {})),
      fonts: {},
      texts: {},
      wp: { theme: 'light', avoid: true, auto: true },
    },
    customers: [],
    pis: [],
    memos: [],
  };
}

function normalize(s) {
  const d = defaultState();
  // 老版本单抬头 -> 多抬头迁移
  let companies = s.companies;
  if (!companies || !companies.length) {
    const old = s.company || d.companies[0];
    companies = [Object.assign({}, old, { id: old.id || 'co_hk' })];
  }
  return {
    __savedAt: Number(s.__savedAt) || 0,
    companies,
    companyId: s.companyId || companies[0].id,
    company: Object.assign(d.companies[0], s.company || {}),
    banks: Object.assign(d.banks, s.banks || {}),
    defaultTerms: Array.isArray(s.defaultTerms) ? s.defaultTerms : d.defaultTerms,
    settings: Object.assign(d.settings, s.settings || {}, {
      align: Object.assign(d.settings.align, (s.settings && s.settings.align) || {}),
      sizes: Object.assign(d.settings.sizes, (s.settings && s.settings.sizes) || {}),
      fonts: Object.assign(d.settings.fonts, (s.settings && s.settings.fonts) || {}),
      texts: Object.assign(d.settings.texts, (s.settings && s.settings.texts) || {}),
    }),
    customers: s.customers || [],
    pis: s.pis || [],
    memos: (Array.isArray(s.memos) ? s.memos : []).map(m => ({
      id: String(m.id || ('m' + Math.random().toString(36).slice(2, 9))),
      text: String(m.text || ''),
      due: String(m.due || ''),
      done: !!m.done,
      createdAt: Number(m.createdAt) || Date.now(),
      doneAt: Number(m.doneAt) || 0,
    })).filter(m => m.text),
    exportDirName: s.exportDirName || '',
  };
}
function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.warn('load fail', e); }
  return defaultState();
}
function getAlign() {
  if (!state.settings) state.settings = {};
  if (!state.settings.align) state.settings.align = Object.assign({}, window.PI_DEFAULT_ALIGN || {});
  return state.settings.align;
}
function getSizes() {
  if (!state.settings) state.settings = {};
  if (!state.settings.sizes) state.settings.sizes = Object.assign({}, window.PI_DEFAULT_SIZES || {});
  return state.settings.sizes;
}
const FONT_LIST = [
  'Arial', 'Calibri', 'Times New Roman', 'Microsoft YaHei', 'SimSun',
  'Georgia', 'Verdana', 'Tahoma', 'Consolas',
];
function getFonts() {
  if (!state.settings) state.settings = {};
  if (!state.settings.fonts) state.settings.fonts = {};
  return state.settings.fonts;
}
function getTexts() {
  const d = (typeof window.PI_DEFAULT_TEXTS === 'object' ? window.PI_DEFAULT_TEXTS : {});
  if (!state.settings) state.settings = {};
  if (!state.settings.texts) state.settings.texts = {};
  return Object.assign({}, d, state.settings.texts);
}
function baseFont() { return (state.settings && state.settings.font) || 'Arial'; }
/* 分块字体：未单独设置则跟随全局 */
function fontOf(key) { return getFonts()[key] || baseFont(); }

let syncTimer = null;
function autoMirror() {
  // 本地服务在跑时，保存后静默把数据快照写进 assets/data.js
  // 作用：① 自动备份 ② 计划任务的每日壁纸能从 data.js 读到最新单据
  // 只在 file://（也就是你日常双击打开的入口）写，避免测试页面把脏数据写进快照
  if (location.protocol !== 'file:') return;
  if (window.__PI_NO_MIRROR) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    /* 服务常常比页面晚 1~2 秒才起来；这里再探一次，避免 data.js 停在旧数据，
       否则每日自动壁纸虽然天天重画，内容却是几天前的。 */
    let up = serverUp;
    if (!up) up = await pingServer(true);
    if (!up) return;
    try {
      await fetch(apiUrl('save-data'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
    } catch (e) { /* 服务没起就算了，下次保存 / 打开软件还会再同步 */ }
  }, 1200);
}

function save() {
  state.__savedAt = Date.now();
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { console.warn(e); }
  autoMirror();
  autoBackup();
}

/* 打开软件时把当前数据推一次到 data.js（不改 __savedAt，避免反复“载入文件数据”提示）；
   这样即使很久没保存过，每日自动壁纸也能拿到最新单据 */
function mirrorNow() {
  if (location.protocol !== 'file:' || window.__PI_NO_MIRROR) return;
  if (!serverUp) return;
  fetch(apiUrl('save-data'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  }).catch(() => {});
}

/* 随文件夹携带的数据快照（assets/data.js）比本机新时自动载入 */
function applyFolderSeed() {
  const seed = window.PI_SEED_DATA;
  if (!seed || typeof seed !== 'object' || !seed.companies) return false;
  /* 自动壁纸模式（?wp=auto / ?shot=1）跑在全新的临时浏览器 profile 里，
     localStorage 与日常入口不共享，必须无条件以 data.js 快照为准。 */
  const q = new URLSearchParams(location.search);
  const forced = q.get('wp') === 'auto' || q.get('shot') === '1';
  const raw = localStorage.getItem(LS_KEY);
  let localAt = 0;
  try { localAt = Number((JSON.parse(raw || '{}').__savedAt) || 0); } catch (e) { localAt = 0; }
  const seedAt = Number(seed.__savedAt) || 0;
  if (!forced && raw && seedAt <= localAt) return false;
  state = normalize(seed);
  state.__savedAt = seedAt || Date.now();
  save();
  return true;
}

let state = load();
function getCompany() {
  return state.companies.find(c => c.id === state.companyId) || state.companies[0] || { name: '', website: '', address: '', logo: '' };
}
function getPiCompany(pi) {
  return state.companies.find(c => c.id === (pi && pi.companyId)) || getCompany();
}

/* ---------- 工具 ---------- */
function pad(n) { return String(n).padStart(2, '0'); }
function nowParts() {
  const d = new Date();
  return {
    no: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`,
    date: `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`,
  };
}
/* 单号去重：yyyyMMddHHmm 同一分钟里连开多张单时自动 +1 分钟 */
function uniquePiNo(no) {
  const taken = n => (state.pis || []).some(p => String(p.no) === String(n));
  let t = String(no || '');
  if (!taken(t)) return t;
  for (let i = 0; i < 600; i++) {
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(t);
    if (!m) return t + '-' + (i + 1);
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5] + 1);
    t = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
    if (!taken(t)) return t;
  }
  return t;
}
function fmtMoney(n) {
  return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtQty(n) { return Number(n) || 0; }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeName(s) { return String(s || '').replace(/[\\/:*?"<>|]/g, '').trim(); }
let toastTimer = null;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* 粘贴行解析：优先按标准列序，否则智能识别末尾数量/单价 */
function mapPastedRow(cols) {
  const show = cur.showCS;
  const isNum = s => s !== '' && /^[\d,]+(\.\d+)?$/.test(s.replace(/,/g, ''));
  const expect = show ? 6 : 4;
  const n = cols.length;
  if (n === expect) {
    // 标准：PO, Model, [Color, Size], QTY, Price
    return show
      ? { po: cols[0], model: cols[1], color: cols[2], size: cols[3], qty: cols[4], price: cols[5] }
      : { po: cols[0], model: cols[1], color: '', size: '', qty: cols[2], price: cols[3] };
  }
  if (n === 3 && isNum(cols[1]) && isNum(cols[2]))
    return { po: '', model: cols[0], color: '', size: '', qty: cols[1], price: cols[2] };
  let price = '', qty = '';
  if (n >= 2 && isNum(cols[n - 1])) { price = cols[n - 1]; if (isNum(cols[n - 2])) qty = cols[n - 2]; }
  const headEnd = price !== '' ? (qty !== '' ? n - 2 : n - 1) : n;
  const head = cols.slice(0, headEnd);

  // 前导字段顺序与当前列方案一致：po, [modelcode], model, [color], [size]
  const headKeys = ['po'];
  if (cur.showMC) headKeys.push('modelcode');
  headKeys.push('model');
  if (show) headKeys.push('color', 'size');

  const row = { po: '', modelcode: '', model: '', color: '', size: '', qty, price };
  if (!head.length) return row;
  if (head.length === headKeys.length) {
    headKeys.forEach((k, i) => row[k] = head[i]);
    return row;
  }
  // 列数不匹配：最长的一列视为型号，其余按序填入剩余字段
  let mi = head.reduce((best, x, i) => head[i].length > head[best].length ? i : best, 0);
  const rest = head.filter((_, i) => i !== mi);
  let ri = 0;
  headKeys.forEach(k => { if (k === 'model') row.model = head[mi]; else row[k] = rest[ri++] || ''; });
  return row;
}

/* 表头识别：从 Excel 连表头一起复制时，按关键词自动对应列 */
const PASTE_HEAD_PATTERNS = [
  ['ctn', /^(ctn|ctnno|c\/?no|cartonno|箱号|箱)$/],
  ['model', /^(p\/n|pn|partno|itemno|item|型号|品名|产品名称)$/],
  ['modelcode', /^(materialcode|material|code|modelcode|itemcode|编码|物料编码|产品编码|货号)$/],
  ['color', /^(color|colour|颜色)$/],
  ['po', /^(po|pono|po#|ponumber|订单号|客户po)$/],
  ['ctns', /^(ctns|carton|cartons|ctnqty|箱数|外箱数)$/],
  ['qty', /^(qty|quantity|pcs|数量)$/],
  ['nw', /^(nw|nwkg|netweight|净重)$/],
  ['gw', /^(gw|gwkg|grossweight|毛重)$/],
  ['meas', /^(meas|meascm|measurement|measurements|尺寸|箱规|外箱尺寸|体积)$/],
  ['price', /^(price|unitprice|单价|价格)$/],
];
function detectPasteHeader(cols) {
  const keys = cols.map(raw => {
    const s = String(raw || '').toLowerCase().replace(/[\s.()（）:：'"’]/g, '');
    if (!s) return '';
    const hit = PASTE_HEAD_PATTERNS.find(([, re]) => re.test(s));
    return hit ? hit[0] : '';
  });
  return keys.filter(Boolean).length >= 2 ? keys : null;
}
const PL_FIELD_ORDER = ['ctn', 'model', 'modelcode', 'color', 'po', 'ctns', 'qty', 'nw', 'gw', 'meas'];
function isBlankItem(it) {
  if (!it) return true;
  return !['po', 'model', 'modelcode', 'color', 'price', 'ctns', 'nw', 'gw', 'meas', 'size']
    .some(k => String(it[k] || '').trim());
}
function blankItem() {
  return { ctn: '', po: '', model: '', modelcode: '', color: '', size: '', qty: '', price: '', ctns: '', nw: '', gw: '', meas: '' };
}
function numCell(v) {
  return String(v == null ? '' : v).replace(/[,\s￥$€£]/g, '');
}
function itemFromMapped(cols, map) {
  const it = blankItem();
  cols.forEach((v, i) => {
    const k = map[i];
    if (!k) return;
    it[k] = (k === 'qty' || k === 'price' || k === 'ctns' || k === 'nw' || k === 'gw') ? numCell(v) : v;
  });
  return it;
}

/* 客户模板 */
function applyTemplate(cust) {
  const t = cust.template;
  cur.currency = t.currency != null ? t.currency : cur.currency;
  cur.showCS = !!t.showCS;
  cur.taxOn = !!t.taxOn;
  cur.taxPoint = t.taxPoint != null ? t.taxPoint : 10;
  if (t.incoterm) { cur.terms = cur.terms.map(x => x.split(cur.incoterm).join(t.incoterm)); cur.incoterm = t.incoterm; lastIncoterm = t.incoterm; }
  if (t.leadMode) cur.leadMode = t.leadMode;
  if (t.leadDate != null) cur.leadDate = t.leadDate;
  if (t.leadtime != null) cur.leadtime = t.leadtime;
  applyLeadTerm(cur);
  if (Array.isArray(t.terms) && t.terms.length) cur.terms = t.terms.slice();
  if (t.bankKey && state.banks[t.bankKey]) cur.bankKey = t.bankKey;
  fillEditor();
  toast(`已导入「${cust.name}」通用模板`);
}

/* ---------- 当前单据 ---------- */
function newPI() {
  const t = nowParts();
  return {
    id: 'pi_' + Date.now(),
    companyId: state.companyId,
    docType: 'PROFORMA',
    customer: '', no: t.no, date: t.date,
    currency: 'USD', showCS: true, showMC: false, incoterm: 'EXW', leadtime: 30,
    leadMode: 'days', leadDate: '',
    taxOn: false, taxPoint: 10, sayTotal: false,
    done: false,
    showPL: false, plHsCode: '', plOrigin: 'China', plDestination: '', plCno: '', plShipTo: '',
    items: [ { po: '', model: '', modelcode: '', color: '', size: '', qty: 1, price: '', ctns: '', nw: '', gw: '', meas: '' } ],
    remarkOn: true, remark: '',
    terms: state.defaultTerms.map(x => x.replaceAll('{INCOTERM}', 'EXW').replaceAll('{DAYS}', '30')),
    bankKey: 'usd',
  };
}
let cur = newPI();
let lastIncoterm = cur.incoterm;

function piTotals(pi) {
  let q = 0, a = 0;
  pi.items.forEach(it => { q += Number(it.qty) || 0; a += (Number(it.qty) || 0) * (Number(it.price) || 0); });
  const tax = pi.taxOn ? a * (Number(pi.taxPoint) || 0) / 100 : 0;
  return { qty: q, amount: a, tax, total: a + tax };
}

/* ---------- 交期：按天数 / 按指定日期 ---------- */
const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ORD_SUF = ['th', 'st', 'nd', 'rd'];
function ord(n) {
  const v = Math.abs(n) % 100;
  if (v >= 11 && v <= 13) return n + 'th';
  return n + (ORD_SUF[n % 10] || 'th');
}
/* '2026-12-26' -> '26th December 2026' */
function enDate(iso) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(iso || '').trim());
  if (!m) return '';
  return `${ord(+m[3])} ${MONTH_EN[+m[2] - 1]} ${m[1]}`;
}
/* '2026.10.26' / '2026-10-26' -> Date */
function parsePiDate(s) {
  const m = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d.getTime()) ? null : d;
}
function isoOf(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function defaultLeadDate() { const d = new Date(); d.setDate(d.getDate() + (Number(cur.leadtime) || 30)); return isoOf(d); }

function leadSentence(pi) {
  const p = pi || cur;
  if (p.leadMode === 'date' && p.leadDate) {
    const t = enDate(p.leadDate);
    return t ? `Cargo ready date: before ${t}` : '';
  }
  return `Leadtime : ${p.leadtime || 0} days after deposit`;
}
const LEAD_RE = /^(?:leadtime|cargo\s+ready\s+date)\s*:/i;
/* 把交期句写进条款（默认落在第 2 条），找不到就插入 */
function applyLeadTerm(pi) {
  const p = pi || cur;
  const s = leadSentence(p);
  if (!s) return;
  let i = p.terms.findIndex(t => LEAD_RE.test(String(t || '').trim()));
  if (i < 0) i = p.terms.findIndex(t => /\bdays after deposit\b/i.test(String(t || '')));
  if (i < 0) p.terms.splice(Math.min(1, p.terms.length), 0, s);
  else p.terms[i] = s;
}
function syncLeadInputs() {
  const isDate = cur.leadMode === 'date';
  $('#f-leadmode').value = cur.leadMode || 'days';
  $('#f-leaddate').style.display = isDate ? '' : 'none';
  $('#f-leadtime').style.display = isDate ? 'none' : '';
  $('#f-leaddate').value = cur.leadDate || '';
  $('#f-leadtime').value = cur.leadtime;
  syncLeadHint();
}
function syncLeadHint() {
  const el = $('#f-leadhint');
  if (!el) return;
  if (cur.leadMode === 'date' && cur.leadDate) {
    const d = parsePiDate(cur.leadDate);
    if (!d) { el.textContent = ''; return; }
    const diff = Math.round((d - new Date(new Date().toDateString())) / 86400000);
    el.textContent = diff > 0 ? `距今 ${diff} 天` : (diff === 0 ? '就是今天' : `已过去 ${-diff} 天`);
  } else {
    const n = Number(cur.leadtime) || 0;
    const base = parsePiDate(cur.date);
    if (base && n) {
      const d = new Date(base.getTime() + n * 86400000);
      el.textContent = `预计交货 ${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
    } else el.textContent = '';
  }
}

/* ---------- Tab 切换 ---------- */
$$('.app-header .tab').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.app-header .tab').forEach(b => b.classList.toggle('active', b === btn));
    $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + btn.dataset.page));
    if (btn.dataset.page === 'history') renderHistory();
    if (btn.dataset.page === 'customers') renderCustomers();
    if (btn.dataset.page === 'stats') renderStats();
    if (btn.dataset.page === 'calendar') renderCalendar();
    if (btn.dataset.page === 'memo') renderMemos();
    if (btn.dataset.page === 'settings') renderSettings();
  });
});

/* ---------- 编辑器绑定 ---------- */
function bindEditor() {
  $('#f-customer').addEventListener('input', e => { cur.customer = e.target.value; renderPreview(); });
  $('#f-customer').addEventListener('change', e => {
    const name = e.target.value.trim();
    cur.customer = name;
    const cust = custOf(name);
    if (!cust) { renderPreview(); return; }
    /* 出货习惯：只填空字段，不覆盖手填内容 */
    const fills = [];
    if (!cur.plDestination && cust.country) { cur.plDestination = cust.country; fills.push('目的国'); }
    if (!cur.plHsCode && cust.hsCode) { cur.plHsCode = cust.hsCode; fills.push('HS CODE'); }
    if (!cur.plShipTo && cust.shipTo) { cur.plShipTo = cust.shipTo; fills.push('SHIP TO'); }
    if (fills.length) {
      if ($('#f-pldest')) $('#f-pldest').value = cur.plDestination || '';
      if ($('#f-plhs')) $('#f-plhs').value = cur.plHsCode || '';
      if ($('#f-plshipto')) $('#f-plshipto').value = cur.plShipTo || '';
    }
    if (cust.template) {
      const t = cust.template;
      const brief = [t.incoterm, t.currency, t.taxOn ? `含税${t.taxPoint}%` : '不含税', state.banks[t.bankKey] ? state.banks[t.bankKey].label : ''].filter(Boolean).join(' / ');
      if (confirm(`检测到「${name}」已保存制单模板：${brief}\n\n是否套用？`)) applyTemplate(cust);
    }
    if (fills.length) toast(`已按「${name}」的出货习惯带出：${fills.join('、')}`);
    renderPreview();
  });
  $('#f-no').addEventListener('input', e => { cur.no = e.target.value; renderPreview(); });
  $('#f-date').addEventListener('input', e => { cur.date = e.target.value; renderPreview(); });
  $('#btn-renew-no').addEventListener('click', () => {
    const t = nowParts(); cur.no = t.no; cur.date = t.date;
    $('#f-no').value = t.no; $('#f-date').value = t.date; renderPreview();
  });
  $('#f-company').addEventListener('change', e => { cur.companyId = e.target.value; renderPreview(); });
  $('#f-doctype').addEventListener('change', e => { cur.docType = e.target.value; renderPreview(); });
  $('#f-currency').addEventListener('change', e => { cur.currency = e.target.value; renderPreview(); syncSum(); });
  $('#f-showcs').addEventListener('change', e => { cur.showCS = e.target.value === '1'; renderItemsHead(); renderItemsBody(); renderPreview(); });
  $('#f-showmv').addEventListener('change', e => { cur.showMC = e.target.value === '1'; renderItemsHead(); renderItemsBody(); renderPreview(); });
  $('#f-say').addEventListener('change', e => { cur.sayTotal = e.target.value === '1'; renderPreview(); });
  $('#f-incoterm').addEventListener('change', e => {
    const v = e.target.value;
    cur.terms = cur.terms.map(t => t.split(lastIncoterm).join(v));
    cur.incoterm = v; lastIncoterm = v;
    renderTerms(); renderPreview();
  });
  $('#f-leadmode').addEventListener('change', e => {
    cur.leadMode = e.target.value;
    if (cur.leadMode === 'date' && !cur.leadDate) cur.leadDate = defaultLeadDate();
    syncLeadInputs(); applyLeadTerm(); renderTerms(); renderPreview();
  });
  $('#f-leadtime').addEventListener('input', e => {
    cur.leadtime = e.target.value || '0';
    if (cur.leadMode === 'days') { applyLeadTerm(); renderTerms(); renderPreview(); }
    syncLeadHint();
  });
  $('#f-leaddate').addEventListener('change', e => {
    cur.leadDate = e.target.value || '';
    if (cur.leadMode === 'date') { applyLeadTerm(); renderTerms(); renderPreview(); }
    syncLeadHint();
  });
  $('#f-taxon').addEventListener('change', e => { cur.taxOn = e.target.value === '1'; $('#wrap-taxpoint').style.display = cur.taxOn ? '' : 'none'; renderPreview(); syncSum(); });
  $('#f-taxpoint').addEventListener('input', e => { cur.taxPoint = e.target.value || 0; renderPreview(); syncSum(); });
  $('#f-remark-on').addEventListener('change', e => { cur.remarkOn = e.target.checked; renderPreview(); });
  $('#f-remark').addEventListener('input', e => { cur.remark = e.target.value; renderPreview(); });
  $('#f-bank').addEventListener('change', e => { cur.bankKey = e.target.value; renderBankPreview(); renderPreview(); });

  $('#btn-add-item').addEventListener('click', () => {
    cur.items.push({ po: '', model: '', modelcode: '', color: '', size: '', qty: 1, price: '', ctns: '', nw: '', gw: '', meas: '' });
    renderItemsBody(); renderPreview();
  });

  /* 装箱列（Packing List 用） */
  $('#f-showpl').addEventListener('change', e => {
    cur.showPL = e.target.checked;
    if ($('#pl-batch')) $('#pl-batch').style.display = cur.showPL ? '' : 'none';
    renderItemsHead(); renderItemsBody();
  });
  /* 批量填充装箱数据 */
  if ($('#btn-pl-batch')) $('#btn-pl-batch').addEventListener('click', () => {
    const meas = ($('#plb-meas').value || '').trim();
    const nw = ($('#plb-nw').value || '').trim();
    const gw = ($('#plb-gw').value || '').trim();
    if (!meas && !nw && !gw) { toast('先填箱规或重量'); return; }
    const onlyEmpty = $('#plb-empty').checked;
    let n = 0;
    cur.items.forEach(it => {
      let changed = false;
      if (meas && (!onlyEmpty || !it.meas)) { it.meas = meas; changed = true; }
      if (nw && (!onlyEmpty || !it.nw)) { it.nw = nw; changed = true; }
      if (gw && (!onlyEmpty || !it.gw)) { it.gw = gw; changed = true; }
      if (changed) n++;
    });
    renderItemsBody(); renderPreview();
    toast(n ? `已套用到 ${n} 行` : '没有可填充的行');
  });
  /* 完单状态 */
  $('#f-done').addEventListener('change', e => {
    cur.done = e.target.checked;
    toast(cur.done ? '已标记完单：日历与壁纸里会变成绿色' : '已改回未完单');
    if (state.pis.some(p => p.id === cur.id)) {
      const p = state.pis.find(x => x.id === cur.id);
      p.done = cur.done; save(); renderHistory();
    }
    if ($('#wp-auto') && $('#wp-auto').checked) buildWallpaper(true, true).catch(() => {});
  });
  ['plhs', 'plorigin', 'pldest', 'plcno'].forEach(k => {
    const el = $('#f-' + k);
    if (!el) return;
    el.addEventListener('input', e => {
      const map = { plhs: 'plHsCode', plorigin: 'plOrigin', pldest: 'plDestination', plcno: 'plCno', plshipto: 'plShipTo' };
      cur[map[k]] = e.target.value;
    });
  });
  /* PI -> CI 一键转换：两张单互相标注，PI 默认隐藏，日历/壁纸只算 CI 一次 */
  $('#btn-to-ci').addEventListener('click', () => {
    if (!cur.customer.trim()) { toast('请先填写客户名称'); return; }
    if (cur.docType === 'COMMERCIAL') { toast('当前已经是 CI 了；转 CI 只针对 PI'); return; }
    /* 源 PI 先落进存档，否则关联无对象 */
    const tt0 = piTotals(cur);
    const srcSnap = JSON.parse(JSON.stringify(cur));
    srcSnap.totalQty = tt0.qty; srcSnap.totalAmount = tt0.total;
    srcSnap.savedAt = new Date().toLocaleString('zh-CN', { hour12: false });
    let srcIdx = state.pis.findIndex(p => p.id === srcSnap.id);
    if (srcIdx < 0) { state.pis.unshift(srcSnap); srcIdx = 0; } else { state.pis[srcIdx] = srcSnap; }
    const src = state.pis[srcIdx];
    if (src.supersededBy) {
      const old = state.pis.find(x => x.id === src.supersededBy);
      if (!confirm(`这张 PI 已经转成过 CI ${old ? old.no : ''}。\n再转一次会生成第二张 CI，确定继续？`)) return;
    }

    const t = nowParts();
    const copy = JSON.parse(JSON.stringify(src));
    delete copy.supersededBy; delete copy.supersededNo;
    copy.id = 'pi_' + Date.now();
    copy.docType = 'COMMERCIAL';
    copy.no = uniquePiNo(t.no); copy.date = t.date;
    copy.savedAt = new Date().toLocaleString('zh-CN', { hour12: false });
    copy.fromPiId = src.id; copy.fromNo = src.no;
    const tt = piTotals(copy);
    copy.totalQty = tt.qty; copy.totalAmount = tt.total;

    src.supersededBy = copy.id; src.supersededNo = copy.no;
    state.pis.unshift(copy);
    save(); renderHistory();
    cur = JSON.parse(JSON.stringify(copy)); lastIncoterm = cur.incoterm;
    fillEditor();
    if ($('#wp-auto') && $('#wp-auto').checked) buildWallpaper(true, true).catch(() => {});
    toast(`已生成 CI ${copy.no}；PI ${src.no} 已归档，勾选「显示已转 CI 的 PI」可查看`);
  });
  /* 导出 Packing List */
  $('#btn-pl').addEventListener('click', () => exportPl(cur));

  $('#btn-paste-items').addEventListener('click', () => {
    $('#paste-box').style.display = $('#paste-box').style.display === 'none' ? '' : 'none';
  });
  $('#btn-paste-cancel').addEventListener('click', () => { $('#paste-box').style.display = 'none'; });
  $('#btn-paste-apply').addEventListener('click', () => {
    const text = $('#paste-text').value;
    if (!text.trim()) { toast('请先粘贴内容'); return; }
    let rows = text.trim().split(/\r?\n/).map(l => l.split('\t').map(x => x.trim())).filter(r => r.some(x => x));
    if (!rows.length) { toast('未识别到有效行'); return; }

    /* 1. 先看第一行是不是表头 */
    let map = detectPasteHeader(rows[0]);
    const gotHeader = !!map;
    if (gotHeader) rows = rows.slice(1);
    if (!rows.length) { toast('只粘到表头，没有数据行'); return; }

    /* 2. 没有表头时按所选格式推断列 */
    const mode = $('#paste-mode') ? $('#paste-mode').value : 'auto';
    const width = rows[0].length;
    if (!map) {
      const wantPL = mode === 'pl' || (mode === 'auto' && cur.showPL && width >= 8);
      if (wantPL) map = PL_FIELD_ORDER.slice(0, Math.min(width, PL_FIELD_ORDER.length));
    }

    const parsed = rows.map(r => (map ? itemFromMapped(r, map) : mapPastedRow(r)))
      .filter(r => (r.model || r.modelcode || r.po || r.qty !== '') && !(r.qty === '' && r.price === '' && r.ctns === '' && !r.model));

    if (!parsed.length) { toast('未识别到有效产品行，检查一下列是否对得上'); return; }
    const append = $('#paste-append').checked;
    /* 追加时清掉原来的空白行，避免粘完多出一行空行 */
    const base = append ? cur.items.filter(it => !isBlankItem(it)) : [];
    cur.items = base.concat(parsed);
    if (!cur.showPL && parsed.some(r => r.ctns || r.meas || r.nw || r.gw)) {
      cur.showPL = true;
      if ($('#f-showpl')) $('#f-showpl').checked = true;
      if ($('#pl-batch')) $('#pl-batch').style.display = '';
    }
    renderItemsHead(); renderItemsBody(); renderPreview();
    $('#paste-box').style.display = 'none'; $('#paste-text').value = '';
    const kind = map && map.includes('ctns') ? '装箱' : 'PI';
    toast(`已导入 ${parsed.length} 行${gotHeader ? '（按表头识别）' : ''}${kind === '装箱' ? '，装箱列已自动打开' : ''}`);
  });
  $('#btn-add-term').addEventListener('click', () => {
    cur.terms.push(''); renderTerms(); renderPreview();
  });

  $('#btn-save').addEventListener('click', saveCurrent);
  $('#btn-new').addEventListener('click', () => {
    cur = newPI(); lastIncoterm = cur.incoterm;
    fillEditor(); toast('已新建空白单据');
  });
  $('#btn-xlsx').addEventListener('click', () => exportXlsx(cur));
  $('#btn-pdf').addEventListener('click', () => exportPdf(cur));
}

function fillEditor() {
  $('#f-customer').value = cur.customer;
  $('#f-no').value = cur.no;
  $('#f-date').value = cur.date;
  $('#f-currency').value = cur.currency;
  $('#f-showcs').value = cur.showCS ? '1' : '0';
  $('#f-incoterm').value = cur.incoterm;
  syncLeadInputs();
  $('#f-taxon').value = cur.taxOn ? '1' : '0';
  $('#wrap-taxpoint').style.display = cur.taxOn ? '' : 'none';
  $('#f-taxpoint').value = cur.taxPoint;
  $('#f-remark-on').checked = cur.remarkOn;
  $('#f-remark').value = cur.remark;
  $('#f-say').value = cur.sayTotal ? '1' : '0';
  $('#f-doctype').value = cur.docType || 'PROFORMA';
  $('#f-showmv').value = cur.showMC ? '1' : '0';
  if ($('#f-showpl')) $('#f-showpl').checked = !!cur.showPL;
  if ($('#pl-batch')) $('#pl-batch').style.display = cur.showPL ? '' : 'none';
  if ($('#f-done')) $('#f-done').checked = !!cur.done;
  if ($('#f-plhs')) $('#f-plhs').value = cur.plHsCode || '';
  if ($('#f-plorigin')) $('#f-plorigin').value = cur.plOrigin || 'China';
  if ($('#f-pldest')) $('#f-pldest').value = cur.plDestination || '';
  if ($('#f-plcno')) $('#f-plcno').value = cur.plCno || '';
  if ($('#f-plshipto')) $('#f-plshipto').value = cur.plShipTo || '';
  renderCompanySelect(); $('#f-company').value = cur.companyId || state.companyId;
  renderBankSelect(); $('#f-bank').value = cur.bankKey;
  renderBankPreview();
  renderItemsHead(); renderItemsBody(); renderTerms();
  renderPreview();
}

/* ---------- 明细表 ---------- */
const PL_COLS = [
  { key: 'ctns', title: 'CTNS' },
  { key: 'nw', title: 'N.W' },
  { key: 'gw', title: 'G.W' },
  { key: 'meas', title: 'Meas(CM)' },
];
function renderItemsHead() {
  const cols = piColumns(cur, getTexts()).filter(c => c.key !== 'no');
  let th = '';
  cols.forEach(c => {
    const t = (c.key === 'price' || c.key === 'amount') ? `${c.title} (${cur.currency})` : c.title.replace('\n', ' ');
    if (c.key === 'qty' && cur.showPL) {
      th += PL_COLS.map(p => `<th class="pl-col">${p.title}</th>`).join('');
    }
    th += `<th class="c-${c.key}">${esc(t)}</th>`;
  });
  $('#items-head').innerHTML = '<tr>' + th + '<th></th></tr>';
  /* 装箱列一开，列数翻倍，给表格一个最小宽度，让容器横向滚动而不是把输入框压扁 */
  const tbl = $('#items-table');
  if (tbl) tbl.style.minWidth = cur.showPL ? '850px' : '660px';
  const page = $('#page-invoice');
  if (page) page.classList.toggle('pl-mode', !!cur.showPL);
}
function renderItemsBody() {
  const body = $('#items-body');
  body.innerHTML = '';
  const cols = piColumns(cur, getTexts()).filter(c => c.key !== 'no');
  cur.items.forEach((it, i) => {
    const tr = document.createElement('tr');
    const amount = (Number(it.qty) || 0) * (Number(it.price) || 0);
    let tds = '';
    cols.forEach(c => {
      if (c.key === 'qty' && cur.showPL) {
        tds += PL_COLS.map(p =>
          `<td class="pl-col"><input data-i="${i}" data-k="${p.key}" value="${esc(it[p.key] || '')}" placeholder="${p.title}"></td>`).join('');
      }
      if (c.key === 'amount') tds += `<td class="c-amount row-amount" id="amt-${i}">${fmtMoney(amount)}</td>`;
      else if (c.key === 'qty') tds += `<td class="c-qty"><input data-i="${i}" data-k="qty" type="number" min="0" value="${esc(it.qty)}"></td>`;
      else if (c.key === 'price') tds += `<td class="c-price"><input data-i="${i}" data-k="price" type="number" min="0" step="0.01" value="${esc(it.price)}"></td>`;
      else tds += `<td class="c-${c.key}"><input data-i="${i}" data-k="${c.key}" value="${esc(it[c.key] || '')}" placeholder="${esc(c.title)}"></td>`;
    });
    tds += `<td class="row-ops">${(i > 0 && cur.showPL) ? `<button class="fill-btn" data-fill="${i}" title="沿用上一行的箱规/净重/毛重/箱数">↓</button>` : ''}<button class="del-btn" data-del="${i}" title="删除行">×</button></td>`;
    tr.innerHTML = tds;
    body.appendChild(tr);
  });
  body.querySelectorAll('input').forEach(inp => {
    inp.addEventListener('input', e => {
      const i = +e.target.dataset.i, k = e.target.dataset.k;
      cur.items[i][k] = (k === 'qty' || k === 'price') ? e.target.value : e.target.value;
      const it = cur.items[i];
      const amtEl = document.getElementById('amt-' + i);
      if (amtEl) amtEl.textContent = fmtMoney((Number(it.qty) || 0) * (Number(it.price) || 0));
      syncSum(); renderPreview();
    });
  });
  body.querySelectorAll('[data-fill]').forEach(btn => btn.addEventListener('click', e => {
    const i = +e.currentTarget.dataset.fill;
    const prev = cur.items[i - 1], it = cur.items[i];
    if (!prev || !it) return;
    ['ctns', 'nw', 'gw', 'meas'].forEach(k => { if (prev[k]) it[k] = prev[k]; });
    renderItemsBody(); renderPreview();
    toast('已沿用上一行的装箱数据');
  }));
  body.querySelectorAll('.del-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      cur.items.splice(+e.target.dataset.del, 1);
      if (!cur.items.length) cur.items.push({ po: '', model: '', color: '', size: '', qty: 1, price: '', ctns: '', nw: '', gw: '', meas: '' });
      renderItemsBody(); renderPreview();
    });
  });
  syncSum();
}
function syncSum() {
  const t = piTotals(cur);
  $('#sum-qty').textContent = fmtQty(t.qty);
  $('#sum-amount').textContent = fmtMoney(t.amount);
  $('#sum-cur').textContent = cur.currency;
  $('#sum-tax-wrap').style.display = cur.taxOn ? '' : 'none';
  $('#sum-tax').textContent = fmtMoney(t.tax);
  $('#sum-total').textContent = fmtMoney(t.total);
}

/* ---------- 条款编辑 ---------- */
function renderTerms() {
  const box = $('#terms-list');
  box.innerHTML = '';
  cur.terms.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'term-row';
    row.innerHTML = `<span class="idx">${i + 1}.</span><textarea rows="1" data-t="${i}">${esc(t)}</textarea><button class="del-btn" data-delt="${i}">×</button>`;
    box.appendChild(row);
  });
  box.querySelectorAll('textarea').forEach(ta => {
    ta.addEventListener('input', e => { cur.terms[+e.target.dataset.t] = e.target.value; renderPreview(); });
  });
  box.querySelectorAll('.del-btn').forEach(btn => {
    btn.addEventListener('click', e => { cur.terms.splice(+e.target.dataset.delt, 1); renderTerms(); renderPreview(); });
  });
}

/* ---------- 银行 ---------- */
function renderBankSelect() {
  const sel = $('#f-bank');
  sel.innerHTML = Object.entries(state.banks).map(([k, b]) => `<option value="${k}">${esc(b.label)}</option>`).join('');
}
function renderBankPreview() {
  const b = state.banks[cur.bankKey];
  $('#bank-preview').textContent = b ? b.rows.filter(r => r[0] || r[1]).map(r => `${r[0]}: ${r[1]}`).join('\n') : '（未配置）';
}

/* ---------- A4 预览 ---------- */
function renderPreview() {
  const c = getPiCompany(cur), cur2 = cur.currency;
  const font = (state.settings && state.settings.font) || 'Arial';
  $('#sheet').style.fontFamily = `${font}, "Microsoft YaHei", SimSun, sans-serif`;
  const cols = piColumns(cur, getTexts());
  const all = cols.length;
  const iQ = colIdxOf(cols, 'qty'), iA = colIdxOf(cols, 'amount');
  const sumW = cols.reduce((a, b) => a + b.width, 0);
  const pct = cols.map(x => (x.width / sumW * 100).toFixed(2) + '%');
  let colgroup = '<colgroup>' + pct.map(p => `<col style="width:${p}">`).join('') + '</colgroup>';

  const t = piTotals(cur);
  const T = getTexts();
  const docTitle = cur.docType === 'COMMERCIAL' ? T.docCommercial : T.docProforma;

  const A = getAlign();
  const SZ = getSizes();
  const ta = k => `text-align:${A[k] || 'left'}`;
  const fs = k => `font-size:${SZ[k] || 11}pt`;
  // 注意：属性值内只能用单引号，双引号会截断 HTML 属性
  const ff = k => `font-family:'${fontOf(k)}','Microsoft YaHei',SimSun,sans-serif`;

  let h = `<table class="pi">${colgroup}`;
  h += `<tr class="noborder"><td colspan="${all}" class="pi-title" style="${ta('company')};${fs('title')};${ff('title')}">${esc(c.name)}</td></tr>`;
  h += `<tr class="noborder"><td colspan="${all}" class="pi-url" style="${ta('website')};${fs('website')};${ff('website')}">${esc(c.website)}</td></tr>`;
  h += `<tr class="noborder"><td colspan="${all}" class="pi-addr" style="${ta('address')};${fs('address')};${ff('address')}">${esc(c.address)}</td></tr>`;
  h += `<tr class="noborder"><td colspan="${all}" class="pi-doc" style="${ta('doc')};${fs('title')};${ff('title')}">${docTitle}</td></tr>`;
  h += `<tr class="noborder"><td colspan="${all}" class="pi-to" style="${ta('to')};${fs('to')};${ff('to')}">${esc(T.to)} ${esc(cur.customer)}</td></tr>`;
  const noSpan = Math.max(all - 4, 1);
  h += `<tr class="noborder"><td colspan="${noSpan}" class="pi-no" style="${ta('no')};${fs('no')};${ff('no')}">${esc(T.no)} ${esc(cur.no)}</td><td colspan="${all - noSpan}" class="pi-date" style="${ta('date')};${fs('no')};${ff('no')}">${esc(T.date)} ${esc(cur.date)}</td></tr>`;

  // 表头
  h += '<tr class="pi-head">' + cols.map(c => {
    const t = (c.key === 'price' || c.key === 'amount') ? `${c.title}<br>(${cur2})` : c.title.replace('\n', '<br>');
    return `<th style="${ta('head')};${fs('head')};${ff('head')}">${t}</th>`;
  }).join('') + '</tr>';

  // 明细
  const isNum = k => (k === 'no' || k === 'qty' || k === 'price' || k === 'amount');
  cur.items.forEach((it, i) => {
    const amt = (Number(it.qty) || 0) * (Number(it.price) || 0);
    h += '<tr class="pi-item">' + cols.map(c => {
      const st = `style="${ta(isNum(c.key) ? 'itemNum' : 'itemText')};${fs('item')};${ff('item')}"`;
      if (c.key === 'no') return `<td ${st}>${i + 1}</td>`;
      if (c.key === 'qty') return `<td ${st}>${esc(it.qty)}</td>`;
      if (c.key === 'price') return `<td ${st}>${it.price === '' ? '' : fmtMoney(it.price)}</td>`;
      if (c.key === 'amount') return `<td ${st}>${fmtMoney(amt)}</td>`;
      return `<td ${st}>${esc(it[c.key] || '')}</td>`;
    }).join('') + '</tr>';
  });

  // Remark + total
  const remarkSpan = Math.max(iQ - 2, 1);
  h += '<tr class="pi-remark">';
  h += `<td colspan="${remarkSpan}" style="${fs('remark')};${ta('remark')};${ff('remark')}">${cur.remarkOn && cur.remark ? esc(T.remark) + ' ' + esc(cur.remark) : ''}</td>`;
  h += `<td></td><td style="white-space:nowrap;${ta('totalLabel')};${fs('total')};${ff('total')}">${esc(T.subtotal)}</td><td style="${ta('totalValue')};${fs('total')};${ff('total')}">${fmtQty(t.qty)}</td><td></td><td style="white-space:nowrap;${ta('totalValue')};${fs('total')};${ff('total')}">${fmtMoney(t.amount)}</td>`;
  h += '</tr>';

  // Tax point / Tax amount / Total / SAY
  if (cur.taxOn) {
    h += `<tr class="pi-total"><td colspan="${all - 1}" style="${ta('totalLabel')};${fs('total')};${ff('total')}">${esc(T.taxPoint)}</td><td style="${ta('totalValue')};${fs('total')};${ff('total')}">${Number(cur.taxPoint) || 0}%</td></tr>`;
    h += `<tr class="pi-total"><td colspan="${all - 1}" style="${ta('totalLabel')};${fs('total')};${ff('total')}">${esc(T.taxAmount)}</td><td style="${ta('totalValue')};${fs('total')};${ff('total')}">${fmtMoney(t.tax)}</td></tr>`;
  }
  h += '<tr class="pi-total">';
  h += `<td colspan="${all - 1}" style="${ta('totalLabel')};${fs('total')};${ff('total')}">${esc(T.grandTotal)}</td><td style="${ta('totalValue')};${fs('total')};${ff('total')}">${cur2} ${fmtMoney(t.total)}</td>`;
  h += '</tr>';
  if (cur.sayTotal) {
    h += `<tr class="pi-total"><td colspan="${all}" style="${fs('say')};${ta('say')};${ff('say')}">${esc(amountToWords(t.total, cur2, T.say))}</td></tr>`;
  }

  // 条款
  cur.terms.forEach((tm, i) => {
    h += `<tr class="pi-terms"><td colspan="${all}" style="${ta('terms')};${fs('terms')};${ff('terms')}">${i + 1}. ${esc(tm)}</td></tr>`;
  });

  // 银行
  const b = state.banks[cur.bankKey];
  h += `<tr class="noborder"><td colspan="${all}" class="pi-bank-title" style="padding-top:8px;${ta('bankTitle')};${fs('bankTitle')};${ff('bankTitle')}"><b>${esc(T.bankTitle)}</b>${c.logo ? `<img class="stamp-inline" src="${esc(c.logo)}" style="float:right;max-height:70px;margin-top:-85px;margin-right:6px">` : ''}</td></tr>`;
  if (b) b.rows.filter(r => r[0] || r[1]).forEach(r => {
    h += `<tr class="pi-bank"><td colspan="2" class="lbl" style="${ta('bankLabel')};${fs('bank')};${ff('bank')}">${esc(r[0])}:</td><td colspan="${all - 2}" style="${ta('bankValue')};${fs('bank')};${ff('bank')}">${esc(r[1])}</td></tr>`;
  });
  h += '</table>';
  $('#sheet').innerHTML = h;
}

/* ---------- 历史存档 ---------- */
function saveCurrent() {
  if (!cur.customer.trim()) { toast('请先填写客户名称'); return; }
  const t = piTotals(cur);
  const snap = JSON.parse(JSON.stringify(cur));
  snap.totalQty = t.qty; snap.totalAmount = t.total;
  snap.savedAt = new Date().toLocaleString('zh-CN', { hour12: false });
  const idx = state.pis.findIndex(p => p.id === snap.id);
  if (idx >= 0) {
    /* 覆盖前把旧版本存入撤回栈（最多 20 次） */
    state.saveLog = state.saveLog || [];
    state.saveLog.unshift({
      time: snap.savedAt, id: snap.id,
      customer: state.pis[idx].customer, no: state.pis[idx].no,
      pi: JSON.parse(JSON.stringify(state.pis[idx])),
    });
    state.saveLog = state.saveLog.slice(0, 20);
    state.pis[idx] = snap;
    toast('已覆盖旧存档；改错了？点「撤回保存」可还原');
  } else {
    state.pis.unshift(snap);
    toast('已保存到历史存档');
  }
  save();
  syncUndoBtn();
  if ($('#wp-auto') && $('#wp-auto').checked) buildWallpaper(true, true).catch(() => {});
}
/* 撤回最近一次覆盖保存：把单据恢复到保存前的版本 */
function undoSave() {
  if (!state.saveLog || !state.saveLog.length) { toast('没有可撤回的保存记录'); return; }
  const it = state.saveLog.shift();
  const idx = state.pis.findIndex(p => p.id === it.pi.id);
  if (idx < 0) state.pis.unshift(it.pi); else state.pis[idx] = it.pi;
  save(); renderHistory();
  cur = JSON.parse(JSON.stringify(it.pi));
  lastIncoterm = cur.incoterm;
  fillEditor();
  syncUndoBtn();
  toast(`已撤回：「${it.customer || '未命名'}」恢复到 ${it.time} 保存前的版本`);
}
function syncUndoBtn() {
  const n = (state.saveLog || []).length;
  [['#btn-undo'], ['#btn-undo-h']].forEach(([sel]) => {
    const b = $(sel);
    if (!b) return;
    b.disabled = !n;
    b.title = n
      ? `撤回最近一次覆盖保存（还剩 ${n} 次）：${state.saveLog[0].customer || '未命名'} · ${state.saveLog[0].time}`
      : '覆盖保存前会自动备份旧版本，误覆盖时点这里还原';
  });
}
/* 历史表格里的 PO 单元格：遇到「∙」分隔折两行，PO 号加粗，便于扫读 */
function poCellHtml(po) {
  if (!po) return '<span style="color:#bbb">—</span>';
  const seg = po.split(/\s*[∙·]\s*/).filter(Boolean);
  if (seg.length >= 2) {
    return `<span class="po-txt"><b>${esc(seg[0])}</b><br><span class="po-sub">${esc(seg.slice(1).join(' · '))}</span></span>`;
  }
  return `<span class="po-txt">${esc(po)}</span>`;
}
function renderHistory() {
  const body = $('#history-body');
  const showSup = $('#hist-show-superseded') ? $('#hist-show-superseded').checked : false;
  const rows = (state.pis || []).filter(p => showSup || !p.supersededBy);
  $('#history-empty').style.display = rows.length ? 'none' : 'block';
  body.innerHTML = '';
  rows.forEach(p => {
    const tr = document.createElement('tr');
    const isCI = p.docType === 'COMMERCIAL';
    const rel = p.fromNo ? `← 源自 ${p.fromNo}` : (p.supersededNo ? `→ 已转 ${p.supersededNo}` : '');
    if (p.supersededBy) tr.className = 'row-muted';
    const po = poOf(p);
    tr.innerHTML = `<td>${esc(p.no)}</td>
      <td class="doc-type"><span class="tag ${isCI ? 'ci' : 'pi'}">${isCI ? 'CI' : 'PI'}</span>${rel ? `<span class="rel">${esc(rel)}</span>` : ''}</td>
      <td>${esc(p.date)}</td><td>${esc(p.customer)}</td>
      <td class="td-po" title="${esc(po)}">${poCellHtml(po)}</td>
      <td>${fmtQty(p.totalQty)}</td><td>${fmtMoney(p.totalAmount)}</td><td>${esc(p.currency)}</td>
      <td>${p.done ? '<b style="color:#1e8e3e">已完单</b>' : '<span style="color:#999">未完单</span>'}</td>
      <td>${esc(p.savedAt || '')}</td>
      <td>
        <button class="link-btn" data-open="${p.id}">打开</button>
        <button class="link-btn" data-dup="${p.id}">复制</button>
        <button class="link-btn" data-xlsx="${p.id}">Excel</button>
        <button class="link-btn" data-plbtn="${p.id}">PL</button>
        <button class="link-btn" data-donebtn="${p.id}">${p.done ? '撤销完单' : '完单'}</button>
        ${p.supersededBy ? '' : `<button class="link-btn danger" data-delh="${p.id}">删除</button>`}
      </td>`;
    body.appendChild(tr);
  });
  body.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', e => {
    const p = state.pis.find(x => x.id === e.target.dataset.open);
    if (!p) return;
    cur = JSON.parse(JSON.stringify(p));
    lastIncoterm = cur.incoterm;
    fillEditor();
    $('[data-page="invoice"]').click();
    toast(p.supersededBy ? `已载入 PI（此单已转为 CI ${p.supersededNo || ''}）` : '已载入单据');
  }));
  body.querySelectorAll('[data-dup]').forEach(b => b.addEventListener('click', e => {
    const p = state.pis.find(x => x.id === e.target.dataset.dup);
    if (!p) return;
    const copy = JSON.parse(JSON.stringify(p));
    copy.id = 'pi_' + Date.now();
    const t = nowParts(); copy.no = uniquePiNo(t.no); copy.date = t.date;
    copy.done = false;
    delete copy.fromPiId; delete copy.fromNo; delete copy.supersededBy; delete copy.supersededNo;
    state.pis.unshift(copy); save(); renderHistory(); toast('已复制为新单号');
  }));
  body.querySelectorAll('[data-xlsx]').forEach(b => b.addEventListener('click', e => {
    const p = state.pis.find(x => x.id === e.target.dataset.xlsx);
    if (p) exportXlsx(p);
  }));
  body.querySelectorAll('[data-plbtn]').forEach(b => b.addEventListener('click', e => {
    const p = state.pis.find(x => x.id === e.target.dataset.plbtn);
    if (p) exportPl(p);
  }));
  body.querySelectorAll('[data-donebtn]').forEach(b => b.addEventListener('click', e => {
    toggleDone(e.target.dataset.donebtn);
  }));
  body.querySelectorAll('[data-delh]').forEach(b => b.addEventListener('click', e => {
    if (!confirm('确认删除该存档？')) return;
    const id = e.target.dataset.delh;
    const p = state.pis.find(x => x.id === id);
    state.pis = state.pis.filter(x => x.id !== id);
    /* 解除 PI / CI 的双向关联，避免留下悬空标记 */
    if (p && p.fromPiId) {
      const src = state.pis.find(x => x.id === p.fromPiId);
      if (src) { delete src.supersededBy; delete src.supersededNo; }
    }
    if (p && p.supersededBy) {
      const ci = state.pis.find(x => x.id === p.supersededBy);
      if (ci) { delete ci.fromPiId; delete ci.fromNo; }
    }
    save(); renderHistory();
  }));
}

/* ---------- 客户库 ---------- */
function renderCustomerDatalist() {
  $('#customer-list').innerHTML = state.customers.map(c => `<option value="${esc(c.name)}">`).join('');
}
function templateBrief(c) {
  const t = c.template;
  if (!t) return '—';
  return [t.incoterm, t.currency, t.taxOn ? `含税${t.taxPoint}%` : '不含税',
    (state.banks[t.bankKey] || {}).label, t.showCS ? '' : '无Color/Size'].filter(Boolean).join(' / ');
}
let curCustId = null;

function custOf(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  return (state.customers || []).find(c => (c.name || '').trim() === n) || null;
}

const CUST_FIELDS = [
  { k: 'name', label: '客户名称', ph: '如 HYPEHN Dubai' },
  { k: 'contact', label: '联系人', ph: '如 Mr. Ahmed' },
  { k: 'email', label: '邮箱', ph: 'sales@example.com' },
  { k: 'phone', label: '电话', ph: '+971 50 000 0000' },
];
const CUST_PL_FIELDS = [
  { k: 'country', label: 'Country of Destination', ph: '如 Dubai / United Kingdom' },
  { k: 'hsCode', label: 'HS CODE', ph: '如 4202129000' },
  { k: 'shipTo', label: 'SHIP TO（收货地址）', ph: '留空则用上面的地址' },
  { k: 'plMeas', label: '常用箱规 (CM)', ph: '如 52*41*61.5' },
  { k: 'plNw', label: '常用 N.W / 箱', ph: '如 9.6' },
  { k: 'plGw', label: '常用 G.W / 箱', ph: '如 12.36' },
];

function renderCustomers() {
  const list = $('#cust-list');
  const detail = $('#cust-detail');
  if (!list || !detail) return;
  if (!state.customers.length) {
    list.innerHTML = '';
    detail.innerHTML = '<p class="hint">左侧还没有客户，点「+ 新增客户」开始。</p>';
    return;
  }
  if (!state.customers.some(c => c.id === curCustId)) curCustId = state.customers[0].id;
  list.innerHTML = state.customers.map(c => {
    const sub = [c.country, c.contact].filter(Boolean).join(' · ');
    return `<button class="cust-item${c.id === curCustId ? ' on' : ''}" data-pick="${c.id}">
      <b>${esc(c.name || '（未命名）')}</b><span>${esc(sub || '—')}</span></button>`;
  }).join('');
  list.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', e => {
    curCustId = e.currentTarget.dataset.pick;
    renderCustomers();
  }));
  renderCustDetail();
}

function renderCustDetail() {
  const c = state.customers.find(x => x.id === curCustId);
  const detail = $('#cust-detail');
  if (!c) { detail.innerHTML = ''; return; }
  const f = (x, type) => `<label class="field">${x.label}
    <input data-ck="${x.k}"${type ? ` type="${type}"` : ''} value="${esc(c[x.k] || '')}" placeholder="${esc(x.ph || '')}"></label>`;
  detail.innerHTML = `
    <div class="cust-head"><b>${esc(c.name || '（未命名客户）')}</b></div>
    <h3>基本信息</h3>
    <div class="cust-grid">${CUST_FIELDS.map(x => f(x)).join('')}</div>
    <label class="field">地址 Address<textarea data-ck="address" rows="2" placeholder="街道 / 城市 / 国家">${esc(c.address || '')}</textarea></label>
    <h3>出货习惯 <span class="hint">做 PI 和 Packing List 时自动带出</span></h3>
    <div class="cust-grid">${CUST_PL_FIELDS.map(x => f(x)).join('')}</div>
    <label class="field">包装备注<textarea data-ck="plNote" rows="2" placeholder="如：每箱 20pcs，外箱打托盘，唛头按客户模板">${esc(c.plNote || '')}</textarea></label>
    <h3>制单模板</h3>
    <p class="hint">${esc(templateBrief(c))}</p>
    <div class="row-inline">
      <button class="btn ghost" data-savetpl="${c.id}">把当前单据配置存为模板</button>
      <button class="btn ghost" data-usetpl="${c.id}"${c.template ? '' : ' disabled'}>套用到当前单据</button>
      <button class="btn ghost" data-delc="${c.id}">删除客户</button>
    </div>`;

  detail.querySelectorAll('[data-ck]').forEach(el => el.addEventListener('input', e => {
    c[e.target.dataset.ck] = e.target.value;
    save(); renderCustomerDatalist();
    if (e.target.dataset.ck === 'name') {
      const h = detail.querySelector('.cust-head b');
      if (h) h.textContent = c.name || '（未命名客户）';
      const item = document.querySelector(`#cust-list [data-pick="${c.id}"] b`);
      if (item) item.textContent = c.name || '（未命名）';
    }
  }));
  detail.querySelector('[data-savetpl]').addEventListener('click', () => {
    if (!(c.name || '').trim()) { toast('请先填写客户名称'); return; }
    c.template = {
      currency: cur.currency, showCS: cur.showCS, taxOn: cur.taxOn, taxPoint: cur.taxPoint,
      incoterm: cur.incoterm, leadtime: cur.leadtime, leadMode: cur.leadMode, leadDate: cur.leadDate,
      terms: cur.terms.slice(), bankKey: cur.bankKey,
    };
    save(); renderCustDetail(); toast(`已把当前制单配置存为「${c.name}」的模板`);
  });
  detail.querySelector('[data-usetpl]').addEventListener('click', () => {
    if (!c.template) return;
    cur.customer = c.name;
    applyTemplate(c);
    $('[data-page="invoice"]').click();
  });
  detail.querySelector('[data-delc]').addEventListener('click', () => {
    if (!confirm(`确认删除客户「${c.name || '未命名'}」？`)) return;
    state.customers = state.customers.filter(x => x.id !== c.id);
    if (curCustId === c.id) curCustId = null;
    save(); renderCustomers(); renderCustomerDatalist();
  });
}

$('#btn-add-customer').addEventListener('click', () => {
  const c = {
    id: 'c_' + Date.now(), name: '', contact: '', email: '', phone: '', address: '',
    country: '', hsCode: '', shipTo: '', plMeas: '', plNw: '', plGw: '', plNote: '',
  };
  state.customers.push(c);
  curCustId = c.id;
  save(); renderCustomers(); renderCustomerDatalist();
  const inp = document.querySelector('#cust-detail [data-ck="name"]');
  if (inp) inp.focus();
});

/* ---------- 版式对齐微调 ---------- */
const ALIGN_ROWS = [
  ['company', '公司名称'],
  ['website', '网址'],
  ['address', '地址'],
  ['doc', '单据标题（PROFORMA INVOICE）'],
  ['to', '客户行 To:'],
  ['no', '单号 NO.'],
  ['date', '日期 DATE'],
  ['head', '表头（PO / Model / QTY…）'],
  ['itemText', '明细文本列（PO / 型号 / 颜色…）'],
  ['itemNum', '明细数字列（No. / QTY / 单价 / 金额）'],
  ['remark', 'Remark 备注'],
  ['totalLabel', '合计标签（total: / Total:）'],
  ['totalValue', '合计数值'],
  ['say', '大写金额 SAY TOTAL'],
  ['terms', '条款文本'],
  ['bankTitle', 'Bank Information 标题'],
  ['bankLabel', '银行字段标签（Beneficiary:）'],
  ['bankValue', '银行字段内容'],
];
function renderAlignEditor() {
  const A = getAlign();
  const box = $('#align-editor');
  box.innerHTML = ALIGN_ROWS.map(([k, label]) => {
    const btns = [['left', '左'], ['center', '中'], ['right', '右']].map(([v, t]) =>
      `<button class="mini align-btn${A[k] === v ? ' active' : ''}" data-al="${k}" data-av="${v}">${t}</button>`
    ).join('');
    return `<div class="align-row"><span class="align-label">${label}</span><span class="align-btns">${btns}</span></div>`;
  }).join('');
  box.querySelectorAll('[data-al]').forEach(b => b.addEventListener('click', () => {
    getAlign()[b.dataset.al] = b.dataset.av;
    save(); renderAlignEditor(); renderPreview();
  }));
}
$('#btn-align-reset').addEventListener('click', () => {
  state.settings.align = Object.assign({}, window.PI_DEFAULT_ALIGN || {});
  save(); renderAlignEditor(); renderPreview(); toast('已恢复默认对齐');
});

/* ---------- 文案替换 ---------- */
const TEXT_GROUPS = [
  ['单据抬头', [
    ['docProforma', '形式发票标题'],
    ['docCommercial', '商业发票标题'],
    ['to', '客户行前缀'],
    ['no', '单号前缀'],
    ['date', '日期前缀'],
  ]],
  ['表头列名', [
    ['colNo', '序号列'],
    ['colPo', 'PO 列'],
    ['colModelcode', 'Modelcode 列'],
    ['colModel', '型号列'],
    ['colColor', '颜色列'],
    ['colSize', '尺寸列'],
    ['colQty', '数量列'],
    ['colQtySub', '数量列第二行'],
    ['colPrice', '单价列'],
    ['colAmount', '金额列'],
  ]],
  ['合计与税', [
    ['remark', 'Remark 前缀'],
    ['subtotal', '小计标签'],
    ['taxPoint', '税点标签'],
    ['taxAmount', '税额标签'],
    ['grandTotal', '总计标签'],
    ['say', '大写金额前缀'],
  ]],
  ['其他', [
    ['bankTitle', '银行信息标题'],
  ]],
];
function renderTextEditor() {
  const D = (typeof window.PI_DEFAULT_TEXTS === 'object' ? window.PI_DEFAULT_TEXTS : {});
  const TX = (state.settings && state.settings.texts) || {};
  const box = $('#text-editor');
  box.innerHTML = TEXT_GROUPS.map(([g, rows]) => `
    <div class="text-group">
      <div class="text-group-title">${g}</div>
      ${rows.map(([k, label]) => `
        <div class="align-row">
          <span class="align-label">${label}</span>
          <input class="text-input" data-tk="${k}" value="${esc(TX[k] || '')}" placeholder="${esc(D[k] || '')}">
        </div>`).join('')}
    </div>`).join('');
  box.querySelectorAll('[data-tk]').forEach(inp => inp.addEventListener('input', () => {
    const v = inp.value.trim();
    if (v) state.settings.texts[inp.dataset.tk] = v;
    else delete state.settings.texts[inp.dataset.tk];
    save(); renderItemsHead(); renderPreview();
  }));
}
$('#btn-text-reset').addEventListener('click', () => {
  state.settings.texts = {};
  save(); renderTextEditor(); renderItemsHead(); renderPreview();
  toast('已恢复默认文案');
});

/* ---------- 分块字体 ---------- */
const FONT_ROWS = [
  ['title', '公司名 / 单据标题'],
  ['website', '网址'],
  ['address', '地址'],
  ['to', '客户行 To:'],
  ['no', '单号 NO. / DATE'],
  ['head', '表头'],
  ['item', '明细内容'],
  ['remark', 'Remark 备注'],
  ['total', '合计区'],
  ['say', '大写金额 SAY TOTAL'],
  ['terms', '条款文本'],
  ['bankTitle', 'Bank Information 标题'],
  ['bank', '银行字段'],
];
function fontOptions(sel) {
  const base = baseFont();
  return `<option value="">跟随全局（${esc(base)}）</option>` +
    FONT_LIST.map(f => `<option value="${esc(f)}"${f === sel ? ' selected' : ''}>${esc(f)}</option>`).join('');
}
function renderFontEditor() {
  const FO = getFonts();
  $('#font-editor').innerHTML = FONT_ROWS.map(([k, label]) => `
    <div class="align-row">
      <span class="align-label">${label}</span>
      <select class="font-select" data-fk="${k}">${fontOptions(FO[k] || '')}</select>
    </div>`).join('');
  $('#font-editor').querySelectorAll('[data-fk]').forEach(s => s.addEventListener('change', () => {
    if (s.value) getFonts()[s.dataset.fk] = s.value; else delete getFonts()[s.dataset.fk];
    save(); renderPreview();
  }));
}
$('#btn-font-reset').addEventListener('click', () => {
  state.settings.fonts = {};
  save(); renderFontEditor(); renderPreview(); toast('已全部跟随全局字体');
});

/* ---------- 字号微调 ---------- */
const SIZE_ROWS = [
  ['title', '公司名 / 单据标题', 8, 28],
  ['website', '网址', 7, 20],
  ['address', '地址', 6, 16],
  ['to', '客户行 To:', 8, 20],
  ['no', '单号 NO. / DATE', 8, 20],
  ['head', '表头（PO / Model / QTY…）', 7, 20],
  ['item', '明细内容（整行文字）', 7, 18],
  ['remark', 'Remark 备注', 7, 18],
  ['total', '合计区（total / Total / 税额）', 7, 20],
  ['say', '大写金额 SAY TOTAL', 7, 16],
  ['terms', '条款文本', 6, 16],
  ['bankTitle', 'Bank Information 标题', 7, 18],
  ['bank', '银行字段（标签 + 内容）', 6, 16],
];
function setSize(k, v) {
  const row = SIZE_ROWS.find(r => r[0] === k);
  let n = Math.round(Number(v) || 0);
  if (row) n = Math.min(Math.max(n, row[2]), row[3]);
  getSizes()[k] = n;
}
function renderSizeEditor() {
  const SZ = getSizes();
  const box = $('#size-editor');
  box.innerHTML = SIZE_ROWS.map(([k, label, min, max]) => `
    <div class="align-row">
      <span class="align-label">${label}</span>
      <span class="align-btns size-btns">
        <button class="mini size-btn" data-sz="${k}" data-d="-1">−</button>
        <input class="size-input" type="number" min="${min}" max="${max}" step="1" value="${SZ[k]}" data-szi="${k}">
        <span class="size-unit">pt</span>
        <button class="mini size-btn" data-sz="${k}" data-d="1">+</button>
      </span>
    </div>`).join('');
  box.querySelectorAll('[data-sz]').forEach(b => b.addEventListener('click', () => {
    setSize(b.dataset.sz, (Number(getSizes()[b.dataset.sz]) || 0) + Number(b.dataset.d));
    save(); renderSizeEditor(); renderPreview();
  }));
  box.querySelectorAll('[data-szi]').forEach(inp => inp.addEventListener('input', () => {
    setSize(inp.dataset.szi, inp.value); renderPreview();
  }));
  box.querySelectorAll('[data-szi]').forEach(inp => inp.addEventListener('change', () => {
    setSize(inp.dataset.szi, inp.value); save(); renderSizeEditor(); renderPreview();
  }));
}
$('#btn-size-reset').addEventListener('click', () => {
  state.settings.sizes = Object.assign({}, window.PI_DEFAULT_SIZES || {});
  save(); renderSizeEditor(); renderPreview(); toast('已恢复默认字号');
});
$('#btn-size-bulk-down').addEventListener('click', () => {
  SIZE_ROWS.forEach(r => setSize(r[0], (Number(getSizes()[r[0]]) || 0) - 1));
  save(); renderSizeEditor(); renderPreview(); toast('整体缩小 1pt');
});
$('#btn-size-bulk-up').addEventListener('click', () => {
  SIZE_ROWS.forEach(r => setSize(r[0], (Number(getSizes()[r[0]]) || 0) + 1));
  save(); renderSizeEditor(); renderPreview(); toast('整体放大 1pt');
});
/* 一键防换行：按「最挤的那一列」反推能放下的最大字号
   经验公式：Arial 平均字宽 ≈ 字号 × 0.194 mm，每列再扣 1.8mm 内边距 */
$('#btn-size-fit').addEventListener('click', () => {
  const cols = piColumns(cur, getTexts());
  const totalW = cols.reduce((a, b) => a + b.width, 0) || 1;
  const A4W = 205, PAD = 1.8, CHAR = 0.194;
  let worst = 99, worstKey = '';
  cols.forEach(c => {
    // 多词标题（Unit Price / Model name）本来就该折行，不参与压制
    if (/\s/.test(c.title)) return;
    const longest = c.title.split('\n').map(s => s.length).sort((a, b) => b - a)[0];
    if (longest <= 1) return;
    const cap = (c.width / totalW) * A4W - PAD;          // 该列实际可用 mm
    const pt = cap / (longest * CHAR);
    if (pt < worst) { worst = pt; worstKey = c.title.replace('\n', ' '); }
  });
  const head = Math.max(9, Math.min(getSizes().head || 12, Math.floor(worst)));
  const item = Math.max(7, Math.min(getSizes().item || 11, head));
  setSize('head', head); setSize('item', item);
  save(); renderSizeEditor(); renderPreview();
  $('#size-fit-hint').textContent = `最挤的列是「${worstKey}」，表头已压到 ${head}pt`;
  toast(`表头 ${head}pt / 明细 ${item}pt，若仍换行再点 −`);
});

/* ---------- 设置 ---------- */
let curBankTab = 'usd';
let curEditCompanyId = null;
function renderCompanySelect() {
  $('#f-company').innerHTML = state.companies.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#s-company').innerHTML = state.companies.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}
function renderSettings() {
  if (!curEditCompanyId) curEditCompanyId = state.companyId;
  $('#s-company').value = curEditCompanyId;
  const co = state.companies.find(c => c.id === curEditCompanyId) || getCompany();
  $('#s-name').value = co.name || '';
  $('#s-website').value = co.website || '';
  $('#s-address').value = co.address || '';
  $('#s-font').value = state.settings.font || 'Arial';
  $('#s-logo-preview').src = co.logo || '';
  $('#s-logo-preview').style.display = co.logo ? '' : 'none';
  renderBankEditor();
  renderDefaultTermsEditor();
  renderAlignEditor();
  renderSizeEditor();
  renderFontEditor();
  renderTextEditor();
  const fsaOK = !!window.showDirectoryPicker;
  $('#btn-pick-dir').disabled = !fsaOK;
  $('#dir-label').textContent = fsaOK
    ? (state.exportDirName || '未设置')
    : '当前是「双击 index.html」方式打开，不支持自动落盘；需用 start.bat 启动';
}
$('#s-company').addEventListener('change', e => { curEditCompanyId = e.target.value; renderSettings(); });
$('#btn-add-company').addEventListener('click', () => {
  const co = { id: 'co_' + Date.now(), name: '新公司抬头', website: '', address: '', logo: '' };
  state.companies.push(co); curEditCompanyId = co.id; save();
  renderCompanySelect(); renderSettings(); toast('已新增抬头，请填写资料');
});
$('#btn-del-company').addEventListener('click', () => {
  if (state.companies.length <= 1) { toast('至少保留一个抬头'); return; }
  if (!confirm('确认删除当前抬头？')) return;
  state.companies = state.companies.filter(c => c.id !== curEditCompanyId);
  if (state.companyId === curEditCompanyId) { state.companyId = state.companies[0].id; cur.companyId = state.companyId; }
  curEditCompanyId = state.companies[0].id; save();
  renderCompanySelect(); renderSettings(); renderPreview(); toast('已删除抬头');
});
function renderBankEditor() {
  const b = state.banks[curBankTab];
  $('#b-label').value = b.label;
  const box = $('#bank-rows');
  box.innerHTML = '';
  b.rows.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'bank-row';
    row.innerHTML = `<input class="lbl" data-br="${i}" data-bk="0" value="${esc(r[0])}" placeholder="字段名">
      <input data-br="${i}" data-bk="1" value="${esc(r[1])}" placeholder="内容">
      <button class="del-btn" data-delb="${i}">×</button>`;
    box.appendChild(row);
  });
  box.querySelectorAll('input').forEach(inp => inp.addEventListener('input', e => {
    const i = +e.target.dataset.br, k = +e.target.dataset.bk;
    state.banks[curBankTab].rows[i][k] = e.target.value;
    save(); renderBankSelect(); renderBankPreview(); renderPreview();
  }));
  box.querySelectorAll('[data-delb]').forEach(btn => btn.addEventListener('click', e => {
    state.banks[curBankTab].rows.splice(+e.target.dataset.delb, 1);
    save(); renderBankEditor(); renderBankPreview(); renderPreview();
  }));
}
$$('.tabs.small .tab').forEach(btn => btn.addEventListener('click', () => {
  $$('.tabs.small .tab').forEach(x => x.classList.toggle('active', x === btn));
  curBankTab = btn.dataset.bank; renderBankEditor();
}));
$('#b-label').addEventListener('input', e => {
  state.banks[curBankTab].label = e.target.value; save(); renderBankSelect();
});
$('#btn-add-bank-row').addEventListener('click', () => {
  state.banks[curBankTab].rows.push(['', '']); save(); renderBankEditor();
});
['s-name', 's-website', 's-address'].forEach(id => {
  $('#' + id).addEventListener('input', e => {
    const k = { 's-name': 'name', 's-website': 'website', 's-address': 'address' }[id];
    const co = state.companies.find(c => c.id === curEditCompanyId);
    if (!co) return;
    co[k] = e.target.value; save();
    renderCompanySelect(); renderPreview();
  });
});
$('#s-font').addEventListener('change', e => {
  state.settings.font = e.target.value; save(); renderPreview(); renderFontEditor();
  toast(`字体已统一为 ${e.target.value}`);
});
$('#s-logo').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const co = state.companies.find(c => c.id === curEditCompanyId);
    if (!co) return;
    co.logo = rd.result; save();
    $('#s-logo-preview').src = rd.result; $('#s-logo-preview').style.display = '';
    renderPreview(); toast('印章已更新');
  };
  rd.readAsDataURL(f);
});
$('#s-logo-clear').addEventListener('click', () => {
  const co = state.companies.find(c => c.id === curEditCompanyId);
  if (co) { co.logo = ''; save(); }
  $('#s-logo-preview').style.display = 'none'; renderPreview();
});
function renderDefaultTermsEditor() {
  const box = $('#default-terms'); box.innerHTML = '';
  state.defaultTerms.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'def-term-row';
    row.innerHTML = `<span class="idx">${i + 1}.</span><textarea rows="1" data-dt="${i}">${esc(t)}</textarea><button class="del-btn" data-deldt="${i}">×</button>`;
    box.appendChild(row);
  });
  box.querySelectorAll('textarea').forEach(ta => ta.addEventListener('input', e => {
    state.defaultTerms[+e.target.dataset.dt] = e.target.value; save();
  }));
  box.querySelectorAll('[data-deldt]').forEach(b => b.addEventListener('click', e => {
    state.defaultTerms.splice(+e.target.dataset.deldt, 1); save(); renderDefaultTermsEditor();
  }));
}
$('#btn-add-default-term').addEventListener('click', () => {
  state.defaultTerms.push(''); save(); renderDefaultTermsEditor();
});

/* ---------- 备份 ---------- */
$('#btn-export-json').addEventListener('click', () => {
  download(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
    `PI系统备份_${nowParts().no}.json`);
});
$('#btn-sync-folder').addEventListener('click', async () => {
  const payload = Object.assign({}, state, { __savedAt: Date.now() });
  const js = '/* 数据快照：换电脑时整个文件夹拷走即可自动载入 */\nwindow.PI_SEED_DATA = ' + JSON.stringify(payload) + ';\n';
  try {
    const r = await fetch(apiUrl('save-data'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (r.ok) {
      toast('已同步到 assets\\data.js，拷文件夹即可带走');
      return;
    }
    throw new Error('HTTP ' + r.status);
  } catch (e) {
    // 双击 index.html 打开或纯静态服务：退化为下载，手动放进 assets\
    download(new Blob([js], { type: 'application/javascript' }), 'data.js');
    toast('已下载 data.js，请把它放进 assets 文件夹覆盖同名文件');
  }
});
$('#btn-import-json').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const s = JSON.parse(rd.result);
      if (!s.company || !s.banks) throw new Error('bad file');
      localStorage.setItem(LS_KEY, JSON.stringify(s));
      state = load(); fillEditor(); renderSettings(); renderCustomerDatalist();
      toast('导入成功');
    } catch (err) { toast('导入失败：文件格式不正确'); }
  };
  rd.readAsText(f);
  e.target.value = '';
});
/* ---------- 自动备份到指定文件夹（由本地服务写盘） ---------- */
const BACKUP_DEFAULT_DIR = 'G:\\Jason\\data';
function backupCfg() {
  if (!state.settings) state.settings = {};
  if (!state.settings.backup) state.settings.backup = { dir: BACKUP_DEFAULT_DIR, auto: true, keep: 30 };
  const b = state.settings.backup;
  if (!b.dir) b.dir = BACKUP_DEFAULT_DIR;
  if (b.auto == null) b.auto = true;
  if (!b.keep) b.keep = 30;
  return b;
}
let backupTimer = null;
let lastBackupInfo = null;
async function backupNow(label) {
  const cfg = backupCfg();
  const payload = JSON.parse(JSON.stringify(state));
  const r = await fetch(apiUrl('backup'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: payload, dir: cfg.dir, keep: cfg.keep, label: label || '' }),
  }).then(x => x.json());
  if (!r || !r.ok) throw new Error((r && r.error) || '备份失败');
  lastBackupInfo = r;
  return r;
}
function autoBackup() {
  const cfg = backupCfg();
  if (!cfg.auto || !serverUp) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => { backupNow().catch(() => {}); }, 6000);
}
async function loadBackupList() {
  const cfg = backupCfg();
  const box = $('#backup-list');
  if (!box) return;
  box.innerHTML = '<p class="hint">读取中…</p>';
  try {
    const r = await fetch(`${apiUrl('backups')}?dir=${encodeURIComponent(cfg.dir)}`).then(x => x.json());
    if (!r.ok) throw new Error(r.error || '读取失败');
    if (!r.files.length) { box.innerHTML = '<p class="hint">该文件夹里还没有备份。</p>'; return; }
    box.innerHTML = `<div class="table-scroll"><table class="edit-table"><thead><tr>
      <th>备份时间</th><th>文件</th><th>大小</th><th>操作</th></tr></thead><tbody>${
      r.files.map(f => `<tr><td>${esc(f.time)}</td><td>${esc(f.name)}</td>
        <td>${Math.round(f.size / 1024)} KB</td>
        <td><button class="link-btn" data-restore="${esc(f.name)}">恢复</button></td></tr>`).join('')}</tbody></table></div>`;
    box.querySelectorAll('[data-restore]').forEach(b =>
      b.addEventListener('click', () => restoreBackup(b.dataset.restore)));
  } catch (e) {
    box.innerHTML = `<p class="hint">读取失败：${esc(e.message)}（自动备份需要本地服务，双击 start.bat 启动后再试）</p>`;
  }
}
async function restoreBackup(name) {
  if (!confirm(`用备份「${name}」覆盖当前数据？\n覆盖前会先给当前数据存一份备份，可再恢复回来。`)) return;
  try {
    await backupNow('before-restore').catch(() => {});
    const r = await fetch(apiUrl('restore'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, dir: backupCfg().dir }),
    }).then(x => x.json());
    if (!r.ok) throw new Error(r.error || '恢复失败');
    state = normalize(r.data);
    state.__savedAt = Date.now();
    localStorage.setItem(LS_KEY, JSON.stringify(state));
    cur = newPI(); lastIncoterm = cur.incoterm;
    fillEditor(); renderSettings(); renderCustomerDatalist(); renderHistory(); renderCalendar();
    toast('已从备份恢复：' + name);
  } catch (e) { toast('恢复失败：' + e.message); }
}
function bindBackupUI() {
  const cfg = backupCfg();
  if ($('#backup-dir')) $('#backup-dir').value = cfg.dir;
  if ($('#backup-auto')) $('#backup-auto').checked = cfg.auto !== false;
  const btnDir = $('#btn-backup-save-dir');
  if (btnDir) btnDir.addEventListener('click', () => {
    cfg.dir = ($('#backup-dir').value || '').trim() || BACKUP_DEFAULT_DIR;
    save(); toast('备份目录已设为：' + cfg.dir);
    loadBackupList();
  });
  if ($('#backup-auto')) $('#backup-auto').addEventListener('change', e => {
    cfg.auto = e.target.checked; save();
    toast(cfg.auto ? '已开启自动备份（每次保存后 6 秒写一份）' : '已关闭自动备份');
  });
  if ($('#btn-backup-now')) $('#btn-backup-now').addEventListener('click', async () => {
    try {
      const r = await backupNow('manual');
      toast(`已备份：${r.file}（保留最近 ${r.kept} 份）`);
      loadBackupList();
    } catch (e) { toast('备份失败：' + e.message + '（需通过 start.bat 启动）'); }
  });
  if ($('#btn-backup-refresh')) $('#btn-backup-refresh').addEventListener('click', loadBackupList);
  if ($('#btn-backup-open')) $('#btn-backup-open').addEventListener('click', async () => {
    try {
      await fetch(apiUrl('reveal'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dir: cfg.dir }),
      });
    } catch (e) { toast('打开文件夹失败：' + e.message); }
  });
  loadBackupList();
}

$('#btn-wipe').addEventListener('click', () => {
  if (!confirm('确认清空全部数据（客户、历史、设置）？此操作不可恢复！')) return;
  if (!confirm('再次确认：真的要清空吗？建议先导出 JSON 备份。')) return;
  localStorage.removeItem(LS_KEY); state = defaultState(); save();
  cur = newPI(); fillEditor(); renderSettings(); renderCustomerDatalist();
  toast('已清空并恢复默认');
});

/* ---------- 导出文件夹（File System Access + IndexedDB 存句柄） ---------- */
let dirHandle = null;
function idbOpen() {
  return new Promise((res, rej) => {
    const req = indexedDB.open('pi_system_fs', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function idbGet(key) {
  try {
    const db = await idbOpen();
    return await new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readonly').objectStore('kv').get(key);
      tx.onsuccess = () => res(tx.result); tx.onerror = () => rej(tx.error);
    });
  } catch (e) { return null; }
}
async function idbSet(key, val) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite').objectStore('kv').put(val, key);
      tx.onsuccess = () => res(); tx.onerror = () => rej(tx.error);
    });
  } catch (e) { console.warn(e); }
}
async function initDir() {
  dirHandle = await idbGet('exportDir');
  if (dirHandle) {
    try {
      const p = await dirHandle.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted') { if (await dirHandle.requestPermission({ mode: 'readwrite' }) !== 'granted') dirHandle = null; }
    } catch (e) { dirHandle = null; }
  }
}
$('#btn-pick-dir').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) { toast('当前环境不支持，请用 start.bat 启动后再试'); return; }
  try {
    const h = await window.showDirectoryPicker();
    await idbSet('exportDir', h);
    dirHandle = h; state.exportDirName = h.name; save();
    $('#dir-label').textContent = h.name;
    toast('已设置导出文件夹：' + h.name);
  } catch (e) { toast('已取消或不支持'); }
});
$('#btn-clear-dir').addEventListener('click', async () => {
  await idbSet('exportDir', null); dirHandle = null; state.exportDirName = ''; save();
  $('#dir-label').textContent = '未设置'; toast('已取消自动落盘');
});
async function saveToDir(blob, filename) {
  if (!dirHandle) return false;
  try {
    let p = await dirHandle.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted') p = await dirHandle.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') return false;
    const fh = await dirHandle.getFileHandle(filename, { create: true });
    const w = await fh.createWritable();
    await w.write(blob); await w.close();
    return true;
  } catch (e) { console.warn(e); return false; }
}

/* ---------- 统计看板 ---------- */
function renderStats() {
  /* 已转 CI 的 PI 不计入统计，避免一张订单算两次 */
  const pis = (state.pis || []).filter(p => !p.supersededBy);
  const byCur = {};
  const byCust = {};
  const byMonth = {};
  const now = new Date();
  const monthKey = `${now.getFullYear()}.${pad(now.getMonth() + 1)}`;
  let monthCount = 0;
  pis.forEach(p => {
    const cur = p.currency || 'USD';
    const amt = Number(p.totalAmount) || 0;
    byCur[cur] = (byCur[cur] || 0) + amt;
    const ck = cur + '|' + (p.customer || '未命名');
    byCust[ck] = (byCust[ck] || 0) + amt;
    const mk = cur + '|' + String(p.date || '').slice(0, 7);
    byMonth[mk] = (byMonth[mk] || 0) + amt;
    if (String(p.date || '').slice(0, 7) === monthKey) monthCount++;
  });
  const custNames = new Set(pis.map(p => p.customer).filter(Boolean));

  let cards = `<div class="stat-card"><span class="sc-label">累计单据</span><span class="sc-value">${pis.length}<em>单</em></span></div>
    <div class="stat-card"><span class="sc-label">本月单据</span><span class="sc-value">${monthCount}<em>单</em></span></div>
    <div class="stat-card"><span class="sc-label">客户数</span><span class="sc-value">${custNames.size}<em>家</em></span></div>`;
  Object.entries(byCur).forEach(([c, v]) => {
    cards += `<div class="stat-card"><span class="sc-label">${esc(c)} 累计金额</span><span class="sc-value">${fmtMoney(v)}<em>${esc(c)}</em></span></div>`;
  });
  if (!pis.length) cards = '<p class="hint">暂无存档数据，制单并保存后即可看到统计。</p>';
  $('#stat-cards').innerHTML = cards;

  // 客户占比（按币种分组）
  const groups = {};
  Object.entries(byCust).forEach(([k, v]) => {
    const [c, name] = k.split('|');
    (groups[c] = groups[c] || []).push({ name, v });
  });
  $('#stat-customer').innerHTML = Object.entries(groups).map(([c, list]) => {
    const total = list.reduce((a, b) => a + b.v, 0) || 1;
    const bars = list.sort((a, b) => b.v - a.v).slice(0, 8).map(x =>
      `<div class="bar-row"><span class="bar-label">${esc(x.name)}</span>
       <div class="bar-track"><div class="bar-fill" style="width:${Math.max(x.v / total * 100, 2)}%"></div></div>
       <span class="bar-val">${fmtMoney(x.v)} ${esc(c)}</span></div>`).join('');
    return `<h3 class="stat-h3">${esc(c)}</h3>${bars}`;
  }).join('') || '<p class="hint">暂无数据</p>';

  // 月度金额
  const mgroups = {};
  Object.entries(byMonth).forEach(([k, v]) => {
    const [c, m] = k.split('|');
    (mgroups[c] = mgroups[c] || []).push({ m, v });
  });
  $('#stat-month').innerHTML = Object.entries(mgroups).map(([c, list]) => {
    const max = Math.max.apply(null, list.map(x => x.v).concat([1]));
    const bars = list.sort((a, b) => a.m < b.m ? -1 : 1).slice(-8).map(x =>
      `<div class="bar-row"><span class="bar-label">${esc(x.m || '未知')}</span>
       <div class="bar-track"><div class="bar-fill alt" style="width:${Math.max(x.v / max * 100, 2)}%"></div></div>
       <span class="bar-val">${fmtMoney(x.v)} ${esc(c)}</span></div>`).join('');
    return `<h3 class="stat-h3">${esc(c)}</h3>${bars}`;
  }).join('') || '<p class="hint">暂无数据</p>';
}

/* ============ 交货日历 ============ */
let calYear, calMonth;
function calToday() { const n = new Date(); calYear = n.getFullYear(); calMonth = n.getMonth(); }
calToday();

/* 单据的交货日期：date 模式取 leadDate；days 模式用单据日期 + 天数推算 */
function dueDateOf(p) {
  if (p.leadMode === 'date' && p.leadDate) return { date: String(p.leadDate).slice(0, 10), est: false };
  const base = parsePiDate(p.date);
  const n = Number(p.leadtime) || 0;
  if (!base || !n) return null;
  return { date: isoOf(new Date(base.getTime() + n * 86400000)), est: true };
}
function calSource() {
  /* 已转 CI 的 PI 不再单独出现，日历与壁纸只按 CI 算一次 */
  const list = (state.pis || []).filter(p => !p.supersededBy);
  const isCurSaved = list.some(p => p.id === cur.id) || (state.pis || []).some(p => p.id === cur.id && p.supersededBy);
  if (!isCurSaved && (cur.customer || '').trim() && !cur.supersededBy) list.push(cur);
  return list;
}
/* 单据的 PO 号（多行去重后合并显示） */
function poOf(pi) {
  return Array.from(new Set((pi.items || []).map(i => String(i.po || '').trim()).filter(Boolean))).join('/');
}
function calEvents() {
  const showEst = $('#cal-est') ? $('#cal-est').checked : true;
  const out = [];
  calSource().forEach(p => {
    const d = dueDateOf(p);
    if (!d) return;
    if (d.est && !showEst) return;
    out.push({
      id: p.id, no: p.no || '', customer: (p.customer || '未命名').trim(),
      po: poOf(p),
      date: d.date, est: d.est, amount: p.totalAmount, currency: p.currency || '',
      done: !!p.done,
    });
  });
  return out;
}
function daysFromToday(dateStr) {
  const d = parsePiDate(dateStr);
  if (!d) return 0;
  return Math.round((d - new Date(new Date().toDateString())) / 86400000);
}
function calLevel(diff) {
  if (diff < 0) return 'past';
  if (diff <= 7) return 'urgent';
  if (diff <= 30) return 'soon';
  return 'later';
}
function openPiById(id) {
  const p = (state.pis || []).find(x => x.id === id) || (cur.id === id ? cur : null);
  if (!p) return;
  cur = JSON.parse(JSON.stringify(p));
  lastIncoterm = cur.incoterm;
  fillEditor();
  $('[data-page="invoice"]').click();
  toast('已载入单据');
}
/* 完单状态切换：日历里已完单显示绿色 */
function toggleDone(id) {
  const p = state.pis.find(x => x.id === id);
  const target = p || (cur.id === id ? cur : null);
  if (!target) return;
  target.done = !target.done;
  if (p) { save(); renderHistory(); }
  if (cur.id === id) {
    cur.done = target.done;
    if ($('#f-done')) $('#f-done').checked = cur.done;
  }
  renderCalendar();
  if ($('#wp-auto') && $('#wp-auto').checked) buildWallpaper(true, true).catch(() => {});
  toast(target.done ? '已标记完单：日历和壁纸里会变成绿色' : '已撤销完单');
}
/* ---------- 备忘录 ---------- */
function memos() {
  if (!Array.isArray(state.memos)) state.memos = [];
  return state.memos;
}
function memoById(id) { return memos().find(m => m.id === id); }

/* 备忘变动后，若开着「自动刷新壁纸」，稍后静默重画一次（防抖） */
let wpMemoTimer = null;
function wpRefreshSoon() {
  if (window.__PI_NO_MIRROR) return;          // 测试/隔离模式不做真实副作用
  if (!$('#wp-auto') || !$('#wp-auto').checked) return;
  if (!serverUp) return;
  clearTimeout(wpMemoTimer);
  wpMemoTimer = setTimeout(() => { buildWallpaper(true, true).catch(() => {}); }, 900);
}

function memoDueTag(due) {
  if (!due) return { cls: 'off', label: '无日期' };
  const diff = daysFromToday(due);
  if (diff < 0) return { cls: 'over', label: `逾期 ${-diff} 天` };
  if (diff === 0) return { cls: 'today', label: '今天到期' };
  if (diff === 1) return { cls: 'soon', label: '明天到期' };
  return { cls: '', label: `${diff} 天后 · ${due.slice(5).replace('-', '.')}` };
}
function memoCreated(m) {
  const d = new Date(Number(m.createdAt) || Date.now());
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function renderMemos() {
  const box = $('#memo-list');
  if (!box) return;
  const f = $('#memo-filter').value || 'open';
  const q = ($('#memo-search').value || '').trim().toLowerCase();
  const all = memos();
  const openN = all.filter(m => !m.done).length;
  $('#memo-count').textContent = `待办 ${openN} 条 · 已完成 ${all.length - openN} 条`;

  let items = all.filter(m => f === 'all' ? true : (f === 'done' ? m.done : !m.done));
  if (q) items = items.filter(m => m.text.toLowerCase().includes(q));
  items.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
    if (!a.due !== !b.due) return a.due ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  if (!items.length) {
    box.innerHTML = `<p class="hint memo-empty">${q ? '没有匹配的备忘。'
      : (f === 'done' ? '还没有已完成的备忘。' : '暂无待办，上面输入一条试试。')}</p>`;
    return;
  }
  box.innerHTML = items.map(m => {
    const t = memoDueTag(m.due);
    return `<div class="memo-item${m.done ? ' done' : ''}" data-id="${esc(m.id)}">
      <input type="checkbox" class="memo-check" data-memotoggle="${esc(m.id)}"${m.done ? ' checked' : ''} title="标记完成">
      <div class="memo-main">
        <div class="memo-text" data-memotext="${esc(m.id)}" title="双击可修改内容">${esc(m.text)}</div>
        <div class="memo-meta">
          <button class="memo-due ${t.cls}" data-memodue="${esc(m.id)}" title="点击设置提醒日期">${esc(t.label)}</button>
          <span class="memo-created">建于 ${memoCreated(m)}${m.done && m.doneAt ? ' · 完成于 ' + memoCreated({ createdAt: m.doneAt }) : ''}</span>
        </div>
      </div>
      <div class="memo-ops">
        <button class="mini" data-memoedit="${esc(m.id)}" title="编辑内容">改</button>
        <button class="mini" data-memodel="${esc(m.id)}" title="删除">×</button>
      </div>
    </div>`;
  }).join('');
}

function addMemo() {
  const inp = $('#memo-text');
  const text = inp.value.trim();
  if (!text) { inp.focus(); return; }
  memos().push({
    id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    text,
    due: $('#memo-due').value || '',
    done: false,
    createdAt: Date.now(),
    doneAt: 0,
  });
  inp.value = '';
  $('#memo-due').value = '';
  save();
  renderMemos();
  renderCalendar();
  wpRefreshSoon();
  inp.focus();
}

function startMemoEdit(id) {
  const m = memoById(id);
  if (!m) return;
  const el = document.querySelector(`[data-memotext="${id}"]`);
  if (!el || el.querySelector('input')) return;
  const old = m.text;
  el.innerHTML = `<input class="memo-edit" value="${esc(old)}">`;
  const inp = el.querySelector('input');
  inp.focus();
  inp.select();
  let closed = false;
  const commit = (keep) => {
    if (closed) return;
    closed = true;
    const v = keep ? inp.value.trim() : old;
    if (v && v !== old) { m.text = v; save(); toast('备忘已更新'); wpRefreshSoon(); }
    renderMemos();
    renderCalendar();
  };
  inp.addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); commit(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
  });
  inp.addEventListener('blur', () => commit(true));
}

function editMemoDue(id) {
  const m = memoById(id);
  if (!m) return;
  const v = prompt('提醒日期（格式 2026-11-20，留空表示不设日期）', m.due || '');
  if (v === null) return;
  const s = v.trim();
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) { toast('日期格式应为 YYYY-MM-DD'); return; }
  m.due = s;
  save();
  renderMemos();
  renderCalendar();
  wpRefreshSoon();
}

function removeMemo(id) {
  const m = memoById(id);
  if (!m) return;
  if (!confirm(`删除这条备忘？\n\n${m.text}`)) return;
  state.memos = memos().filter(x => x.id !== id);
  save();
  renderMemos();
  renderCalendar();
  wpRefreshSoon();
  toast('已删除');
}

/* 从日历格子跳回备忘录并定位 */
function gotoMemo(id) {
  const tab = $('[data-page="memo"]');
  if (tab) tab.click();
  const m = memoById(id);
  if ($('#memo-search')) $('#memo-search').value = '';
  if ($('#memo-filter')) $('#memo-filter').value = (m && m.done) ? 'all' : 'open';
  renderMemos();
  const el = document.querySelector(`.memo-item[data-id="${id}"]`);
  if (el) {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1600);
  }
}

function bindMemos() {
  if (!$('#memo-add')) return;
  $('#memo-add').addEventListener('click', addMemo);
  $('#memo-text').addEventListener('keydown', e => { if (e.key === 'Enter') addMemo(); });
  $('#memo-filter').addEventListener('change', renderMemos);
  $('#memo-search').addEventListener('input', renderMemos);
  $('#memo-clear-done').addEventListener('click', () => {
    const n = memos().filter(m => m.done).length;
    if (!n) { toast('没有已完成的备忘'); return; }
    if (!confirm(`确定删除 ${n} 条已完成的备忘？`)) return;
    state.memos = memos().filter(m => !m.done);
    save();
    renderMemos();
    renderCalendar();
    wpRefreshSoon();
    toast(`已清理 ${n} 条`);
  });
  const box = $('#memo-list');
  box.addEventListener('click', e => {
    const ed = e.target.closest('[data-memoedit]');
    if (ed) { startMemoEdit(ed.dataset.memoedit); return; }
    const del = e.target.closest('[data-memodel]');
    if (del) { removeMemo(del.dataset.memodel); return; }
    const due = e.target.closest('[data-memodue]');
    if (due) { editMemoDue(due.dataset.memodue); }
  });
  box.addEventListener('dblclick', e => {
    const t = e.target.closest('[data-memotext]');
    if (t) startMemoEdit(t.dataset.memotext);
  });
  box.addEventListener('change', e => {
    const cb = e.target.closest('[data-memotoggle]');
    if (!cb) return;
    const m = memoById(cb.dataset.memotoggle);
    if (!m) return;
    m.done = cb.checked;
    m.doneAt = m.done ? Date.now() : 0;
    save();
    renderMemos();
    renderCalendar();
    wpRefreshSoon();
  });
}

function renderCalendar() {
  const all = calEvents();
  const sel = $('#cal-filter');
  const names = Array.from(new Set(all.map(e => e.customer).filter(Boolean))).sort();
  const keep = sel.value;
  sel.innerHTML = '<option value="">全部客户</option>' +
    names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  if (keep && names.indexOf(keep) >= 0) sel.value = keep;
  const evs = sel.value ? all.filter(e => e.customer === sel.value) : all;

  $('#cal-title').textContent = `${calYear} 年 ${calMonth + 1} 月`;

  const byDay = {};
  evs.forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
  Object.values(byDay).forEach(a => a.sort((x, y) => (x.est ? 1 : 0) - (y.est ? 1 : 0)));

  /* 备忘：带日期且未完成的，也挂进日历格子 */
  const memoDay = {};
  memos().filter(m => m.due && !m.done).forEach(m => { (memoDay[m.due] = memoDay[m.due] || []).push(m); });

  const first = new Date(calYear, calMonth, 1);
  const startOff = (first.getDay() + 6) % 7;           // 周一为一周起点
  const start = new Date(calYear, calMonth, 1 - startOff);
  const todayIso = isoOf(new Date());
  let html = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = isoOf(d);
    const items = byDay[iso] || [];
    let inner = `<div class="cal-daynum">${d.getDate()}</div>`;
    items.slice(0, 3).forEach(e => {
      const lv = calLevel(daysFromToday(e.date));
      const sub = e.po ? `${e.po} · ${e.no}` : e.no;
      inner += `<button class="cal-ev ${lv}${e.est ? ' est' : ''}${e.done ? ' done' : ''}" data-calopen="${esc(e.id)}"
        title="${esc(e.customer)} · ${esc(sub)}${e.est ? '（按天数推算）' : ''}${e.done ? ' · 已完单' : ''}">
        <b>${esc(e.customer)}</b><span>${esc(sub)}</span></button>`;
    });
    if (items.length > 3) inner += `<div class="cal-more">+${items.length - 3} 条</div>`;
    const mems = memoDay[iso] || [];
    mems.slice(0, 2).forEach(m => {
      inner += `<button class="cal-ev memo" data-gomemo="${esc(m.id)}" title="备忘：${esc(m.text)}">
        <b>备忘</b><span>${esc(m.text)}</span></button>`;
    });
    if (mems.length > 2) inner += `<div class="cal-more">+${mems.length - 2} 条备忘</div>`;
    html += `<div class="cal-cell${d.getMonth() === calMonth ? '' : ' out'}${iso === todayIso ? ' today' : ''}">${inner}</div>`;
  }
  const grid = $('#cal-grid');
  grid.innerHTML = html;
  grid.querySelectorAll('[data-calopen]').forEach(b =>
    b.addEventListener('click', () => openPiById(b.dataset.calopen)));
  grid.querySelectorAll('[data-gomemo]').forEach(b =>
    b.addEventListener('click', () => gotoMemo(b.dataset.gomemo)));

  const mkey = `${calYear}-${pad(calMonth + 1)}`;
  const monthEvs = evs.filter(e => String(e.date).slice(0, 7) === mkey)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  $('#cal-list').innerHTML = monthEvs.length
    ? `<div class="table-scroll"><table class="edit-table"><thead><tr>
        <th>交货日</th><th>客户</th><th>PO 号</th><th>单号</th><th>金额</th><th>状态</th><th>操作</th></tr></thead><tbody>${
        monthEvs.map(e => {
          const diff = daysFromToday(e.date);
          const st = e.done ? '<b style="color:#1e8e3e">已完单</b>'
            : (diff < 0 ? `已过 ${-diff} 天` : (diff === 0 ? '今天' : `还有 ${diff} 天`));
          return `<tr><td>${esc(e.date)}</td><td>${esc(e.customer)}</td><td>${esc(e.po) || '—'}</td><td>${esc(e.no)}</td>
            <td>${e.amount != null ? fmtMoney(e.amount) + ' ' + esc(e.currency) : '-'}</td>
            <td>${st}${e.est ? ' · 推算' : ''}</td>
            <td><button class="link-btn" data-calopen2="${esc(e.id)}">打开</button>
              <button class="link-btn" data-caldone="${esc(e.id)}">${e.done ? '撤销完单' : '标记完单'}</button></td></tr>`;
        }).join('')}</tbody></table></div>`
    : '<p class="hint">本月没有交货安排。</p>';
  $('#cal-list').querySelectorAll('[data-calopen2]').forEach(b =>
    b.addEventListener('click', () => openPiById(b.dataset.calopen2)));
  $('#cal-list').querySelectorAll('[data-caldone]').forEach(b =>
    b.addEventListener('click', () => toggleDone(b.dataset.caldone)));

  // 翻月/筛选后同步壁纸预览（仅当预览已打开）
  const pw = $('#wp-preview-wrap');
  if (pw && pw.style.display !== 'none') wpPreview().catch(() => {});
}
$('#cal-prev').addEventListener('click', () => {
  calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar();
});
$('#cal-next').addEventListener('click', () => {
  calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar();
});
$('#cal-today').addEventListener('click', () => { calToday(); renderCalendar(); });
$('#cal-filter').addEventListener('change', renderCalendar);
$('#cal-est').addEventListener('change', renderCalendar);

/* 壁纸按钮与选项 */
['#btn-wallpaper', '#cal-wp'].forEach(sel => $(sel).addEventListener('click', () =>
  buildWallpaper(true).catch(e => toast('失败：' + e.message))));
$('#btn-wallpaper-dl').addEventListener('click', () =>
  downloadWallpaper().catch(e => toast('失败：' + e.message)));
['#wp-theme', '#wp-avoid'].forEach(sel => $(sel).addEventListener('change', () => {
  wpSaveOpt();
  if ($('#wp-preview-wrap').style.display !== 'none') wpPreview().catch(() => {});
}));
$('#wp-auto').addEventListener('change', wpSaveOpt);
wpLoadOpt(); wpStatusHint();

/* 撤回保存 */
$('#btn-undo').addEventListener('click', undoSave);
$('#btn-undo-h').addEventListener('click', undoSave);
syncUndoBtn();

/* 历史页：是否显示已转 CI 的 PI */
if ($('#hist-show-superseded')) {
  $('#hist-show-superseded').checked = !!(state.settings && state.settings.histShowSup);
  $('#hist-show-superseded').addEventListener('change', e => {
    state.settings = state.settings || {};
    state.settings.histShowSup = e.target.checked;
    save(); renderHistory();
  });
}

/* ============ 桌面壁纸 ============ */
const WP_COLORS = {
  light: {
    bg: '#f7f6f1', cell: '#ffffff', cellAlt: '#f6f4ed', line: '#d7d3c6', text: '#16181d', sub: '#6b7280',
    meta: '#4d5563', accent: '#1a56db', head: '#8b8778',
    past: '#ececea', urgent: '#ffd6cf', soon: '#ffe9bd', later: '#d3eed8', done: '#c8ecc9',
  },
  dark: {
    bg: '#0e1015', cell: '#191d25', cellAlt: '#15181f', line: '#333a47', text: '#f4f6f8', sub: '#aab2c0',
    meta: '#c9d1dd', accent: '#6fa0ff', head: '#8b93a1',
    past: '#31363f', urgent: '#7d3a30', soon: '#7a5c24', later: '#2d6242', done: '#245c33',
  },
};
function wpRound(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y); g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr); g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h); g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr); g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}
function wpFit(g, s, maxW) {
  s = String(s == null ? '' : s);
  if (g.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}
/* 把某个月的日历画成壁纸（返回 canvas） */
function drawWallpaperCanvas(opt) {
  const W = opt.w, H = opt.h, S = W / 1920;
  const C = WP_COLORS[opt.theme] || WP_COLORS.light;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const font = (size, weight) => `${weight || 'normal'} ${Math.max(9, Math.round(size * S))}px "Microsoft YaHei", "Segoe UI", Arial, sans-serif`;
  g.textBaseline = 'middle';
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);

  const year = opt.year, month = opt.month, evs = opt.events || [];
  const padX = Math.round(54 * S), padY = Math.round(38 * S);
  const gutter = opt.avoid ? Math.round(W * 0.135) : 0;
  const sideW = Math.round(W * 0.225);
  const gap = Math.round(16 * S);
  const today = new Date();
  const todayIso = isoOf(today);

  /* 头部 */
  g.textAlign = 'left';
  g.font = font(48, 'bold'); g.fillStyle = C.text;
  g.fillText(`${year} 年 ${month + 1} 月`, padX + gutter, padY + 30 * S);
  g.font = font(14, '600'); g.fillStyle = C.sub;
  g.fillText('交货日历 · DELIVERY CALENDAR', padX + gutter + 3, padY + 70 * S);
  const monthEvs = evs.filter(e => String(e.date).slice(0, 7) === `${year}-${pad(month + 1)}`);
  const doneCntH = monthEvs.filter(e => e.done).length;
  g.textAlign = 'right';
  g.font = font(17, 'bold'); g.fillStyle = C.text;
  g.fillText(`${today.getFullYear()}.${pad(today.getMonth() + 1)}.${pad(today.getDate())}`, W - padX, padY + 26 * S);
  g.font = font(13); g.fillStyle = C.sub;
  const openMemoHd = memos().filter(m => !m.done).length;
  g.fillText(`本月待交 ${monthEvs.length} 单 · 已完 ${doneCntH} 单` + (openMemoHd ? ` · 待办 ${openMemoHd} 条` : ''),
    W - padX, padY + 56 * S);
  g.textAlign = 'left';

  /* 网格几何 */
  const gridTop = padY + 104 * S;
  const gridLeft = padX + gutter;
  const gridRight = W - padX - sideW - gap;
  const gridW = gridRight - gridLeft;
  const cellW = gridW / 7;
  const weekH = 34 * S;
  const rows = 6;
  const gridBottom = H - padY - 58 * S;
  const cellH = (gridBottom - gridTop - weekH) / rows;

  ['一', '二', '三', '四', '五', '六', '日'].forEach((t, i) => {
    g.font = font(13, 'bold'); g.fillStyle = C.head; g.textAlign = 'center';
    g.fillText(t, gridLeft + cellW * (i + 0.5), gridTop + weekH / 2);
  });
  g.textAlign = 'left';

  const byDay = {};
  evs.forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
  Object.values(byDay).forEach(a => a.sort((x, y) => (x.est ? 1 : 0) - (y.est ? 1 : 0)));

  const first = new Date(year, month, 1);
  const startOff = (first.getDay() + 6) % 7;
  const inner = Math.round(6 * S);
  const evH = Math.round(36 * S), evGap = Math.round(4 * S);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 7; c++) {
      const d = new Date(year, month, 1 - startOff + r * 7 + c);
      const iso = isoOf(d);
      const inMonth = d.getMonth() === month;
      const x = Math.round(gridLeft + c * cellW) + inner;
      const y = Math.round(gridTop + weekH + r * cellH) + inner;
      const w = Math.round(cellW) - inner * 2 - Math.round(4 * S);
      const h = Math.round(cellH) - inner * 2 - Math.round(4 * S);
      const isToday = iso === todayIso;

      const weekend = c >= 5;
      wpRound(g, x, y, w, h, 10 * S);
      g.fillStyle = inMonth ? (weekend ? C.cellAlt : C.cell) : C.bg; g.fill();
      g.lineWidth = (isToday ? 2.6 : 1.2) * S;
      g.strokeStyle = isToday ? C.accent : C.line;
      g.stroke();

      g.font = font(15, isToday ? 'bold' : '600');
      g.fillStyle = isToday ? C.accent : (inMonth ? C.text : C.sub);
      g.fillText(String(d.getDate()), x + Math.round(11 * S), y + Math.round(18 * S));

      const items = byDay[iso] || [];
      const top = y + Math.round(31 * S);
      const avail = h - Math.round(35 * S);
      const maxN = Math.max(1, Math.floor(avail / (evH + evGap)));
      const n = Math.min(items.length, maxN);
      for (let i = 0; i < n; i++) {
        const e = items[i];
        const ex = x + Math.round(7 * S);
        const ey = top + i * (evH + evGap);
        const ew = w - Math.round(14 * S);
        wpRound(g, ex, ey, ew, evH, 6 * S);
        g.fillStyle = e.done ? C.done : (C[calLevel(daysFromToday(e.date))] || C.cell);
        g.fill();
        if (e.est) {
          g.setLineDash([4 * S, 3 * S]);
          g.lineWidth = 1.2 * S; g.strokeStyle = C.line; g.stroke();
          g.setLineDash([]);
        }
        /* 第一行客户名，第二行 PO 号（完整显示，不再截断成 2629327 · 2026102…） */
        g.font = font(12.4, 'bold'); g.fillStyle = C.text;
        g.fillText(wpFit(g, e.customer, ew - Math.round(16 * S)), ex + Math.round(6 * S), ey + evH * 0.33);
        const line2 = e.po || e.no;
        g.font = font(9.6, '600'); g.fillStyle = C.meta;
        g.fillText(wpFit(g, line2, ew - Math.round(18 * S)), ex + Math.round(6 * S), ey + evH * 0.74);
        if (e.done) {
          g.font = font(10, 'bold'); g.fillStyle = '#1e8e3e'; g.textAlign = 'right';
          g.fillText('✓', ex + ew - Math.round(5 * S), ey + evH * 0.34);
          g.textAlign = 'left';
        }
      }
      if (items.length > n) {
        g.font = font(11, '600'); g.fillStyle = C.sub;
        g.fillText(`+${items.length - n}`, x + Math.round(12 * S), top + n * (evH + evGap) + Math.round(8 * S));
      }
    }
  }

  /* 右侧：跟单看板（逾期 / 本周待交 / 接下来） */
  const sx = W - padX - sideW, sy = gridTop;
  const sh = gridBottom - sy;
  wpRound(g, sx, sy, sideW, sh, 12 * S);
  g.fillStyle = C.cell; g.fill();
  g.lineWidth = 1.2 * S; g.strokeStyle = C.line; g.stroke();

  const openEvs = evs.filter(e => !e.done);
  const byDate = (a, b) => (a.date < b.date ? -1 : 1);
  /* 本周 = 本周一 00:00 到本周日 23:59（周一为一周起点） */
  const t0 = new Date(new Date().toDateString());
  const weekStart = t0.getTime() - ((t0.getDay() + 6) % 7) * 86400000;
  const weekEnd = weekStart + 7 * 86400000 - 1;
  const tsOf = e => { const d = parsePiDate(e.date); return d ? d.getTime() : 0; };
  const overdue = openEvs.filter(e => daysFromToday(e.date) < 0).sort(byDate);
  const weekEvs = openEvs.filter(e => tsOf(e) >= t0.getTime() && tsOf(e) <= weekEnd).sort(byDate);
  const laterEvs = openEvs.filter(e => tsOf(e) > weekEnd).sort(byDate).slice(0, 10);
  const doneCnt = monthEvs.filter(e => e.done).length;

  g.font = font(17, 'bold'); g.fillStyle = C.text;
  g.fillText('跟单看板', sx + Math.round(22 * S), sy + Math.round(30 * S));
  g.font = font(11); g.fillStyle = C.sub;
  g.fillText(`本月 ${monthEvs.length} 单 · 已完 ${doneCnt} 单`, sx + Math.round(22 * S), sy + Math.round(50 * S));

  /* 两个统计块：逾期 / 本周待交 */
  const capY = sy + Math.round(68 * S), capH = Math.round(48 * S);
  const capW = (sideW - Math.round(44 * S) - Math.round(10 * S)) / 2;
  function capCard(x, label, n, bg) {
    wpRound(g, x, capY, capW, capH, 8 * S);
    g.fillStyle = bg; g.fill();
    g.textAlign = 'left';
    g.font = font(10.5, '600'); g.fillStyle = C.meta;
    g.fillText(label, x + Math.round(12 * S), capY + capH * 0.30);
    g.font = font(20, 'bold'); g.fillStyle = C.text;
    g.fillText(String(n), x + Math.round(12 * S), capY + capH * 0.72);
    g.textAlign = 'left';
  }
  capCard(sx + Math.round(22 * S), '逾期未完成', overdue.length, C.urgent);
  capCard(sx + Math.round(22 * S) + capW + Math.round(10 * S), '本周待交', weekEvs.length, C.soon);

  const listTop = capY + capH + Math.round(14 * S);
  const rowH = Math.round(44 * S);
  const panelBottom = sy + sh;
  const hardLimit = panelBottom - Math.round(14 * S);

  /* 备忘：未完成的排一块固定区域在面板底部，保证不被单据挤掉 */
  const openMemos = memos().filter(m => !m.done).sort((a, b) => {
    const ad = a.due ? daysFromToday(a.due) : 99999;
    const bd = b.due ? daysFromToday(b.due) : 99999;
    if (ad !== bd) return ad - bd;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
  const memoRowH = Math.round(25 * S);
  const memoHeadH = Math.round(30 * S);
  const memoMaxRows = Math.max(0, Math.min(openMemos.length, 6,
    Math.floor((sh * 0.42 - memoHeadH - Math.round(10 * S)) / memoRowH)));
  const memoBlockH = (openMemos.length && memoMaxRows)
    ? memoHeadH + memoMaxRows * memoRowH + Math.round(8 * S) : 0;
  const limitY = hardLimit - (memoBlockH ? memoBlockH + Math.round(10 * S) : 0);
  const groups = [
    { title: '逾期', items: overdue, color: C.urgent },
    { title: '本周待交', items: weekEvs, color: C.soon },
    { title: '接下来', items: laterEvs, color: C.later },
  ];
  let ly = listTop;
  groups.forEach(gr => {
    if (ly > limitY - rowH) return;
    g.font = font(11.5, 'bold'); g.fillStyle = C.sub;
    g.fillText(`${gr.title} ${gr.items.length} 单`, sx + Math.round(22 * S), ly);
    ly += Math.round(20 * S);
    if (!gr.items.length) {
      g.font = font(10.5); g.fillStyle = C.sub;
      g.fillText('无', sx + Math.round(34 * S), ly + Math.round(2 * S));
      ly += Math.round(34 * S);
      return;
    }
    gr.items.forEach(e => {
      if (ly > limitY) return;
      const d = parsePiDate(e.date) || today;
      const diff = daysFromToday(e.date);
      g.fillStyle = gr.color;
      wpRound(g, sx + Math.round(12 * S), ly - Math.round(9 * S), Math.round(4 * S), Math.round(22 * S), 2 * S);
      g.fill();
      g.textAlign = 'left';
      g.font = font(10.5, 'bold'); g.fillStyle = C.text;
      g.fillText(`${pad(d.getMonth() + 1)}.${pad(d.getDate())}`, sx + Math.round(22 * S), ly);
      g.font = font(12.2, 'bold');
      g.fillText(wpFit(g, e.customer, sideW - Math.round(168 * S)), sx + Math.round(76 * S), ly - Math.round(3 * S));
      g.font = font(9.4); g.fillStyle = C.meta;
      g.fillText(wpFit(g, e.po || e.no, sideW - Math.round(168 * S)), sx + Math.round(76 * S), ly + Math.round(11 * S));
      const txt = diff < 0 ? `逾期${-diff}天` : (diff === 0 ? '今天' : `${diff}天`);
      g.textAlign = 'right';
      g.font = font(10, 'bold'); g.fillStyle = diff < 0 ? '#c0392b' : C.sub;
      g.fillText(txt, sx + sideW - Math.round(18 * S), ly - Math.round(3 * S));
      g.textAlign = 'left';
      ly += rowH;
    });
    ly += Math.round(8 * S);
  });
  /* 已完单（灰色带勾）——顺便把下半部分的空白填上 */
  const doneEvs = evs.filter(e => e.done).sort(byDate);
  if (doneEvs.length && ly < limitY - rowH) {
    g.font = font(11.5, 'bold'); g.fillStyle = C.sub;
    g.fillText(`已完单 ${doneEvs.length} 单`, sx + Math.round(22 * S), ly);
    ly += Math.round(20 * S);
    doneEvs.forEach(e => {
      if (ly > limitY) return;
      const d = parsePiDate(e.date) || today;
      g.textAlign = 'left';
      g.font = font(10.5, 'bold'); g.fillStyle = C.sub;
      g.fillText(`${pad(d.getMonth() + 1)}.${pad(d.getDate())}`, sx + Math.round(22 * S), ly);
      g.font = font(11.5);
      g.fillStyle = C.meta;
      g.fillText(wpFit(g, e.customer, sideW - Math.round(150 * S)), sx + Math.round(76 * S), ly);
      g.textAlign = 'right';
      g.font = font(11, 'bold'); g.fillStyle = '#1e8e3e';
      g.fillText('✓', sx + sideW - Math.round(20 * S), ly);
      g.textAlign = 'left';
      ly += Math.round(34 * S);
    });
  }
  if (!openEvs.length) {
    g.font = font(12); g.fillStyle = C.sub;
    g.fillText('全部已完单，没有待交安排', sx + Math.round(22 * S), listTop + Math.round(10 * S));
  }

  /* 备忘区（面板底部固定块） */
  if (memoBlockH) {
    const my0 = panelBottom - memoBlockH;
    g.beginPath();
    g.moveTo(sx + Math.round(16 * S), my0);
    g.lineTo(sx + sideW - Math.round(16 * S), my0);
    g.lineWidth = 1 * S; g.strokeStyle = C.line; g.stroke();

    g.textAlign = 'left';
    g.font = font(11.5, 'bold'); g.fillStyle = C.sub;
    g.fillText(`待办备忘 ${openMemos.length} 条`, sx + Math.round(22 * S), my0 + Math.round(16 * S));

    let my = my0 + memoHeadH;
    openMemos.slice(0, memoMaxRows).forEach(m => {
      const diff = m.due ? daysFromToday(m.due) : null;
      const late = diff != null && diff < 0;
      g.fillStyle = late ? '#c0392b' : C.accent;
      wpRound(g, sx + Math.round(12 * S), my - Math.round(7 * S), Math.round(4 * S), Math.round(15 * S), 2 * S);
      g.fill();

      g.textAlign = 'left';
      g.font = font(10.2, 'bold'); g.fillStyle = C.sub;
      g.fillText(m.due ? m.due.slice(5).replace('-', '.') : '··', sx + Math.round(22 * S), my);

      g.font = font(11.2, '600'); g.fillStyle = C.text;
      g.fillText(wpFit(g, m.text, sideW - Math.round(152 * S)), sx + Math.round(68 * S), my);

      if (diff != null) {
        g.textAlign = 'right';
        g.font = font(9.6, 'bold'); g.fillStyle = late ? '#c0392b' : C.sub;
        g.fillText(late ? `逾期${-diff}天` : (diff === 0 ? '今天' : `${diff}天`),
          sx + sideW - Math.round(16 * S), my);
        g.textAlign = 'left';
      }
      my += memoRowH;
    });
    if (openMemos.length > memoMaxRows) {
      g.font = font(9.6, '600'); g.fillStyle = C.sub;
      g.fillText(`+${openMemos.length - memoMaxRows} 条（打开软件查看）`,
        sx + Math.round(22 * S), my + Math.round(2 * S));
    }
  }

  /* 底部 */
  g.font = font(11); g.fillStyle = C.sub;
  g.fillText('PI 制单系统 · 生成于 ' + new Date().toLocaleString('zh-CN', { hour12: false }),
    padX + gutter, gridBottom + Math.round(26 * S));
  g.textAlign = 'right';
  g.fillText(`${W} × ${H}`, W - padX, gridBottom + Math.round(26 * S));
  g.textAlign = 'left';
  return cv;
}

async function wpTargetSize() {
  if (await pingServer()) {
    try {
      const r = await fetch(apiUrl('screen'), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        if (j && j.ok && j.width > 0) return { w: j.width, h: j.height };
      }
    } catch (e) { /* 服务中途退出 */ }
  }
  const dpr = window.devicePixelRatio || 1;
  return { w: Math.round(screen.width * dpr), h: Math.round(screen.height * dpr) };
}
function wpOptions() {
  return {
    theme: ($('#wp-theme') || {}).value || 'light',
    avoid: $('#wp-avoid') ? $('#wp-avoid').checked : true,
    year: calYear, month: calMonth,
    events: calEvents(),
  };
}
function wpSaveOpt() {
  const opt = {
    theme: $('#wp-theme').value, avoid: $('#wp-avoid').checked, auto: $('#wp-auto').checked,
  };
  try { localStorage.setItem('pi.wp.opt', JSON.stringify(opt)); } catch (e) {}
  // 同时写进数据快照：计划任务用无头浏览器重画壁纸时，靠它拿到你的风格设置
  state.settings.wp = opt; save();
}
function wpLoadOpt() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem('pi.wp.opt') || '{}'); } catch (e) { o = {}; }
  const s = state.settings.wp || {};          // 数据快照里的设置优先（跨浏览器 / 无头模式一致）
  if (s.theme) o.theme = s.theme;
  if (s.avoid != null) o.avoid = s.avoid;
  if (s.auto != null) o.auto = s.auto;
  if (o.theme) $('#wp-theme').value = o.theme;
  if (o.avoid != null) $('#wp-avoid').checked = !!o.avoid;
  $('#wp-auto').checked = o.auto == null ? true : !!o.auto;
}
function wpStatusHint() {
  const el = $('#wp-hint');
  if (!el) return;
  el.textContent = '正在检测本地服务…';
  pingServer(true).then((up) => {
    el.textContent = up
      ? '本地服务已连接，可直接设置系统壁纸'
      : '本地服务未启动：双击桌面「外贸制单系统」后即可直接换壁纸（当前只能用「下载壁纸图片」）';
    el.style.color = up ? '' : 'var(--danger, #c0392b)';
  });
}
async function wpPreview() {
  const { w, h } = await wpTargetSize();
  const cv = drawWallpaperCanvas(Object.assign(wpOptions(), { w, h }));
  $('#wp-preview').src = cv.toDataURL('image/png');
  $('#wp-preview-wrap').style.display = '';
  return cv;
}
async function buildWallpaper(apply, silent) {
  const { w, h } = await wpTargetSize();
  const cv = await wpPreview();
  const dataUrl = cv.toDataURL('image/png');
  if (!(await pingServer(true))) {
    // 本地服务没启动：退化为下载图片（双击桌面入口会自动启动服务）
    cv.toBlob(b => download(b, `交货日历-${calYear}年${calMonth + 1}月.png`), 'image/png');
    if (!silent) toast('本地服务未启动，已改为下载图片；双击桌面「外贸制单系统」后可直接换壁纸');
    return { ok: false, local: true };
  }
  let r;
  try {
    r = await fetch(apiUrl('wallpaper'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ png: dataUrl, apply: !!apply }),
    });
  } catch (e) {
    serverUp = false;
    cv.toBlob(b => download(b, `交货日历-${calYear}年${calMonth + 1}月.png`), 'image/png');
    if (!silent) toast('本地服务连接中断，已改为下载图片');
    return { ok: false, local: true };
  }
  const j = await r.json();
  if (!silent) {
    if (j.ok && j.applied) toast(`壁纸已更新（${w} × ${h}）`);
    else if (j.ok) toast('图片已生成，但系统未应用：' + (j.error || '未知原因'));
    else toast('设置失败：' + (j.error || '未知错误'));
  }
  return j;
}
async function downloadWallpaper() {
  const cv = await wpPreview();
  cv.toBlob(b => download(b, `交货日历-${calYear}年${calMonth + 1}月.png`), 'image/png');
  toast('壁纸图片已下载');
}

/* ---------- 导出 ---------- */
async function exportPl(pi) {
  const co = getPiCompany(pi);
  try {
    await ensureStamp(co);   // 抬头 logo 需要 base64
    const { blob, filename } = await buildPlXlsx(pi, co, baseFont(), getTexts());
    const ok = await saveToDir(blob, filename);
    if (ok) toast(`已写入文件夹：${filename}`);
    else { download(blob, filename); toast('Packing List 已导出'); }
  } catch (e) {
    console.error(e);
    toast('导出失败：' + e.message);
  }
}
function exportPdf(pi) {
  // 打印前确保预览是当前单据
  const backup = JSON.stringify(cur);
  cur = pi; renderPreview();
  document.title = `${pi.docType === 'COMMERCIAL' ? 'CI' : 'PI'}${safeName(pi.no)}.${safeName(pi.customer)}`;
  setTimeout(() => {
    window.print();
    cur = JSON.parse(backup); renderPreview();
    document.title = '外贸 PI 制单系统';
  }, 60);
}
async function ensureStamp(company) {
  if (!company.logo) { company.__stampB64 = null; return; }
  try {
    if (company.logo.startsWith('data:')) { company.__stampB64 = company.logo.split(',')[1]; return; }
    const r = await fetch(company.logo);
    const b = await r.blob();
    company.__stampB64 = await new Promise((res, rej) => {
      const rd = new FileReader();
      rd.onload = () => res(String(rd.result).split(',')[1]);
      rd.onerror = rej; rd.readAsDataURL(b);
    });
  } catch (e) { company.__stampB64 = null; }
}
function exportXlsx(pi) {
  const co = getPiCompany(pi);
  ensureStamp(co).then(() =>
    buildPiXlsx(pi, co, state.banks[pi.bankKey], baseFont(), getAlign(), getSizes(), getFonts(), getTexts()).then(async ({ blob, filename }) => {
      const ok = await saveToDir(blob, filename);
      if (ok) toast(`已写入文件夹：${filename}`);
      else { download(blob, filename); toast('Excel 已导出'); }
    })
  ).catch(e => { console.error(e); toast('导出失败：' + e.message); });
}

/* ---------- 启动 ---------- */
if (applyFolderSeed()) {
  window.addEventListener('load', () =>
    setTimeout(() => toast('已从文件夹载入数据（客户库 / 历史 / 设置）'), 600));
}
bindEditor();
renderCustomerDatalist();
fillEditor();
initDir();
bindBackupUI();
bindMemos();

/* ---------- 自动模式：计划任务用无头浏览器打开 index.html?wp=auto ----------
   只做一件事：按你保存的风格把当月壁纸重画一次并设为桌面，然后退出。 */
async function autoWallpaperRun() {
  const s = state.settings.wp || {};
  if (s.theme) $('#wp-theme').value = s.theme;
  if (s.avoid != null) $('#wp-avoid').checked = !!s.avoid;
  /* 一次性服务可能比页面晚就绪，给几次短重试，别一上来就判定 NOSERVER */
  let up = false;
  for (let i = 0; i < 6 && !up; i++) {
    up = await pingServer(true);
    if (!up) await new Promise(r => setTimeout(r, 400));
  }
  if (!up) { document.title = 'PI_WP_NOSERVER'; return; }
  try {
    const r = await buildWallpaper(true, true);
    document.title = (r && r.applied) ? 'PI_WP_DONE' : 'PI_WP_FAIL';
  } catch (e) {
    document.title = 'PI_WP_FAIL';
  }
}
const AUTO_WP = new URLSearchParams(location.search).get('wp') === 'auto';
/* 截图模式：每日任务用无头浏览器打开 ?wp=auto&shot=1 ，页面只把壁纸画满视口，
   由浏览器的 --screenshot 直接输出 PNG。全程不需要访问本地服务，绕开网络限制。 */
const SHOT_WP = new URLSearchParams(location.search).get('shot') === '1';

async function autoWallpaperShot() {
  const q = new URLSearchParams(location.search);
  const s = state.settings.wp || {};
  if (s.theme) $('#wp-theme').value = s.theme;
  if (s.avoid != null) $('#wp-avoid').checked = s.avoid !== false;
  const dpr = window.devicePixelRatio || 1;
  const w = parseInt(q.get('w') || '', 10) || Math.round(screen.width * dpr);
  const h = parseInt(q.get('h') || '', 10) || Math.round(screen.height * dpr);
  try {
    const cv = drawWallpaperCanvas(Object.assign(wpOptions(), { w, h }));
    /* 用物理像素写死宽高（不要用 100vw/100vh）：new headless 下 100vh
       与 --window-size 不一致，会在底部留一条黑边。 */
    const px = 'width:' + w + 'px;height:' + h + 'px';
    document.body.innerHTML = '';
    document.documentElement.setAttribute('style', 'margin:0;padding:0;overflow:hidden;background:#000;' + px);
    document.body.setAttribute('style', 'margin:0;padding:0;overflow:hidden;background:#000;' + px);
    cv.setAttribute('style', 'display:block;margin:0;padding:0;' + px);
    document.body.appendChild(cv);
    document.title = 'PI_WP_SHOT';
    cv.setAttribute('data-shot', '1');
  } catch (e) {
    console.error(e);
    document.title = 'PI_WP_SHOT_FAIL';
  }
}

if (SHOT_WP) {
  setTimeout(() => { autoWallpaperShot(); }, 400);
} else if (AUTO_WP) {
  setTimeout(() => { autoWallpaperRun(); }, 600);
} else {
  /* 打开软件：先把数据推到 data.js（每日自动壁纸要用），再按需刷新壁纸。
     服务可能比页面晚就绪，给几次短重试，确保快照与壁纸都真正刷新。 */
  setTimeout(async () => {
    let up = false;
    for (let i = 0; i < 6 && !up; i++) {
      up = await pingServer(true);
      if (!up) await new Promise(r => setTimeout(r, 400));
    }
    if (!up) return;
    mirrorNow();
    if ($('#wp-auto') && $('#wp-auto').checked) buildWallpaper(true, true).catch(() => {});
  }, 1200);
}
