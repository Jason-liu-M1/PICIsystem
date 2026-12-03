# PICI System

**外贸 PI / CI 制单系统** —— 纯本地运行的网页版制单工具。填完直接导出带公式的 Excel 和可打印的 PDF，附客户库、历史存档、交货日历与桌面壁纸。

无需联网、无需数据库、无需安装依赖。

> 仓库内的公司、客户、银行、印章全部为**演示数据**，不对应任何真实企业。

![制单页](docs/preview-invoice.png)

![交货日历](docs/preview-calendar.png)

---

## 功能

| 模块 | 说明 |
|---|---|
| 制单 | PROFORMA INVOICE / COMMERCIAL INVOICE 一键切换；单号按 `yyyyMMddHHmm` 时间戳自动生成 |
| 明细 | 无限行；`Amount = QTY × Unit Price` 为**真公式**，Excel 里改数量自动重算 |
| 列配置 | Color / Size / Modelcode 列可开关，关列后合计与公式列位自动跟随 |
| 金额 | 多币种（USD / RMB）、金额大写 SAY TOTAL、可选含税（税点可改，税额与含税总额自动计算） |
| 条款 | 交期支持「按天数」或「按具体日期」两种模式，条款第二条自动同步 |
| 抬头 | 多公司抬头切换，各自独立地址与印章 |
| 银行 | 美金账 / 内地公账 / 内地私账，三套账户随时切换，内容可编辑 |
| 客户库 | 客户联系信息 + 每个客户的制单模板（币种、条款、税点、银行）一键套用 |
| 存档 | 历史单据检索（新增 **PO 号** 列，一眼看到客户 PO）、复制、删除；覆盖保存自动备份，支持「撤回保存」 |
| 日历 | 月视图显示每单交货日（客户 / PO / 单号），点击直接跳转该单；未完成的备忘也显示在对应日期 |
| 备忘录 | 随手记待办，可设提醒日期、勾选完成、搜索与筛选；带日期的备忘同步进日历，也会出现在桌面壁纸的「待办备忘」区块 |
| Packing List | 导出装箱单：客户出货习惯自动带出、整段粘贴自动识别表头、行末「↓」沿用上一行、批量填箱规；A4 横向单页打印，翻页自动重复表头 |
| 壁纸 | Windows 下一键把当月交货日历设为桌面壁纸，可按天自动刷新 |
| 版式 | 对齐、字号、分块字体、固定文案都可在设置页可视化调整，预览与导出实时同步 |

## 快速开始

**最简单**：双击 `index.html`，浏览器打开即可制单、导出。

**功能最全**（推荐，需要 Python 3）：双击 `start.bat`

```
后台启动本地服务 127.0.0.1:8899 → 打开页面
额外能力：一键设桌面壁纸、Excel 自动保存到指定文件夹
```

也可以手动起服务：

```bash
python server.py 8899
# 然后访问 http://127.0.0.1:8899
```

详细操作见 [使用说明.txt](使用说明.txt)，换电脑 / 多台电脑使用见 [换电脑怎么用.txt](换电脑怎么用.txt)。

## 目录结构

```
PICIsystem/
├─ index.html        页面结构（制单 / 历史 / 客户 / 统计 / 日历 / 设置）
├─ app.js            前端主逻辑：渲染、计算、存档、日历、壁纸绘制
├─ styles.css        样式与 A4 打印样式
├─ xlsx.js           Excel 生成器（手写 OOXML，保留公式 / 字体 / 合并 / 印章）
├─ server.py         本地服务：静态托管 + 写数据快照 + 设置系统壁纸
├─ launch.pyw        启动器：探测服务 → 无则拉起 → 打开页面
├─ daily.py          每日自动刷新壁纸（可挂 Windows 计划任务）
├─ start.bat         Windows 一键启动
├─ pdf2png.ps1       把导出的 PDF 渲染成 PNG（开发时校验排版用）
├─ assets/
│  ├─ data.js        数据快照（换电脑时随文件夹带走）
│  ├─ logo.js        印章内联数据（离线可用）
│  ├─ logo.png       印章图片
│  └─ pi.ico         程序图标
├─ 换电脑怎么用.txt  换电脑 / 多台电脑的数据迁移说明
└─ vendor/           第三方库（JSZip 等）
```

## 技术说明

- **纯静态前端**：原生 HTML / CSS / JavaScript，无框架、无构建步骤。
- **Excel 导出**：`xlsx.js` 手写 OOXML 并用 JSZip 打包，因此公式、字体池、字号、对齐、合并单元格、列宽、印章图片都能精确控制，而不是把 HTML 表格硬转成 xlsx。
- **PDF 导出**：`window.print()` + A4 打印样式，输出矢量文字，不是截图。
- **数据存储**：默认 `localStorage`；`server.py` 提供 `POST /api/save-data` 把快照写进 `assets/data.js`，实现换电脑迁移与自动备份。
- **桌面壁纸**：浏览器画 canvas → 传 PNG 给本地服务 → 存到 `%LOCALAPPDATA%\PI-System\wallpaper.png` → 调 Windows API `SystemParametersInfoW` 设为壁纸。
- **每日自动刷新**：`daily.py` 由 Windows 计划任务 `PI-Wallpaper-Daily` 调用，进程内起一次性 HTTP 服务 + 无头 Edge 打开 `?wp=auto`，页面把画好的 PNG 回传，主进程落盘并设为壁纸；单次约 10 秒，带超时与看门狗，不依赖打开软件或服务常驻。运行记录见 `daily.log`。

## 演示数据

仓库自带 3 个虚构客户、4 张示例单据和一枚演示印章，方便直接看到完整效果。
正式使用前请到「设置」页把公司抬头与银行账户改成自己的，并在「客户」页删除演示客户。

## 测试

前端回归用例（需要 Playwright 与本机 Edge）：

```bash
node test-xlsx.js       # Excel 结构、公式、字体
node test-calendar.js   # 日历、PO 显示、撤回保存
node test-wallpaper.js  # 壁纸生成与接口
node test-sync.js       # 数据快照同步
node test-memo.js       # 备忘录：增删改、日期标签、筛选、日历联动
node test-pl-render.js  # Packing List 导出版式（生成 pl-current.xlsx 供检查）
```

## 兼容性

- 浏览器：Chrome / Edge 等 Chromium 内核浏览器
- 本地服务与壁纸功能：Windows + Python 3
- 其余功能（制单、导出、存档、日历查看）：任意现代浏览器，macOS / Linux 同样可用
