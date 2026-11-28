---
name: conference-schedule-scraper
description: 基于 Crawl4AI Schema 提取策略与网页采样快照，为任意医学学术会议官网自动分析 DOM 或后台接口样本并输出可复用的 JSON 提取 Schema，由外层执行引擎完成确定性全量抽取与会期完整性校验。
---

# 通用会议日程 Schema 自动构建技能（只读分析 · 零截断全量提取）

## 核心职责与边界

你处于无头自动化管道中，**严禁调用 Write / Edit / Bash / PowerShell 工具**（外层 Python 执行网关会自动将你输出的 Schema 落盘并运行 `schedule_schema_runner.py` 完成数百至上千条报告的确定性提取与完整性校验）。

你的唯一核心职责是：
1. 使用 **Read** 工具读取任务单 `workbench/agent_mailbox/inbox/schedule_task.json` 与网页预采样快照 `workbench/agent_mailbox/outbox/latest_sample_snapshot.json`；
2. 仔细观察快照中的真实 DOM 样本（`sample_items_html`、`dom_repeating_candidates`、`session_header_samples`）或拦截到的后台 JSON 接口样本（`intercepted_json_apis`）；
3. 若任务单中包含上一轮校验反馈 `previous_verification_feedback`，针对报错修正选择器；
4. 在最终回复末尾输出一个标准 ` ```json ... ``` ` 代码块，给出针对该网站平台的可复用提取 Schema！

---

## Schema 编写规范（三种标准模式选一）

### 模式 A：HTML / DOM 列表或表格型（`"mode": "crawl4ai_css"`）

当 `dom_analysis.time_range_occurrences >= 6` 且 `sample_items_html` 中能清晰看到单条报告的 HTML 结构（如 `<tr>`、`<li>`、`<div>`）时，优先使用此模式。

输出 JSON 结构示例（请根据 `sample_items_html` 中的**真实标签与列位置**编写，切勿照抄无关选择器）：

```json
{
  "schema_id": "平台或域名简短英文标识_如_cnconf",
  "domain_patterns": ["主域名特征_如_cnconf.com"],
  "mode": "crawl4ai_css",
  "entry_rule": {
    "auto_discover_schedule_link": true,
    "url_path_override": "",
    "render_js": false,
    "follow_date_links_selector": ""
  },
  "session_selector": "从 session_header_samples 中选出最能代表分论坛标题与日期的选择器，如 div.program-item-title div.left",
  "crawl4ai_schema": {
    "name": "ConferenceScheduleReports",
    "baseSelector": "单条报告行的CSS选择器，如 tbody > tr",
    "fields": [
      { "name": "sn", "selector": "td:nth-child(1)", "type": "text" },
      { "name": "time", "selector": "td:nth-child(2)", "type": "text" },
      { "name": "talk_type", "selector": "td:nth-child(3)", "type": "text" },
      { "name": "topic", "selector": "td:nth-child(4) p, td:nth-child(4)", "type": "text" },
      {
        "name": "speakers",
        "selector": "若一行内含子表(如 table.childTable tr)则填子表行选择器",
        "type": "nested_list",
        "fields": [
          { "name": "name", "selector": "td:nth-child(1) span, td:nth-child(1) a", "type": "text" },
          { "name": "hospital", "selector": "td:nth-child(2) span, td:nth-child(2)", "type": "text" }
        ]
      }
    ]
  }
}
```

**关键编写要点**：
- 若单条报告没有嵌套子表（讲者和单位直接是普通列或 `<span>`），无需写 `nested_list`，直接在 `fields` 里写 `{ "name": "speaker", "selector": "...", "type": "text" }` 和 `{ "name": "hospital", "selector": "...", "type": "text" }` 即可。
- 若 `visited_chain` 显示探针是通过某个固定全量路由（例如 `/msite/program/details/cn/?d=&h=&g=&r=`）拿到全会期多天数据的，可将该相对路径填入 `entry_rule.url_path_override`，以便同平台其他会议也能一键直达全量页；若不确定则留空 `""`，依赖 `auto_discover_schedule_link: true` 自动寻路。
- 若 `dom_analysis.dates_detected_in_dom` 只有 1 天，而会议 `expected_dates` 有多天，且 `navigation_clues.date_or_tab_links` 中有按天跳转的 `<a href="...">` 链接，请在 `entry_rule.follow_date_links_selector` 中填入日期链接的 CSS 选择器。

---

### 模式 B：SPA 动态 JSON 接口型（`"mode": "json_api"`）

当静态 DOM 无排期表，但 `intercepted_json_apis` 捕获到了包含专场/讲题数组的后台 JSON 接口时使用：

```json
{
  "schema_id": "spa_site_id",
  "domain_patterns": ["example.cn"],
  "mode": "json_api",
  "api_rule": {
    "method": "GET",
    "url_id_regex": "/(\\d+)[^\\d]*$",
    "url_template": "接口URL模板(可用 {id} 与 {page} 占位)",
    "pagination": { "param": "pageNo", "start": 1, "max_pages": 10 },
    "sessions_path": "data.dataList",
    "session_name_field": "session",
    "session_date_field": "date",
    "talks_path": "dataList",
    "fields": {
      "time": "startTime",
      "topic": "jiangtiCn",
      "speaker": "realName",
      "hospital": "companyCnStr",
      "splitter": "@#"
    }
  }
}
```

---

### 模式 C：官网尚未公布详细日程（Fallback）

仅当 `latest_sample_snapshot.json` 中既无排期 DOM、也无 JSON 接口、也无 `.pdf` 日程链接时，才允许使用 `WebSearch` / `WebFetch` 检索该会议已公开的分论坛框架，并输出：
```json
{
  "mode": "no_detailed_schedule_yet",
  "schedule_status": "部分获取分论坛 或 待日程发布",
  "topics": [{ "name": "已公开分论坛名称", "boardName": "领域", "summary": "简述", "sampleTalk": "" }],
  "speakers": [{ "name": "专家姓名", "hospital": "医院", "topic": "方向", "role": "全国学术带头人", "scoreLabel": "重点讲者" }]
}
```
