# 粉笔行测专注复盘 & 错题本（Edge / Chrome MV3 扩展）

面向公考行测备考场景打造的浏览器扩展：为粉笔行测解析页提供 **Shadow DOM 隔离三栏专注复盘工作台**，并内置完整的本地错题本、套题成绩追踪、艾宾浩斯间隔复习、**批量上传与 AI 视觉主动识别**，以及 **WebDAV 跨设备云端备份**。

---
<img width="1892" height="976" alt="image" src="https://github.com/user-attachments/assets/9f2a8740-934b-493d-a84b-334d1019d660" />

## 分支与 UI 版本说明

本仓库维护 3 个并行分支，功能保持同步，可根据视觉偏好自由切换或从 [Releases](https://github.com/Nova42x/fenbi-mistake-ext/releases) 直接下载解压版：

| 分支 | UI 设计体系 | 技术栈 | 最新标签 |
| --- | --- | --- | --- |
| **`feat/boardui-redesign`**（默认） | **BoardUI** | React 19 + Tailwind CSS v4 + React Aria + Remix Icons | `v2.4.0-boardui` |
| **`feat/shadcn-redesign`** | **shadcn/ui New York v4** | React 19 + Tailwind CSS v4 + Radix UI + Lucide Icons | `v2.4.0-shadcn` |
| **`main`** | 原版 Ant Design Pro 风格 | 零构建原生 JS / CSS | `v1.0.0-antd-pro` |

> 各分支共享同一本地 IndexedDB（`FenbiMistakeBookDB` v2）数据结构，切换分支或升级版本后，历史错题、截图、笔记与配置均完整保留。

---

## 核心功能一览

### 1. 粉笔解析页专注复盘工作台（Shadow DOM 隔离）
- 在 `https://spa.fenbi.com/*` 解析页自动注入无侵入式复盘工作台，支持深浅色 / 暖纸护眼模式与快捷键操作。
- **针对题型精细化布局**：
  - **资料分析（材料题）**：左侧全高固定展示材料与图表，中栏解析下方联动展示小题题干与选项，做题对数不反复上下翻页；
  - **其他模块（言语 / 判断 / 数量 / 常识 / 政治理论）**：左侧展示题干与选项，中栏展示全站正确率、用时、易错项与解析，右侧为交互式答题卡。
- 支持一键收藏单题或整卷错题同步至错题本。

### 2. 八大视图行测复盘中心
- **复盘总览**：待复习提醒、错题分布、掌握率与套题正确率趋势；
- **录入错题（单题 / 批量双模式）**：
  - **单题主动识别**：粘贴/拖拽截图自动调用多模态 Vision 模型提取题干、A–D 选项、答案、解析、模块与细考点；粘贴纯文本支持 0 毫秒离线自动拆分；
  - **批量上传与并发队列**：支持一次拖入/多选多张截图或连续 `Ctrl+V` 入队，支持多题文本离线切分、**2 路并发 AI 视觉识别**、行内快捷校对与一键批量入库；
- **错题本 / 套题成绩 / 今日复习 / 复盘周报 / 方法速查**：覆盖从刷题记录、错因画像、间隔复习到秒杀公式检索的完整闭环。

### 3. 多模型 AI 视觉接入（内置 Cloudflare Workers AI 预设）
- 内置 **Cloudflare Workers AI**（支持自定义 AI Gateway）、硅基流动 SiliconFlow、通义千问 DashScope、智谱清言 BigModel、Google Gemini、OpenAI 兼容接口与本地 Ollama 预设；
- 全部请求经由 MV3 Background Service Worker（`AI_FETCH`）代理发送，避免浏览器跨域 CORS 预检拦截；
- API Key 仅保存在本机浏览器 `localStorage`，直连你指定的服务商接口。

### 4. WebDAV 跨设备云端备份 & 本地归档
- 支持任意标准 WebDAV 服务（`hacdias/webdav`、Nginx / Caddy WebDAV、Alist、Nextcloud、坚果云等），经由 Service Worker（`WEBDAV_FETCH`）代理直连；
- 自动递归 `MKCOL` 创建远程目录，支持**时间戳历史快照模式**与**覆盖式 `latest.json` 单文件模式**；
- 内置云端历史列表管理：支持**智能合并恢复**（保留本地复盘笔记）、**覆盖恢复**（二次确认）与删除云端快照；
- 同时支持本地 JSON 全量导出/合并导入、Markdown 导出与错题纸张打印。

---

## 快速安装（无需构建）

1. 前往 [Releases](https://github.com/Nova42x/fenbi-mistake-ext/releases) 下载对应风格的发布包：
   - `fenbi-mistake-ext-v2.4.0-boardui.zip`（BoardUI 版）
   - `fenbi-mistake-ext-v2.4.0-shadcn.zip`（shadcn/ui 版）
2. 解压到本地任意固定目录；
3. 打开 Edge `edge://extensions/`（或 Chrome `chrome://extensions/`），开启「开发人员模式」；
4. 点击「加载解压缩的扩展」，选择解压后的目录即可使用。

---

## 从源码自行构建

`feat/boardui-redesign` 与 `feat/shadcn-redesign` 分支的完整 React 19 + Vite 7 + Tailwind CSS v4 TypeScript 源码均位于 `source/` 目录：

```bash
cd source
npm install
npm run build
```

> 默认 `vite.config.ts` 会将构建产物输出至上一级目录（即扩展根目录的 `assets/`、`content/`、`mistakes/`、`popup/`）。如需自定义输出路径，可调整 `source/vite.config.ts` 与 `source/vite.content.config.ts` 中的 `outDir`。
