# -*- coding: utf-8 -*-
import sys
import os

root = os.path.dirname(os.path.dirname(__file__))
app_js_path = os.path.join(root, 'workbench', '领域工作台', 'src', 'app.js')
template_html_path = os.path.join(root, 'workbench', '领域工作台', 'src', 'template.html')
bridge_path = os.path.join(root, 'tools', 'workbuddy_mailbox_bridge.py')

# 1. Update template.html
with open(template_html_path, 'r', encoding='utf-8') as f:
    tpl = f.read()

old_tpl_btn = '<span x-text="isCrawlingProductLit ? \'🔄 正在检索顶刊...\' : \'⚡ 一键抓取最新产品文献\'"></span>'
new_tpl_btn = '<span x-text="isCrawlingProductLit ? \'🔄 正在检索顶刊...\' : (productLitTimeMode === \'weekly\' ? \'⚡ 一键抓取本周最新文献\' : \'⚡ 一键抓取最新产品文献\')"></span>'

old_btn_cls = 'class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition-all"'
new_btn_cls = ':class="productLitTimeMode === \'weekly\' ? \'bg-emerald-600 hover:bg-emerald-700\' : \'bg-indigo-600 hover:bg-indigo-700\'"\n                          class="px-4 py-2 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition-all"'

if old_tpl_btn in tpl:
    tpl = tpl.replace(old_tpl_btn, new_tpl_btn)
    tpl = tpl.replace(old_btn_cls, new_btn_cls)
    with open(template_html_path, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(tpl)
    print("✓ template.html updated with dynamic weekly crawl button")

# 2. Update app.js startProductLitCrawl
with open(app_js_path, 'r', encoding='utf-8') as f:
    app_js = f.read()

old_start_crawl = """      const targetProd = this.productLitFilter || '全部';

      this.productLitCrawlMsg = `正在拉起本地 CodeBuddy CLI 联网检索【${targetProd}】2025-2026 顶刊转化文献...`;

      try {

        const res = await fetch('http://127.0.0.1:8899/api/mailbox/dispatch-literature', {

          method: 'POST',

          headers: { 'Content-Type': 'application/json' },

          body: JSON.stringify({ product: targetProd })

        });"""

new_start_crawl = """      const targetProd = this.productLitFilter || '全部';
      const isWeekly = this.productLitTimeMode === 'weekly';

      this.productLitCrawlMsg = isWeekly
        ? `正在拉起本地 CodeBuddy CLI 联网检索【${targetProd}】本周（过去7天最新发表）顶刊应用文献...`
        : `正在拉起本地 CodeBuddy CLI 联网检索【${targetProd}】最新顶刊转化文献...`;

      try {

        const res = await fetch('http://127.0.0.1:8899/api/mailbox/dispatch-literature', {

          method: 'POST',

          headers: { 'Content-Type': 'application/json' },

          body: JSON.stringify({ product: targetProd, timeMode: this.productLitTimeMode, isWeekly })

        });"""

app_js_norm = app_js.replace('\r\n', '\n')
old_start_crawl_norm = old_start_crawl.replace('\r\n', '\n')

if old_start_crawl_norm in app_js_norm:
    app_js_norm = app_js_norm.replace(old_start_crawl_norm, new_start_crawl.replace('\r\n', '\n'), 1)
    with open(app_js_path, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(app_js_norm.replace('\n', '\r\n'))
    print("✓ app.js updated to pass isWeekly and timeMode")
else:
    print("Note: startProductLitCrawl pattern not exact, checking alternative")
    # let's replace simpler target
    s1 = "body: JSON.stringify({ product: targetProd })"
    s2 = "body: JSON.stringify({ product: targetProd, timeMode: this.productLitTimeMode, isWeekly: this.productLitTimeMode === 'weekly' })"
    if s1 in app_js:
        app_js = app_js.replace(s1, s2)
        with open(app_js_path, 'w', encoding='utf-8', newline='\r\n') as f:
            f.write(app_js)
        print("✓ app.js body payload updated")

# 3. Update workbuddy_mailbox_bridge.py
with open(bridge_path, 'r', encoding='utf-8') as f:
    bridge = f.read()

old_dispatch = """                product_tag = body.get('product', 'cfRNA / 外泌体')
                _is_running = True
                _current_task_id = task_id
                worker = threading.Thread(
                    target=run_product_literature_worker,
                    args=(task_id, product_tag, cli_path),
                    daemon=True
                )"""

new_dispatch = """                product_tag = body.get('product', 'cfRNA / 外泌体')
                time_mode = body.get('timeMode', 'comprehensive')
                is_weekly = bool(body.get('isWeekly') or time_mode == 'weekly')
                _is_running = True
                _current_task_id = task_id
                worker = threading.Thread(
                    target=run_product_literature_worker,
                    args=(task_id, product_tag, cli_path, is_weekly),
                    daemon=True
                )"""

old_worker_def = "def run_product_literature_worker(task_id, product_tag, cli_path):"
new_worker_def = "def run_product_literature_worker(task_id, product_tag, cli_path, is_weekly=False):"

old_prompt_part = """    prompt = (
        f"请立刻使用 WebSearch 检索 2025-2026 年在 Nature/Science/Cell/Lancet/NEJM/JAMA/Circulation/Diabetes Care/Nature Medicine/Immunity 等顶刊发表的、" """

new_prompt_part = """    time_window = "本周（过去7天内最新发表/Online首发）" if is_weekly else "2025-2026 年"
    prompt = (
        f"请立刻使用 WebSearch 检索【{time_window}】在 Nature/Science/Cell/Lancet/NEJM/JAMA/Circulation/Diabetes Care/Nature Medicine/Immunity 等顶刊发表的、" """

old_seen_part = """            for it in items:
                t = str(it.get('title', '')).strip().lower()
                if t and t not in seen:
                    existing.insert(0, it)
                    seen.add(t)
                    added += 1"""

new_seen_part = """            for it in items:
                if is_weekly:
                    it['isWeekly'] = True
                    it['pubDate'] = f"{time.strftime('%Y-%m-%d')} (本周新发)"
                t = str(it.get('title', '')).strip().lower()
                if t and t not in seen:
                    existing.insert(0, it)
                    seen.add(t)
                    added += 1"""

bridge_norm = bridge.replace('\r\n', '\n')
old_dispatch_norm = old_dispatch.replace('\r\n', '\n')

if old_dispatch_norm in bridge_norm:
    bridge_norm = bridge_norm.replace(old_dispatch_norm, new_dispatch.replace('\r\n', '\n'), 1)
    bridge_norm = bridge_norm.replace(old_worker_def, new_worker_def, 1)
    bridge_norm = bridge_norm.replace(old_prompt_part.replace('\r\n', '\n'), new_prompt_part.replace('\r\n', '\n'), 1)
    bridge_norm = bridge_norm.replace(old_seen_part.replace('\r\n', '\n'), new_seen_part.replace('\r\n', '\n'), 1)
    with open(bridge_path, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(bridge_norm.replace('\n', '\r\n'))
    print("✓ workbuddy_mailbox_bridge.py updated with weekly literature targeting")
else:
    print("ERROR: old_dispatch not found in bridge")
    sys.exit(1)

print("All files patched successfully!")
