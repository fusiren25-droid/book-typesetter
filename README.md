# 图书自动排版

把书稿（Word、PDF、EPUB、TXT、Markdown、HTML、ODT、RTF）自动排成书页，再导出 PDF。所有处理都在你自己的电脑上完成，书稿不会上传到任何地方。

## 主要功能

- 导入 Word、PDF、TXT、Markdown、EPUB、HTML、ODT、RTF，自动识别书名、作者、版权信息、原有目录
- 横排或竖排（竖排从右往左翻，适合繁体书）
- 版面、文字、版权页都能细调；可以把调好的版式存成“我的版式”
- 书稿可以全文改、按页码改、全书查找替换，还能自动检查标点、空格、简繁混用
- 四套成品风格（简约、文学、商业、古典）；Word 的脚注、尾注排在当页下面或每章末尾
- 简繁转换离线可用（词库来自 OpenCC，Apache-2.0）
- 导出 PDF（文字可搜索；手机阅读版体积小；可选印刷用的 3 毫米出血和裁切线）、封面展开图（含四款文字封面）、EPUB 电子书、Markdown、纯文本
- 备份工程文件（.btbook），换设备原样恢复

## 三种用法

### 一、下载后双击打开（最简单，可离线）

1. 在本页点绿色的 **Code** 按钮 → **Download ZIP**。
2. 解压，双击里面的 `index.html`，用 Chrome 或 Edge 打开即可。
3. 之后断网也能用：Word、PDF、EPUB 读取组件和思源宋体、思源黑体都已经放在文件夹里。

> 想放到桌面上：把解压后的整个文件夹放在任意位置，然后给 `index.html` 建一个桌面快捷方式（Windows：右键 → 发送到 → 桌面快捷方式；Mac：按住 Option + Command 把它拖到桌面）。

### 二、装成桌面应用（有窗口和图标，可离线）

1. 在仓库的 **Settings → Pages** 里，把 Source 设为 `main` 分支、根目录，保存。
2. 几分钟后会得到一个网址，用 Chrome 或 Edge 打开。
3. 地址栏右侧会出现“安装”图标（或在菜单里选“安装 图书自动排版”），点一下，桌面上就会出现一个红色“排”字图标。
4. 第一次打开后，断网也能使用。

### 三、直接在网上用

开启 GitHub Pages 后，手机、平板也能直接打开那个网址使用，不用登录任何账号。

## 离线时的区别

| 功能 | 离线 | 联网 |
|---|---|---|
| 导入 Word、PDF、EPUB、TXT 等 | ✓ | ✓ |
| 思源宋体、思源黑体（常用字约一万一千个） | ✓ | ✓ |
| 霞鹜文楷 | 用宋体代替 | ✓ |
| 简繁转换 | — | ✓ |
| 生成 PDF、导出书稿 | ✓ | ✓ |

离线时，常用字以外的生僻字会用电脑自带的字体显示。

## 文件说明

- `index.html`：排版工具本身
- `vendor/`：读取 PDF、EPUB、Word 用的组件（pdf.js、JSZip）
- `fonts/`：思源宋体、思源黑体常用字（SIL Open Font License）
- `sw.js`、`manifest.webmanifest`、`icon-*.png`：装成桌面应用和离线缓存用

## 授权

- 思源宋体 / 思源黑体（Noto Serif CJK / Noto Sans CJK）：SIL Open Font License 1.1
- pdf.js：Apache License 2.0
- JSZip：MIT License
