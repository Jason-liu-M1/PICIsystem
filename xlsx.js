/* PI Excel 生成器：手写 OOXML，保留公式与样式，离线可用（依赖 JSZip） */
'use strict';

function xesc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}
/* 版式对齐默认值：预览与 Excel 共用，可在设置页逐项调整 */
const PI_DEFAULT_ALIGN = {
  company: 'center', website: 'center', address: 'center', doc: 'center',
  to: 'left', no: 'left', date: 'right',
  head: 'center', itemText: 'left', itemNum: 'center',
  remark: 'left', totalLabel: 'right', totalValue: 'center',
  say: 'left', terms: 'left',
  bankTitle: 'left', bankLabel: 'right', bankValue: 'left',
};
/* 字号默认值（pt）：预览与 Excel 共用，可在设置页逐项调整 */
const PI_DEFAULT_SIZES = {
  title: 16, website: 12, address: 8, to: 11, no: 12,
  head: 12, item: 11, remark: 12, total: 12, say: 11,
  terms: 10, bank: 10, bankTitle: 10,
};
/* 固定文案默认值：可在设置页逐条改写（预览与 Excel 共用） */
const PI_DEFAULT_TEXTS = {
  docProforma: 'PROFORMA INVOICE',
  docCommercial: 'COMMERCIAL INVOICE',
  to: 'To:', no: 'NO.:', date: 'DATE:',
  colNo: 'No.', colPo: 'PO', colModelcode: 'Modelcode', colModel: 'Model name',
  colColor: 'Color', colSize: 'Size',
  colQty: 'QTY', colQtySub: '(PCS)', colPrice: 'Unit Price', colAmount: 'Amount',
  remark: 'Remark:', subtotal: 'total：',
  taxPoint: 'Tax point：', taxAmount: 'Tax amount：', grandTotal: 'Total：',
  say: 'SAY TOTAL', bankTitle: 'Bank Information',
};
if (typeof window !== 'undefined') {
  window.PI_DEFAULT_ALIGN = PI_DEFAULT_ALIGN;
  window.PI_DEFAULT_SIZES = PI_DEFAULT_SIZES;
  window.PI_DEFAULT_TEXTS = PI_DEFAULT_TEXTS;
}

function colL(i) { // 0 -> A
  let s = ''; i = i + 1;
  while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}

/* ---------- 列定义引擎：预览与 Excel 共用 ---------- */
function piColumns(pi, textOpt) {
  const T = Object.assign({}, PI_DEFAULT_TEXTS, textOpt || {});
  const cols = [
    { key: 'no', title: T.colNo, width: 4.5, align: 'center' },
    { key: 'po', title: T.colPo, width: 27.25, align: 'center' },
  ];
  if (pi.showMC) cols.push({ key: 'modelcode', title: T.colModelcode, width: 13, align: 'center' });
  cols.push({ key: 'model', title: T.colModel, width: 39.5, align: 'left' });
  if (pi.showCS) {
    cols.push({ key: 'color', title: T.colColor, width: 10.5, align: 'left' });
    cols.push({ key: 'size', title: T.colSize, width: 7.5, align: 'center' });
  }
  cols.push({ key: 'qty', title: `${T.colQty}\n${T.colQtySub}`, width: 7.5, align: 'center' });
  cols.push({ key: 'price', title: T.colPrice, width: 10.125, align: 'center' });
  cols.push({ key: 'amount', title: T.colAmount, width: 12.25, align: 'center' });
  return cols;
}
function colIdxOf(cols, key) { return cols.findIndex(c => c.key === key); }

/* ---------- 金额英文大写 ---------- */
const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
/* 币种大写措辞：prefix=true 时币种在前（RMB ONE HUNDRED ONLY），否则在后（ONE HUNDRED US DOLLARS ONLY） */
const CUR_WORD = {
  USD: { sg: 'US DOLLAR', pl: 'US DOLLARS', prefix: false },
  RMB: { sg: 'RMB', pl: 'RMB', prefix: true },
  CNY: { sg: 'RMB', pl: 'RMB', prefix: true },
  EUR: { sg: 'EURO', pl: 'EUROS', prefix: false },
  HKD: { sg: 'HK DOLLAR', pl: 'HK DOLLARS', prefix: false },
  GBP: { sg: 'POUND', pl: 'POUNDS', prefix: false },
};
function under1000(n) {
  let s = '';
  if (n >= 100) { s += ONES[Math.floor(n / 100)] + ' HUNDRED '; n %= 100; }
  if (n >= 20) { s += TENS[Math.floor(n / 10)] + ' '; n %= 10; }
  if (n > 0) s += ONES[n] + ' ';
  return s;
}
function amountToWords(amount, currency, prefix) {
  const PFX = prefix || 'SAY TOTAL';
  const v = Math.round((Number(amount) || 0) * 100) / 100;
  const int = Math.floor(v);
  const dec = Math.round((v - int) * 100);
  const cw = CUR_WORD[currency] || { sg: currency, pl: currency + 'S', prefix: false };
  if (int === 0 && dec === 0) return `${PFX}: ${cw.prefix ? cw.sg + ' ZERO' : 'ZERO ' + cw.pl} ONLY`;
  let num = '';
  let n = int;
  const groups = [];
  while (n > 0) { groups.push(n % 1000); n = Math.floor(n / 1000); }
  const scales = ['', 'THOUSAND', 'MILLION', 'BILLION'];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i]) num += under1000(groups[i]) + scales[i] + ' ';
  }
  num = num.trim();
  let words = cw.prefix ? `${cw.sg} ${num}` : `${num} ${int === 1 ? cw.sg : cw.pl}`;
  if (dec > 0) words += ` AND ${dec}/100`;
  return `${PFX}: ${words.trim()} ONLY`;
}

