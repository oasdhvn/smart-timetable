# 智能课表 · Smart Timetable

一个 AI 驱动的个人课程表 Web 应用。支持截图一键导入课表、自然语言提问，以及**让助手直接帮你改课表**。

![tech](https://img.shields.io/badge/React-18-61dafb) ![tech](https://img.shields.io/badge/TypeScript-5-3178c6) ![tech](https://img.shields.io/badge/Vite-5-646cff) ![license](https://img.shields.io/badge/license-MIT-green)

## 特性

- **AI 截图导入**：上传教务系统课表截图，视觉模型解析成结构化课程，预览、去重、冲突标记后批量入库
- **可执行 Agent**：说「把周三的高数挪到周五第三节」，助手调用工具生成变更预览，确认后才落库；另有查询、统计、找空档、查冲突等只读工具
- **单双周与周次区间**：每门课独立设置起始周、结束周、单/双周与跳过周，前几周与后几周可以完全不同
- **冲突检测**：新增、编辑、拖拽调课时校验时间重叠，冲突时点名冲突课程
- **拖拽改课**：课程块可直接拖动换时间，基于 Pointer Events + GPU 位移，全程不触发 React 重渲染
- **统计报表**：每日课时、课程时长占比、学期热力图、教室使用频率（全部手写 CSS/SVG，无图表库）
- **数据自由**：Excel 模板导入、Excel/CSV 导出、JSON 全量备份与恢复、课表长图分享
- **本地优先**：数据存在浏览器 localStorage，不需要服务器；API Key 只存本机

## 快速开始

```bash
npm install
npm run dev      # http://127.0.0.1:5178
npm run build    # 产物在 dist/
```

首次进入可点「先载入 7 门示例课程」快速预览效果。

## 配置 AI

在「助手 → API 设置」中填写：

| 项 | 说明 |
| --- | --- |
| 接口地址 | 固定 `https://api.deepseek.com` |
| API Key | DeepSeek 平台申请，仅保存在本机浏览器 |
| 对话模型 | `deepseek-flash`（支持图片）或 `deepseek-v4-pro` |
| 识图模型 | 固定 `deepseek-flash`，DeepSeek 仅该模型支持图像输入 |

请求体固定携带 `thinking: { type: 'disabled' }`，以获得更快的响应并让 `temperature` 生效。

## 技术栈

- **React 18 + TypeScript + Vite**，无 UI 框架、无图表库，组件与样式全部自研
- **zustand** 状态管理（persist 到 localStorage）
- **xlsx** 处理 Excel 导入导出，**html-to-image** 生成分享长图
- 毛玻璃视觉 + 弹性动效，兼容深色模式与 `prefers-reduced-motion`

## 目录结构

```
src/
├── lib/
│   ├── weeks.ts        周次展开、冲突判定、日期换算
│   ├── insight.ts      空档、连堂、统计口径
│   ├── tools.ts        Agent 工具注册表（12 个工具）
│   ├── excel.ts        导入导出
│   └── ai/             BYOK 配置、SSE 流式、工具调用循环、记忆
├── components/         布局、课表、图表、AI 相关组件
├── store/              zustand stores
└── pages/              课表 / 统计 / 助手 / 设置
```

## 设计说明

- **算在本地，说在模型**：课时统计、空档、冲突全部由本地算法算好再注入上下文，模型只负责组织语言，避免算术出错
- **写操作必须确认**：所有修改课表的工具都返回变更预览，用户确认后才执行
- **动画只播一次**：页面二次进入直接呈现结果，避免「重新加载」的错觉

## License

MIT