/* ---------- 样式池 ---------- */
/* 字体索引 -> 区块键（用于分块字体） */
const FONT_SLOT_KEYS = ['', 'title', 'website', 'address', 'to', 'no', 'head',
  'terms', 'remark', 'total', 'bankTitle', 'item', 'remark', 'bank', 'say', 'total'];
function makeStyles(fontName, sizeOpt, fontOpt) {
  const fn = fontName || 'Arial';
  const FO = fontOpt || {};
  const SZ = Object.assign({}, PI_DEFAULT_SIZES, sizeOpt || {});
  // 每个字体槽可单独指定字体，未指定则用全局字体
  const f = (slot, sz, extra) => {
    const name = FO[FONT_SLOT_KEYS[slot]] || fn;
    return `<font>${extra || ''}<sz val="${sz}"/><name val="${xesc(name)}"/></font>`;
  };
  const fonts = [
    f(0, 11),                 // 0 默认
    f(1, SZ.title),           // 1 公司名/单据标题
    f(2, SZ.website, '<u/>'), // 2 网址
    f(3, SZ.address),         // 3 地址
    f(4, SZ.to),              // 4 To:
    f(5, SZ.no, '<b/>'),      // 5 NO/DATE
    f(6, SZ.head),            // 6 表头
    f(7, SZ.terms),           // 7 条款
    f(8, SZ.remark, '<b/><u/>'), // 8 Remark: 标签
    f(9, SZ.total, '<b/>'),   // 9 合计金额（粗体）
    f(10, SZ.bankTitle, '<b/>'),// 10 Bank Information
    f(11, SZ.item),           // 11 明细
    f(12, SZ.remark),         // 12 Remark 文本
    f(13, SZ.bank),           // 13 银行字段
    f(14, SZ.say),            // 14 大写金额
    f(15, SZ.total),          // 15 合计标签/数量（非粗体）
  ];
  const bThin = '<left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom>';
  const borders = [
    '<border><left/><right/><top/><bottom/></border>',                                                     // 0 无
    `<border>${bThin}</border>`,                                                                           // 1 全框
    '<border><left style="thin"><color auto="1"/></left><right/><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom></border>', // 2 缺右
    '<border><left/><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom></border>', // 3 缺左
    '<border><left/><right/><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom></border>',   // 4 上下
    '<border><left style="thin"><color auto="1"/></left><right/><top/><bottom/></border>',                  // 5 左
    '<border><left/><right style="thin"><color auto="1"/></right><top/><bottom/></border>',                 // 6 右
    '<border><left/><right/><top/><bottom style="thin"><color auto="1"/></bottom></border>',                // 7 底
    '<border><left style="thin"><color auto="1"/></left><right/><top/><bottom style="thin"><color auto="1"/></bottom></border>',  // 8 左底
    '<border><left/><right style="thin"><color auto="1"/></right><top/><bottom style="thin"><color auto="1"/></bottom></border>', // 9 右底
  ];
  const xfs = [];
  /* 占位：Excel 会把 s="0" 当成默认样式（不读 cellXfs[0]），所以让 0 号留空不用 */
  xfs.push({ fontId: 0, borderId: 0, numFmtId: 0, h: null, wrap: false, fillId: 0 });
  const map = {};
  function S(fontId, borderId, numFmtId, h, wrap, fillId) {
    const key = [fontId, borderId, numFmtId, h || '', wrap ? 1 : 0, fillId || 0].join('|');
    if (map[key] != null) return map[key];
    const id = xfs.length;
    xfs.push({ fontId, borderId, numFmtId, h, wrap, fillId: fillId || 0 });
    map[key] = id; return id;
  }
  function xml() {
    const xfXml = xfs.map(x =>
      `<xf numFmtId="${x.numFmtId}" fontId="${x.fontId}" fillId="${x.fillId}" borderId="${x.borderId}" xfId="0"` +
      (x.numFmtId > 0 ? ' applyNumberFormat="1"' : '') + ' applyFont="1" applyBorder="1" applyAlignment="1"' +
      (x.fillId ? ' applyFill="1"' : '') + '>' +
      `<alignment${x.h ? ` horizontal="${x.h}"` : ''} vertical="center"${x.wrap ? ' wrapText="1"' : ''}/></xf>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/><bgColor auto="1"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor auto="1"/></patternFill></fill></fills>
<borders count="${borders.length}">${borders.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfXml}</cellXfs>
</styleSheet>`;
  }
  return { S, xml };
}

/* ---------- 主生成 ---------- */
async function buildPiXlsx(pi, company, bank, fontName, alignOpt, sizeOpt, fontOpt, textOpt) {
  const A = Object.assign({}, PI_DEFAULT_ALIGN, alignOpt || {});
  const SZ = Object.assign({}, PI_DEFAULT_SIZES, sizeOpt || {});
  const T = Object.assign({}, PI_DEFAULT_TEXTS, textOpt || {});
  const isNumCol = k => (k === 'no' || k === 'qty' || k === 'price' || k === 'amount');
  const sty = makeStyles(fontName, SZ, fontOpt);
  const cols = piColumns(pi, T);
  const last = cols.length - 1;
  const iQ = colIdxOf(cols, 'qty'), iP = colIdxOf(cols, 'price'), iA = colIdxOf(cols, 'amount');
  const cur = pi.currency || 'USD';

  const sTitle = sty.S(1, 1, 0, A.company, true);
  const sUrl = sty.S(2, 1, 0, A.website, true);
  const sAddr = sty.S(3, 1, 0, A.address, true);
  const sDoc = sty.S(1, 1, 0, A.doc);
  const sTo = sty.S(4, 1, 0, A.to, true);
  const sNoL = sty.S(5, 5, 0, A.no);
  const sNoM = sty.S(5, 0, 0, A.no);
  const sDateM = sty.S(5, 0, 0, A.date);
  const sDateR = sty.S(5, 6, 0, A.date);
  const sHead = sty.S(6, 1, 0, A.head, true);
  const sHeadL = sty.S(6, 1, 0, A.head, true);
  const sItemC = sty.S(11, 1, 0, A.itemNum);
  const sItemTxt = sty.S(11, 1, 0, A.itemText, true);
  const sItemQty = sty.S(11, 1, 1, A.itemNum);
  const sItemMoney = sty.S(11, 1, 164, A.itemNum);
  const sRemarkL = sty.S(12, 2, 0, A.remark, true);
  const sRemarkR = sty.S(12, 3, 0, A.remark, true);
  const sMidTB = sty.S(15, 4, 0, A.totalLabel);
  const sTotalQty = sty.S(15, 1, 1, A.totalValue);
  const sTotalAmt = sty.S(9, 1, 164, A.totalValue);
  const sTotalLbl = sty.S(15, 1, 0, A.totalLabel);
  const sLeftTB = sty.S(15, 0, 0, A.totalLabel);
  const sTermLbl = sty.S(8, 0, 0, A.terms);
  const sTerm = sty.S(7, 0, 0, A.terms, true);
  const sBankTitle = sty.S(10, 0, 0, A.bankTitle);
  const sBankLbl = sty.S(13, 0, 0, A.bankLabel, true);
  const sBankVal = sty.S(13, 0, 0, A.bankValue, true);
  const sBotL = sty.S(13, 8, 0, 'left');
  const sBotM = sty.S(13, 7, 0, 'left');
  const sBotR = sty.S(13, 9, 0, 'left');
  const sSay = sty.S(14, 1, 0, A.say, true);

  const rows = [];
  const merges = [];
  function row(r, ht, cells) { rows.push({ r, ht, cells: cells || [] }); }
  function cellStr(c, v, s) { return { c, v: String(v), s, t: 'str' }; }
  function cellNum(c, v, s) { return { c, v: Number(v) || 0, s }; }
  function cellF(c, f, v, s) { return { c, f, v: Number(v) || 0, s }; }
  function cellBlank(c, s) { return { c, s }; }
  function fillRowCells(rObj, fromC, toC, s) { for (let c = fromC; c <= toC; c++) rObj.cells.push(cellBlank(c, s)); }

  const items = pi.items.length ? pi.items : [{ po: '', model: '', color: '', size: '', modelcode: '', qty: 0, price: 0 }];
  const n = items.length;
  const itemStart = 8;
  const itemEnd = itemStart + n - 1;
  const rRemark = itemEnd + 1;
  const taxOn = !!pi.taxOn;
  const rTaxPoint = rRemark + 1;
  const rTaxAmt = rRemark + 2;
  const rTotal = taxOn ? rRemark + 3 : rRemark + 1;
  const sayOn = !!pi.sayTotal;
  const rSay = rTotal + 1;
  const rTermStart = (sayOn ? rSay : rTotal) + 1;
  const terms = pi.terms || [];
  const rTermEnd = rTermStart + Math.max(terms.length, 1) - 1;
  const rGap = rTermEnd + 1;
  const rBankTitle = rGap + 1;
  const bankRows = (bank && bank.rows ? bank.rows : []).filter(x => x[0] || x[1]);
  const rBankStart = rBankTitle + 1;
  const rEnd = rBankStart + Math.max(bankRows.length, 1) - 1;
  const t = piTotalsLocal(pi, items);
  const docTitle = pi.docType === 'COMMERCIAL' ? T.docCommercial : T.docProforma;

  // R1-R5 抬头
  row(1, 30.75); fillRowCells(rows[0], 0, last, sTitle); rows[0].cells[0] = cellStr(0, company.name, sTitle); merges.push(`A1:${colL(last)}1`);
  row(2, 13.5); fillRowCells(rows[1], 0, last, sUrl); rows[1].cells[0] = cellStr(0, company.website, sUrl); merges.push(`A2:${colL(last)}2`);
  row(3, 14.25); fillRowCells(rows[2], 0, last, sAddr); rows[2].cells[0] = cellStr(0, company.address, sAddr); merges.push(`A3:${colL(last)}3`);
  row(4, 33.75); fillRowCells(rows[3], 0, last, sDoc); rows[3].cells[0] = cellStr(0, docTitle, sDoc); merges.push(`A4:${colL(last)}4`);
  row(5, 36); fillRowCells(rows[4], 0, last, sTo); rows[4].cells[0] = cellStr(0, T.to + ' ' + (pi.customer || ''), sTo); merges.push(`A5:${colL(last)}5`);

  // R6 NO / DATE
  {
    const r = { r: 6, ht: 19.5, cells: [] };
    const noSpan = Math.max(cols.length - 4, 1);
    r.cells.push(cellStr(0, T.no + ' ' + (pi.no || ''), sNoL));
    for (let c = 1; c < noSpan; c++) r.cells.push(cellBlank(c, sNoM));
    r.cells.push(cellStr(noSpan + 1, T.date + ' ' + (pi.date || ''), sDateM));
    for (let c = noSpan + 2; c < last; c++) r.cells.push(cellBlank(c, sDateM));
    r.cells.push(cellBlank(last, sDateR));
    rows.push(r);
    merges.push(`A6:${colL(noSpan)}6`, `${colL(noSpan + 1)}6:${colL(last)}6`);
  }

  // R7 表头
  {
    const r = { r: 7, ht: 34.5, cells: [] };
    cols.forEach((c, i) => {
      let title = c.title;
      if (c.key === 'price') title = `${T.colPrice}\n(${cur})`;
      if (c.key === 'amount') title = `${T.colAmount}\n(${cur})`;
      r.cells.push(cellStr(i, title, sHead));
    });
    rows.push(r);
  }

  // 明细行
  items.forEach((it, idx) => {
    const r = { r: itemStart + idx, ht: 32, cells: [] };
    const amt = (Number(it.qty) || 0) * (Number(it.price) || 0);
    cols.forEach((c, i) => {
      if (c.key === 'no') r.cells.push(cellNum(i, idx + 1, sItemC));
      else if (c.key === 'qty') r.cells.push(cellNum(i, Number(it.qty) || 0, sItemQty));
      else if (c.key === 'price') r.cells.push(cellNum(i, Number(it.price) || 0, sItemMoney));
      else if (c.key === 'amount') r.cells.push(cellF(i, `${colL(iQ)}${r.r}*${colL(iP)}${r.r}`, amt, sItemMoney));
      else r.cells.push(cellStr(i, it[c.key] || '', sItemTxt));
    });
    rows.push(r);
  });

  // Remark + total 行
  {
    const r = { r: rRemark, ht: 25, cells: [] };
    const remarkText = (pi.remarkOn && pi.remark) ? T.remark + ' ' + pi.remark : '';
    const remarkEnd = Math.max(iQ - 3, 0);
    r.cells.push(cellStr(0, remarkText, sRemarkL));
    for (let c = 1; c <= remarkEnd; c++) r.cells.push(cellBlank(c, c === remarkEnd ? sRemarkR : sRemarkL));
    r.cells.push(cellBlank(iQ - 2, sMidTB));
    r.cells.push(cellStr(iQ - 1, T.subtotal, sMidTB));
    r.cells.push(cellF(iQ, `SUM(${colL(iQ)}${itemStart}:${colL(iQ)}${itemEnd})`, t.qty, sTotalQty));
    r.cells.push(cellBlank(iQ + 1, sHead));
    r.cells.push(cellF(iA, `SUM(${colL(iA)}${itemStart}:${colL(iA)}${itemEnd})`, t.amount, sTotalAmt));
    rows.push(r);
    merges.push(`A${rRemark}:${colL(remarkEnd)}${rRemark}`);
  }

  // Tax point / Tax amount / Total / SAY 行
  {
    if (taxOn) {
      const rp = { r: rTaxPoint, ht: 17.25, cells: [] };
      for (let c = 0; c < iA - 1; c++) rp.cells.push(cellBlank(c, c === 0 ? sty.S(6, 5, 0, 'left') : sLeftTB));
      rp.cells.push(cellStr(iA - 1, T.taxPoint, sTotalLbl));
      rp.cells.push(cellNum(iA, (Number(pi.taxPoint) || 0) / 100, sty.S(15, 1, 10, A.totalValue)));
      rows.push(rp);

      const ra = { r: rTaxAmt, ht: 17.25, cells: [] };
      for (let c = 0; c < iA - 1; c++) ra.cells.push(cellBlank(c, c === 0 ? sty.S(6, 5, 0, 'left') : sLeftTB));
      ra.cells.push(cellStr(iA - 1, T.taxAmount, sTotalLbl));
      ra.cells.push(cellF(iA, `${colL(iA)}${rRemark}*${colL(iA)}${rTaxPoint}`, t.tax, sTotalAmt));
      rows.push(ra);
    }
    const r = { r: rTotal, ht: 17.25, cells: [] };
    for (let c = 0; c < iA - 1; c++) r.cells.push(cellBlank(c, c === 0 ? sty.S(6, 5, 0, 'left') : sLeftTB));
    r.cells.push(cellStr(iA - 1, T.grandTotal, sTotalLbl));
    if (taxOn) r.cells.push(cellF(iA, `${colL(iA)}${rRemark}+${colL(iA)}${rTaxAmt}`, t.total, sTotalAmt));
    else r.cells.push(cellF(iA, `SUM(${colL(iA)}${rRemark}:${colL(iA)}${rRemark})`, t.total, sTotalAmt));
    rows.push(r);

    if (sayOn) {
      const rs = { r: rSay, ht: 20, cells: [] };
      rs.cells.push(cellStr(0, amountToWords(t.total, cur, T.say), sSay));
      for (let c = 1; c <= last; c++) rs.cells.push(cellBlank(c, sSay));
      rows.push(rs);
      merges.push(`A${rSay}:${colL(last)}${rSay}`);
    }
  }

  // 条款行
  const termList = terms.length ? terms : [''];
  termList.forEach((tm, i) => {
    const r = { r: rTermStart + i, ht: i === 0 ? 12 : 15.75, cells: [] };
    r.cells.push(cellBlank(0, sty.S(7, 0, 0, 'left')));
    if (i === 0) r.cells.push(cellStr(1, T.remark.replace(/[:：]\s*$/, '') + ':', sTermLbl)); else r.cells.push(cellBlank(1, sBankLbl));
    r.cells.push(cellStr(2, `${i + 1}. ${tm}`, sTerm));
    for (let c = 3; c <= last; c++) r.cells.push(cellBlank(c, c === last ? sty.S(7, 6, 0, 'left') : sLeftTB));
    rows.push(r);
  });

  // 空行
  { const r = { r: rGap, ht: 15.75, cells: [] }; for (let c = 0; c <= last; c++) r.cells.push(cellBlank(c, c === last ? sty.S(7, 6, 0, 'left') : sLeftTB)); rows.push(r); }

  // Bank Information 标题
  {
    const r = { r: rBankTitle, ht: 15.75, cells: [] };
    r.cells.push(cellBlank(0, sLeftTB));
    r.cells.push(cellStr(1, T.bankTitle, sBankTitle));
    for (let c = 2; c <= last; c++) r.cells.push(cellBlank(c, c === last ? sty.S(7, 6, 0, 'left') : sLeftTB));
    rows.push(r);
  }

  // 银行字段行（末行带底框）
  const bList = bankRows.length ? bankRows : [['', '']];
  bList.forEach((br, i) => {
    const r = { r: rBankStart + i, ht: 15.75, cells: [] };
    const lastRow = i === bList.length - 1;
    r.cells.push(cellBlank(0, lastRow ? sBotL : sLeftTB));
    r.cells.push(cellStr(1, br[0] ? br[0] + ':' : '', lastRow ? sBotM : sBankLbl));
    r.cells.push(cellStr(2, br[1] || '', lastRow ? sBotM : sBankVal));
    for (let c = 3; c <= last; c++) r.cells.push(cellBlank(c, lastRow ? (c === last ? sBotR : sBotM) : (c === last ? sty.S(7, 6, 0, 'left') : sLeftTB)));
    rows.push(r);
    if (last > 2) merges.push(`C${r.r}:${colL(last)}${r.r}`);
  });

  /* ---------- sheet XML ---------- */
  function cellXml(cell) {
    const ref = colL(cell.c) + cell.__row;
    let inner = '';
    if (cell.t === 'str') inner = `<is><t xml:space="preserve">${xesc(cell.v)}</t></is>`;
    else if (cell.f != null) inner = `<f>${xesc(cell.f)}</f><v>${cell.v}</v>`;
    else if (cell.v != null) inner = `<v>${cell.v}</v>`;
    const tAttr = cell.t === 'str' ? ' t="inlineStr"' : '';
    if (!inner) return `<c r="${ref}" s="${cell.s}"/>`;
    return `<c r="${ref}" s="${cell.s}"${tAttr}>${inner}</c>`;
  }
  const rowsXml = rows.map(r => {
    r.cells.forEach(c => c.__row = r.r);
    r.cells.sort((a, b) => a.c - b.c);
    return `<row r="${r.r}"${r.ht ? ` ht="${r.ht}" customHeight="1"` : ''}>${r.cells.map(cellXml).join('')}</row>`;
  }).join('');
  const colWidths = cols.map(c => c.width);
  const colsXml = '<cols>' + colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + `<col min="${colWidths.length + 1}" max="16384" width="9"/>` + '</cols>';
  const mergeXml = merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';

  const hasStamp = !!company.__stampB64;
  const drawingRef = hasStamp ? '<drawing r:id="rId1"/>' : '';

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${colL(last)}${rEnd}"/>
<sheetViews><sheetView workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15.75"/>
${colsXml}
<sheetData>${rowsXml}</sheetData>
${mergeXml}
<pageMargins left="0.25" right="0.25" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" scale="${cols.length > 9 ? 72 : 78}" orientation="portrait"/>
${drawingRef}
</worksheet>`;

  /* ---------- 打包 ---------- */
  const zip = new JSZip();
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${hasStamp ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ''}
</Types>`;
  zip.file('[Content_Types].xml', types);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="PI" sheetId="1" r:id="rId1"/></sheets>
</workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  zip.file('xl/styles.xml', sty.xml());
  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  if (hasStamp) {
    zip.file('xl/worksheets/_rels/sheet1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`);
    const fromRow = Math.max(rTermStart + 1, 8);
    const toRow = rBankTitle + 1;
    zip.file('xl/drawings/drawing1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:twoCellAnchor editAs="oneCell">
<xdr:from><xdr:col>${Math.max(cols.length - 3, 4)}</xdr:col><xdr:colOff>209550</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>161925</xdr:rowOff></xdr:from>
<xdr:to><xdr:col>${cols.length - 1}</xdr:col><xdr:colOff>481968</xdr:colOff><xdr:row>${toRow}</xdr:row><xdr:rowOff>39626</xdr:rowOff></xdr:to>
<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="stamp"/><xdr:cNvPicPr/></xdr:nvPicPr>
<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
</xdr:pic><xdr:clientData/></xdr:twoCellAnchor>
</xdr:wsDr>`);
    zip.file('xl/drawings/_rels/drawing1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`);
    zip.file('xl/media/image1.png', company.__stampB64, { base64: true });
  }

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const cust = String(pi.customer || '').replace(/[\\/:*?"<>|]/g, '').trim();
  const prefix = pi.docType === 'COMMERCIAL' ? 'CI' : 'PI';
  return { blob, filename: `${prefix}${pi.no || ''}${cust ? '.' + cust : ''}.xlsx` };
}

function piTotalsLocal(pi, items) {
  let q = 0, a = 0;
  items.forEach(it => { q += Number(it.qty) || 0; a += (Number(it.qty) || 0) * (Number(it.price) || 0); });
  const tax = pi.taxOn ? a * (Number(pi.taxPoint) || 0) / 100 : 0;
  return { qty: q, amount: a, tax, total: a + tax };
}

/* ============================================================
   Packing List 导出
   参考模板：PL 202609091000.xlsx（14 列，Per Carton + Total 两段）
   ============================================================ */
function plCbmOf(meas) {
  // "52*41*61.5" -> 0.1311 m³/箱，支持 * × x X 分隔
  const m = String(meas || '').match(/(\d+(?:\.\d+)?)\s*[*×xX]\s*(\d+(?:\.\d+)?)\s*[*×xX]\s*(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  return (Number(m[1]) * Number(m[2]) * Number(m[3])) / 1000000;
}

function makePlStyles(fontName) {
  const fn = xesc(fontName || 'Arial');
  const f = (sz, extra) => `<font>${extra || ''}<sz val="${sz}"/><name val="${fn}"/></font>`;
  const fonts = [
    f(10), f(16, '<b/>'), f(8), f(18, '<b/>'), f(9), f(9.5),
    f(9, '<b/>'), f(9), f(9.5, '<b/>'), f(10, '<b/>'),
  ];
  const B = {
    none: '<border><left/><right/><top/><bottom/></border>',
    all: '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom></border>',
    top: '<border><left/><right/><top style="thin"><color auto="1"/></top><bottom/></border>',
    bottom: '<border><left/><right/><top/><bottom style="thin"><color auto="1"/></bottom></border>',
  };
  const borders = [B.none, B.all, B.top, B.bottom];
  const xfs = [{ fontId: 0, borderId: 0, h: null, wrap: false, fillId: 0, numFmtId: 0 }];
  const map = {};
  function S(fontId, borderId, h, wrap, fillId, numFmtId) {
    const key = [fontId, borderId, h, wrap ? 1 : 0, fillId, numFmtId].join('|');
    if (map[key] != null) return map[key];
    const id = xfs.length;
    xfs.push({ fontId, borderId: borderId || 0, h, wrap, fillId: fillId || 0, numFmtId: numFmtId || 0 });
    map[key] = id; return id;
  }
  function xml() {
    const body = xfs.map(x =>
      `<xf numFmtId="${x.numFmtId}" fontId="${x.fontId}" fillId="${x.fillId}" borderId="${x.borderId}" xfId="0"` +
      (x.numFmtId ? ' applyNumberFormat="1"' : '') +
      ' applyFont="1"' + (x.fillId ? ' applyFill="1"' : '') + ' applyBorder="1" applyAlignment="1">' +
      `<alignment${x.h ? ` horizontal="${x.h}"` : ''} vertical="center"${x.wrap ? ' wrapText="1"' : ''}/></xf>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.000"/></numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/><bgColor auto="1"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor auto="1"/></patternFill></fill></fills>
<borders count="${borders.length}">${borders.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${body}</cellXfs>
</styleSheet>`;
  }
  return { S, xml };
}

const r3 = v => Math.round((Number(v) || 0) * 1000) / 1000;
/* 从 base64 图片读取类型与像素尺寸（用于 PL 抬头 logo 等比缩放与居中） */
function imgMetaOf(b64) {
  let head = '';
  try { head = atob(String(b64 || '').slice(0, 320)); } catch (e) { return null; }
  if (head.length < 24) return null;
  if (head.slice(1, 4) === 'PNG') {
    const w = ((head.charCodeAt(16) << 24) | (head.charCodeAt(17) << 16) | (head.charCodeAt(18) << 8) | head.charCodeAt(19)) >>> 0;
    const h = ((head.charCodeAt(20) << 24) | (head.charCodeAt(21) << 16) | (head.charCodeAt(22) << 8) | head.charCodeAt(23)) >>> 0;
    return { ext: 'png', ct: 'image/png', w: w || 0, h: h || 0 };
  }
  if (head.charCodeAt(0) === 0xff && head.charCodeAt(1) === 0xd8) return { ext: 'jpeg', ct: 'image/jpeg', w: 0, h: 0 };
  if (head.slice(0, 4) === 'GIF8') return { ext: 'gif', ct: 'image/gif', w: 0, h: 0 };
  return null;
}

const PL_WIDTHS = [12, 36, 24, 15, 16, 11, 11.5, 11.5, 11.5, 16, 3, 12.5, 12.5, 16];
/* 列宽（字符单位）换算像素：与 Excel 96dpi 下的实际列宽基本一致，用于图片居中计算 */
const plColPx = w => Math.round(w * 7) + 5;
const EMU_PER_PX = 9525;

async function buildPlXlsx(pi, company, fontName, textOpt) {
  const T = Object.assign({}, PI_DEFAULT_TEXTS, textOpt || {});
  const sty = makePlStyles(fontName);
  const items = (pi.items || []).filter(it => (String(it.model || '').trim() || String(it.po || '').trim() || Number(it.qty)));
  const rows0 = items.length ? items : [{ po: '', model: '', color: '', modelcode: '', qty: 0 }];

  const sCo = sty.S(1, 0, 'center');
  const sAddr = sty.S(2, 0, 'center', true);
  const sDoc = sty.S(3, 0, 'center');
  const sLbl = sty.S(4, 0, 'left');
  const sVal = sty.S(5, 0, 'left', true);
  const sHead = sty.S(6, 1, 'center', true, 2);
  const sSubHead = sty.S(6, 0, 'center', true, 2);
  const sCell = sty.S(7, 1, 'left', true);
  const sCellC = sty.S(7, 1, 'center', true);
  const sNum = sty.S(7, 1, 'center', false, 0, 164);
  const sNum3 = sty.S(7, 1, 'center', false, 0, 165);
  const sTotal = sty.S(8, 1, 'center', false, 3);
  const sInv = sty.S(9, 2, 'left', false, 2);

  const rows = []; const merges = [];
  let rx = 0;
  /* 行游标：每调用一次自动换下一行，避免硬编码行号错位 */
  function row(ht) { rx++; const r = { r: rx, ht, cells: [] }; rows.push(r); return r; }
  function cs(c, v, s) { return { c, v: String(v == null ? '' : v), s, t: 'str' }; }
  function cn(c, v, s) { return { c, v: Number(v) || 0, s }; }
  function cf(c, f, v, s) { return { c, f, v: Number(v) || 0, s }; }
  function cb(c, s) { return { c, s }; }
  function blanks(rObj, from, to, s) { for (let c = from; c <= to; c++) rObj.cells.push(cb(c, s)); }

  const totCtns = rows0.reduce((a, it) => a + (Number(it.ctns) || 0), 0);
  const totQty = rows0.reduce((a, it) => a + (Number(it.qty) || 0), 0);
  const totNw = rows0.reduce((a, it) => a + (Number(it.ctns) || 0) * (Number(it.nw) || 0), 0);
  const totGw = rows0.reduce((a, it) => a + (Number(it.ctns) || 0) * (Number(it.gw) || 0), 0);
  const totCbm = rows0.reduce((a, it) => a + (Number(it.ctns) || 0) * plCbmOf(it.meas), 0);

  const cust = (state.customers || []).find(c => (c.name || '').trim() === String(pi.customer || '').trim()) || {};
  const contact = pi.plContact || cust.contact || '';
  const tel = pi.plTel || cust.phone || '';
  const addr = pi.plAddress || cust.address || '';
  const shipTo = pi.plShipTo || cust.shipTo || addr;
  const dest = pi.plDestination || cust.country || '';
  const hs = pi.plHsCode || cust.hsCode || '';
  const origin = pi.plOrigin || 'China';
  const cno = pi.plCno || ('1 / ' + (totCtns || rows0.length));

  /* ---------- 抬头：公司名（居中）→ 地址 → 单据名（PL 不放印章图片） ---------- */
  {
    const r = row(32);
    blanks(r, 0, 13, sCo);
    r.cells[0] = cs(0, company.name || '', sCo);
    merges.push(`A${r.r}:N${r.r}`);
  }
  {
    const r = row(18);
    blanks(r, 0, 13, sAddr);
    r.cells[0] = cs(0, company.address || '', sAddr);
    merges.push(`A${r.r}:N${r.r}`);
  }
  {
    const r = row(40);
    blanks(r, 0, 13, sDoc);
    r.cells[0] = cs(0, 'PACKING LIST', sDoc);
    merges.push(`A${r.r}:N${r.r}`);
  }
  row(8);                                             // 空白

  /* ---------- 客户 / 单号区 ---------- */
  function infoRow(ht, lbl, val, rLbl, rVal) {
    const r = row(ht);
    r.cells.push(cs(0, lbl, sLbl), cb(1, sLbl), cs(2, val, sVal));
    blanks(r, 3, 7, sVal);
    if (rLbl === undefined) {
      blanks(r, 8, 13, sVal);
      merges.push(`A${r.r}:B${r.r}`, `C${r.r}:H${r.r}`);
    } else {
      r.cells.push(cs(9, rLbl, sLbl), cb(10, sLbl), cs(11, rVal, sVal));
      blanks(r, 12, 13, sVal);
      merges.push(`A${r.r}:B${r.r}`, `C${r.r}:H${r.r}`, `J${r.r}:K${r.r}`, `L${r.r}:N${r.r}`);
    }
    return r;
  }
  infoRow(24, 'To / Company:', pi.customer || '', 'Invoice number:', pi.no || '');
  infoRow(24, 'Contact:', contact, 'Date:', pi.date || '');

  /* Address / HS CODE：左右各占两行，地址不会被压成一行 */
  const rA1 = row(22);
  rA1.cells.push(cs(0, 'Address:', sLbl), cb(1, sLbl), cs(2, addr, sVal));
  blanks(rA1, 3, 7, sVal);
  rA1.cells.push(cs(9, 'HS CODE:', sLbl), cb(10, sLbl), cs(11, hs, sVal));
  blanks(rA1, 12, 13, sVal);
  const rA2 = row(22);
  blanks(rA2, 0, 7, sVal);
  rA2.cells.push(cs(9, 'Country of origin:', sLbl), cb(10, sLbl), cs(11, origin, sVal));
  blanks(rA2, 12, 13, sVal);
  merges.push(`A${rA1.r}:B${rA2.r}`, `C${rA1.r}:H${rA2.r}`,
    `J${rA1.r}:K${rA1.r}`, `L${rA1.r}:N${rA1.r}`, `J${rA2.r}:K${rA2.r}`, `L${rA2.r}:N${rA2.r}`);

  infoRow(24, 'TEL:', tel);
  infoRow(24, 'Country of Destination:', dest);

  row(12);                                            // 留白

  infoRow(24, 'C/NO.:', cno);

  /* SHIP TO：两行高 */
  const rS1 = row(22);
  rS1.cells.push(cs(0, 'SHIP TO:', sLbl), cb(1, sLbl), cs(2, shipTo, sVal));
  blanks(rS1, 3, 7, sVal);
  blanks(rS1, 8, 13, sVal);
  const rS2 = row(22);
  blanks(rS2, 0, 13, sVal);
  merges.push(`A${rS1.r}:B${rS2.r}`, `C${rS1.r}:H${rS2.r}`);

  row(6);

  {
    const r = row(24);
    blanks(r, 0, 13, sInv);
    r.cells[0] = cs(0, 'INVOICE NO.:  ' + (pi.no || ''), sInv);
    merges.push(`A${r.r}:N${r.r}`);
  }

  /* ---------- 表头两段 ---------- */
  const rSubHead = rx + 1;
  {
    const r = row(24);
    blanks(r, 0, 4, sSubHead);
    r.cells.push(cs(5, 'Per Carton', sSubHead));
    blanks(r, 6, 9, sSubHead);
    r.cells.push(cs(10, '', sSubHead));
    r.cells.push(cs(11, 'Total', sSubHead));
    blanks(r, 12, 13, sSubHead);
    merges.push(`F${r.r}:J${r.r}`, `L${r.r}:N${r.r}`);
  }

  const HEAD = ['CTN', 'P/N', 'Material Code', 'Color', 'PO', 'CTNS', "Q'ty",
    'N.W(KG)', 'G.W(KG)', 'Meas.(CM)', '', 'N.W(KG)', 'G.W(KG)', 'Meas.(CBM)'];
  const rColHead = rx + 1;
  {
    const r = row(34);
    HEAD.forEach((h, i) => r.cells.push(cs(i, h, sHead)));
  }

  /* ---------- 明细 ---------- */
  const itemStart = rx + 1;
  rows0.forEach((it, idx) => {
    const ctns = Number(it.ctns) || 0;
    const nw = Number(it.nw) || 0;
    const gw = Number(it.gw) || 0;
    const cbm = plCbmOf(it.meas);
    const ctnNo = it.ctn || (it.ctns ? String(idx + 1) : '');
    const r = row(38);
    const rr = r.r;
    r.cells.push(cs(0, ctnNo, sCellC));
    r.cells.push(cs(1, it.model || '', sCell));
    r.cells.push(cs(2, it.modelcode || '', sCell));
    r.cells.push(cs(3, it.color || '', sCellC));
    r.cells.push(cs(4, it.po || '', sCell));
    r.cells.push(cn(5, ctns, sNum));
    r.cells.push(cn(6, Number(it.qty) || 0, sNum));
    r.cells.push(cn(7, nw, sNum));
    r.cells.push(cn(8, gw, sNum));
    r.cells.push(cs(9, it.meas || '', sCellC));
    r.cells.push(cb(10, sCell));
    r.cells.push(cf(11, `F${rr}*H${rr}`, r3(ctns * nw), sNum));
    r.cells.push(cf(12, `F${rr}*I${rr}`, r3(ctns * gw), sNum));
    r.cells.push(Number(it.cbm) ? cn(13, Number(it.cbm), sNum3) : cf(13, `F${rr}*${Math.round(cbm * 1e6) / 1e6}`, r3(ctns * cbm), sNum3));
  });

  const rT = rx;
  const itemEnd = itemStart + rows0.length - 1;
  row(6);

  const tr = row(30);
  tr.cells.push(cs(0, 'TOTAL', sTotal));
  blanks(tr, 1, 4, sTotal);
  tr.cells.push(cf(5, `SUM(F${itemStart}:F${itemEnd})`, totCtns, sTotal));
  tr.cells.push(cf(6, `SUM(G${itemStart}:G${itemEnd})`, totQty, sTotal));
  tr.cells.push(cb(7, sTotal), cb(8, sTotal), cb(9, sTotal), cb(10, sTotal));
  tr.cells.push(cf(11, `SUM(L${itemStart}:L${itemEnd})`, r3(totNw), sTotal));
  tr.cells.push(cf(12, `SUM(M${itemStart}:M${itemEnd})`, r3(totGw), sTotal));
  tr.cells.push(cf(13, `SUM(N${itemStart}:N${itemEnd})`, r3(totCbm), sTotal));
  merges.push(`A${tr.r}:E${tr.r}`);

  {
    const dr = row(24);
    blanks(dr, 11, 13, sLbl);
    dr.cells[dr.cells.length - 3] = cs(11, 'Date: ' + (pi.date || ''), sLbl);
    merges.push(`L${dr.r}:N${dr.r}`);
  }

  const rEnd = rx;

  function cellXml(cell) {
    const ref = colL(cell.c) + cell.__row;
    let inner = '';
    if (cell.t === 'str') inner = `<is><t xml:space="preserve">${xesc(cell.v)}</t></is>`;
    else if (cell.f != null) inner = `<f>${xesc(cell.f)}</f><v>${cell.v}</v>`;
    else if (cell.v != null) inner = `<v>${cell.v}</v>`;
    const tAttr = cell.t === 'str' ? ' t="inlineStr"' : '';
    if (!inner) return `<c r="${ref}" s="${cell.s}"/>`;
    return `<c r="${ref}" s="${cell.s}"${tAttr}>${inner}</c>`;
  }
  const rowsXml = rows.map(r => {
    r.cells.forEach(c => c.__row = r.r);
    r.cells.sort((a, b) => a.c - b.c);
    return `<row r="${r.r}"${r.ht ? ` ht="${r.ht}" customHeight="1"` : ''}>${r.cells.map(cellXml).join('')}</row>`;
  }).join('');

  const colsXml = '<cols>' + PL_WIDTHS.map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') +
    '<col min="15" max="16384" width="9"/></cols>';
  const mergeXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
    : '';

  /* 打印：A4 横向 + 缩放铺满 1 页宽，避免列被切到第 2 页 */
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:N${rEnd}"/>
<sheetViews><sheetView workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15.75"/>
${colsXml}
<sheetData>${rowsXml}</sheetData>
${mergeXml}
<pageMargins left="0.3" right="0.3" top="0.3" bottom="0.3" header="0.2" footer="0.2"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;

  /* ---------- 打包 ---------- */
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="PL" sheetId="1" r:id="rId1"/></sheets>
<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">PL!$${rSubHead}:$${rColHead}</definedName></definedNames>
</workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  zip.file('xl/styles.xml', sty.xml());
  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const custName = String(pi.customer || '').replace(/[\\/:*?"<>|]/g, '').trim();
  return { blob, filename: `PL${pi.no || ''}${custName ? '.' + custName : ''}.xlsx` };
}
