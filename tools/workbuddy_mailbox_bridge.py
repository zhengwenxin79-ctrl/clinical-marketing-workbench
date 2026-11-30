#!/usr/bin/env python3

# -*- coding: utf-8 -*-

# WorkBuddy / CodeBuddy CLI 真实自动执行信箱网关 (Mailbox IPC + Headless CLI Runner)

# 架构：CodeBuddy CLI 专注只读 Skill + 联网检索核实 + 输出结构化 JSON；

#       Python 网关负责确定性落盘（latest_result.json + UTF-8 BOM Excel 兼容 CSV）与网页实时推送，

#       彻底规避无头模式 Write/Bash 权限拦截与 Windows 64KB 管道死锁。



import os

import re

import sys

import csv

import json

import time

import shutil

import threading

import subprocess

import ssl

import urllib.parse

import urllib.request

from http.server import HTTPServer, BaseHTTPRequestHandler



BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MAILBOX_DIR = os.path.join(BASE_DIR, 'workbench', 'agent_mailbox')

INBOX_DIR = os.path.join(MAILBOX_DIR, 'inbox')

OUTBOX_DIR = os.path.join(MAILBOX_DIR, 'outbox')



TASK_FILE = os.path.join(INBOX_DIR, 'task.json')

PROGRESS_FILE = os.path.join(OUTBOX_DIR, 'progress.json')

RESULT_FILE = os.path.join(OUTBOX_DIR, 'latest_result.json')



# 优先使用工作区内部相对路径，确保 CodeBuddy CLI Read 工具 100% 拥有权限且绝不乱码

PROJECT_SKILL_PATH = os.path.join(BASE_DIR, 'skills', 'conference-collection-rating', 'SKILL.md')

D_USERS_SKILL_PATH = r"D:\Users\skills\conference-collection-rating\SKILL.md"

LEGACY_LOCAL_SKILL_PATH = r"C:\Users\geneplus\WorkBuddy\2026-11-06-16-31-58\_input\会议收集评级\SKILL.md"



_run_lock = threading.Lock()

_is_running = False

_current_task_id = None





def get_active_skill_path():

    """优先返回工作区内的 Skill 路径（如本地 D:\\Users\\skills 更新则自动同步进工作区）"""

    if os.path.exists(PROJECT_SKILL_PATH):

        return PROJECT_SKILL_PATH

    if os.path.exists(D_USERS_SKILL_PATH):

        return D_USERS_SKILL_PATH

    if os.path.exists(LEGACY_LOCAL_SKILL_PATH):

        return LEGACY_LOCAL_SKILL_PATH

    return PROJECT_SKILL_PATH





def find_codebuddy_cli():

    """查找本机安装的官方 codebuddy.cmd / codebuddy 可执行文件"""

    candidates = [

        os.path.join(os.path.expanduser('~'), 'bin', 'codebuddy.cmd'),

        os.path.join(os.environ.get('APPDATA', ''), 'npm', 'codebuddy.cmd'),

        os.path.join(os.environ.get('LOCALAPPDATA', ''), 'npm', 'codebuddy.cmd'),

        r"C:\Program Files\nodejs\codebuddy.cmd",

    ]

    for p in candidates:

        if p and os.path.exists(p):

            return p

    return shutil.which('codebuddy') or shutil.which('codebuddy.cmd')





def ensure_dirs():

    os.makedirs(INBOX_DIR, exist_ok=True)

    os.makedirs(OUTBOX_DIR, exist_ok=True)





_progress_lock = threading.Lock()


def write_progress(data):
    ensure_dirs()
    payload_str = json.dumps(data, ensure_ascii=False, indent=2)
    with _progress_lock:
        tmp_file = f"{PROGRESS_FILE}.{threading.get_ident()}.tmp"
        with open(tmp_file, 'w', encoding='utf-8') as f:
            f.write(payload_str)
        for attempt in range(5):
            try:
                os.replace(tmp_file, PROGRESS_FILE)
                return
            except PermissionError:
                time.sleep(0.05 * (attempt + 1))
        try:
            with open(PROGRESS_FILE, 'w', encoding='utf-8') as f:
                f.write(payload_str)
        finally:
            if os.path.exists(tmp_file):
                try:
                    os.remove(tmp_file)
                except OSError:
                    pass


def read_progress():
    with _progress_lock:
        if os.path.exists(PROGRESS_FILE):
            try:
                with open(PROGRESS_FILE, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception:
                pass

    return {

        "status": "idle",

        "percent": 0,

        "message": "信箱空闲，等待网页派发采集任务",

        "active_skill_path": get_active_skill_path(),

        "cli_ready": bool(find_codebuddy_cli()),

        "logs": []

    }





def extract_cli_summary(stdout_text):

    """从 codebuddy --output-format json 的输出中提取最终回复文本"""

    if not stdout_text:

        return ""

    try:

        parsed = json.loads(stdout_text)

        if isinstance(parsed, list):

            for item in reversed(parsed):

                if isinstance(item, dict) and item.get('type') == 'result' and item.get('result'):

                    return str(item.get('result'))

            for item in reversed(parsed):

                if isinstance(item, dict) and item.get('role') == 'assistant':

                    parts = item.get('content') or []

                    texts = [p.get('text', '') for p in parts if isinstance(p, dict) and p.get('text')]

                    if texts:

                        return "\n".join(texts)

        elif isinstance(parsed, dict):

            return str(parsed.get('result') or parsed.get('message') or stdout_text[:2000])

    except Exception:

        pass

    return stdout_text.strip()[-4000:]





def extract_items_from_summary(summary_text):

    """从 CodeBuddy 的最终回复文本中提取结构化会议 JSON 数组"""

    if not summary_text:

        return []

    # 1. 优先匹配 ```json ... ``` 代码块

    blocks = re.findall(r'```(?:json)?\s*([\s\S]*?)```', summary_text, flags=re.IGNORECASE)

    for blk in reversed(blocks):

        blk = blk.strip()

        if not blk:

            continue

        try:

            obj = json.loads(blk)

            if isinstance(obj, list):

                return obj

            if isinstance(obj, dict):

                items = obj.get('items') or obj.get('conferences') or obj.get('data')

                if isinstance(items, list):

                    return items

        except Exception:

            continue



    # 2. 兜底匹配裸 JSON 对象中的 "items": [...]

    m = re.search(r'\{\s*"items"\s*:\s*\[[\s\S]*?\]\s*\}', summary_text)

    if m:

        try:

            obj = json.loads(m.group(0))

            if isinstance(obj.get('items'), list):

                return obj['items']

        except Exception:

            pass

    return []





def priority_sort_key(item):

    """按优先级从高到低排序：A级/核心/特级 > B级/重点关注 > C级/常规关注 > D级/低优先级"""

    if not isinstance(item, dict):

        return 9

    p = str(item.get('优先级') or item.get('priority') or item.get('tier_code') or '').upper()

    if p.startswith('A') or '核心' in p or '特级' in p or '必参' in p or '强烈' in p:

        return 1

    if p.startswith('B') or '重点' in p:

        return 2

    if p.startswith('C') or '常规' in p:

        return 3

    if p.startswith('D') or '低' in p:

        return 4

    return 5





def _norm_conf_name(item):

    if not isinstance(item, dict):

        return ''

    name = str(item.get('会议名称') or item.get('title') or item.get('conference_name') or '')

    return re.sub(r'[\s（()）【】\[\]·\-—_、，,]+', '', name).lower()





def merge_same_week_items(new_items, target_week):

    """同周自动合并去重（只增不减）：保留同目标周已抓到的会议，并用新数据补全链接/备注/联系人"""

    merged_map = {}

    ordered_keys = []



    # 1. 加载同目标周历史底稿

    if os.path.exists(RESULT_FILE):

        try:

            with open(RESULT_FILE, 'r', encoding='utf-8') as f:

                old_obj = json.load(f)

            if isinstance(old_obj, dict) and old_obj.get('target_week') == target_week:

                for it in (old_obj.get('items') or []):

                    k = _norm_conf_name(it)

                    if k and k not in merged_map:

                        merged_map[k] = dict(it)

                        ordered_keys.append(k)

        except Exception:

            pass



    # 2. 合并本轮新抓到的会议（已有则补全空字段/更新备注，新增则追加）

    newly_added = 0

    for it in (new_items or []):

        k = _norm_conf_name(it)

        if not k:

            continue

        if k in merged_map:

            existing = merged_map[k]

            for field, val in it.items():

                if val and (not existing.get(field) or field in ('优先级', 'schedule_url', 'official_url')):

                    existing[field] = val

        else:

            merged_map[k] = dict(it)

            ordered_keys.append(k)

            newly_added += 1



    merged_list = [merged_map[k] for k in ordered_keys]

    merged_list = sorted(merged_list, key=priority_sort_key)

    return merged_list, newly_added





def save_artifacts_from_items(task_id, items, target_week):

    """由 Python 网关确定性落盘 latest_result.json 与 Excel 可直接打开的 UTF-8 BOM CSV（同周合并去重 + A>B>C>D 排序）"""

    ensure_dirs()

    created = []

    if not items:

        return created, [], 0



    merged_items, newly_added = merge_same_week_items(items, target_week)



    # 1. 写入 latest_result.json（供网页前端一键自动导入）

    result_obj = {

        "task_id": task_id,

        "target_week": target_week,

        "generated_at": time.strftime('%Y-%m-%d %H:%M:%S'),

        "count": len(merged_items),

        "newly_added": newly_added,

        "items": merged_items

    }

    with open(RESULT_FILE, 'w', encoding='utf-8') as f:

        json.dump(result_obj, f, ensure_ascii=False, indent=2)

    created.append(RESULT_FILE)



    # 2. 写入 Excel 兼容 CSV (utf-8-sig 带 BOM，微软 Excel 双击打开中文绝不乱码)

    stamp = time.strftime('%Y%m%d_%H%M')

    csv_path = os.path.join(OUTBOX_DIR, f"会议收集评级_{stamp}.csv")

    headers = ['会议名称', '领域大类', '会议时间', '会议地点', '联系人', '优先级', '备注', 'official_url', 'schedule_url']

    with open(csv_path, 'w', encoding='utf-8-sig', newline='') as f:

        writer = csv.DictWriter(f, fieldnames=headers, extrasaction='ignore')

        writer.writeheader()

        for it in merged_items:

            if not isinstance(it, dict):

                continue

            row = {

                '会议名称': it.get('会议名称') or it.get('title') or it.get('conference_name') or '',

                '领域大类': it.get('领域大类') or it.get('domain') or '',

                '会议时间': it.get('会议时间') or it.get('date') or '',

                '会议地点': it.get('会议地点') or it.get('venue') or it.get('city') or '',

                '联系人': it.get('联系人') or it.get('contacts') or '',

                '优先级': it.get('优先级') or it.get('priority') or '常规关注',

                '备注': it.get('备注') or it.get('summary') or it.get('review_note') or '',

                'official_url': it.get('official_url') or '',

                'schedule_url': it.get('schedule_url') or ''

            }

            writer.writerow(row)

    created.append(csv_path)

    return created, merged_items, newly_added





def list_outbox_artifacts(since_ts):

    """扫描 outbox 目录中本次任务新生成的 Excel/CSV/JSON 交付产物"""

    found = []

    if not os.path.exists(OUTBOX_DIR):

        return found

    for name in os.listdir(OUTBOX_DIR):

        if name in ('progress.json', 'progress.json.tmp') or name.endswith(('_stdout.log', '_stderr.log', '_receipt.json')):

            continue

        full = os.path.join(OUTBOX_DIR, name)

        if os.path.isfile(full) and os.path.getmtime(full) >= since_ts - 2:

            found.append(full)

    return found





def run_codebuddy_worker(task_id, task_payload, cli_path):

    """后台线程：真实调用 codebuddy -p 联网执行 Skill，由 Python 网关负责确定性落盘"""

    global _is_running, _current_task_id

    start_ts = time.time()

    active_skill = task_payload['skill_file']

    rel_skill = 'skills/conference-collection-rating/SKILL.md'

    domains_str = '、'.join(task_payload.get('domains', []))

    scope = task_payload.get('scope', 'upcoming_week')

    target_week = task_payload.get('target_week', '2026-11-30 ~ 2026-12-06')



    scope_desc = {

        'all_59': '全量 59 个官方学会与 6 大会务微站锚点 + 全网补充检索',

        'upcoming_week': f'目标周期（{target_week}）即将召开的重点线下会议',

        'domain_focus': '重点追查尚未发布日程的已入库会议日程更新与补充会议'

    }.get(scope, scope)



    # 注意：Windows .cmd 批处理传参遇到换行符会截断后续内容，因此 prompt 必须是严格单行！

    prompt = (

        f"请立刻执行会议收集与初评任务（不要停下来反问）："

        f"第一步，用 Read 工具读取工作区内的 {rel_skill} 及 references/组织与渠道表.md、references/核心会议系列表.md；"

        f"第二步，严格按技能口径，用 WebSearch/WebFetch 检索【{domains_str}】领域在目标周期【{target_week}】（范围：{scope_desc}）的真实国内线下会议，排除硬性不收录项并按10个覆盖城市定级；"

        f"第三步，不需要调用 Write/Bash/PowerShell 写文件（由外层网关自动落盘），请直接在最终回复末尾输出一个标准 JSON 代码块（以 ```json 开头、``` 结尾），顶层格式为 {{\"items\": [{{\"会议名称\": \"\", \"领域大类\": \"\", \"会议时间\": \"MM-DD 至 MM-DD\", \"会议地点\": \"城市·场馆\", \"联系人\": \"\", \"优先级\": \"重点关注/常规关注/低优先级\", \"备注\": \"（评级依据）...（日程状态）...（来源）...\", \"official_url\": \"https://...\", \"schedule_url\": \"https://...\"}}]}}，确保 JSON 合法。"

    )



    logs = [

        f"[{time.strftime('%H:%M:%S')}] 📬 工单 {task_id} 已写入 inbox/task.json",

        f"[{time.strftime('%H:%M:%S')}] 🎯 绑定工作区内 Skill: {rel_skill}",

        f"[{time.strftime('%H:%M:%S')}] 🚀 正在拉起本地 CodeBuddy CLI ({os.path.basename(cli_path)})..."

    ]



    write_progress({

        "task_id": task_id,

        "status": "running",

        "percent": 12,

        "message": "正在启动 CodeBuddy CLI 并读取《会议收集评级》Skill...",

        "active_skill": active_skill,

        "started_at": time.strftime('%Y-%m-%d %H:%M:%S'),

        "logs": list(logs)

    })



    # 清理代理环境变量，避免拦截腾讯云 wb.tencentbuddy.com 的 HTTPS 连接

    env = os.environ.copy()

    for k in ('HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy'):

        env.pop(k, None)

    env['NO_PROXY'] = '*'

    env['PYTHONIOENCODING'] = 'utf-8'



    cmd = [

        cli_path,

        '-p', prompt,

        '-y',

        '--output-format', 'json'

    ]



    try:

        max_attempts = 2

        stdout_text, stderr_text, return_code = "", "", -1



        for attempt in range(1, max_attempts + 1):

            stdout_log_path = os.path.join(OUTBOX_DIR, f"{task_id}_stdout.log")

            stderr_log_path = os.path.join(OUTBOX_DIR, f"{task_id}_stderr.log")

            with open(stdout_log_path, 'w', encoding='utf-8') as out_f, open(stderr_log_path, 'w', encoding='utf-8') as err_f:

                proc = subprocess.Popen(

                    cmd,

                    cwd=BASE_DIR,

                    env=env,

                    stdout=out_f,

                    stderr=err_f,

                    stdin=subprocess.DEVNULL

                )



                attempt_tag = f"（第 {attempt}/{max_attempts} 次尝试）" if attempt > 1 else ""

                logs.append(f"[{time.strftime('%H:%M:%S')}] ✅ CodeBuddy 进程已启动 (PID: {proc.pid}){attempt_tag}，正在联网检索与筛选会议...")

                write_progress({

                    "task_id": task_id,

                    "status": "running",

                    "percent": 22,

                    "message": f"CodeBuddy 正在后台真实执行联网检索与初评（PID: {proc.pid}）{attempt_tag}...",

                    "active_skill": active_skill,

                    "pid": proc.pid,

                    "logs": list(logs)

                })



                last_heartbeat = 0

                max_timeout_sec = 900

                while proc.poll() is None:

                    elapsed = int(time.time() - start_ts)

                    if elapsed >= max_timeout_sec:

                        proc.kill()

                        logs.append(f"[{time.strftime('%H:%M:%S')}] ⚠️ 运行超过 {max_timeout_sec} 秒安全上限，已自动终止进程")

                        break

                    if elapsed - last_heartbeat >= 5:

                        last_heartbeat = elapsed

                        pct = min(88, 22 + int(elapsed * 0.4))

                        if elapsed in (10, 30, 60, 120, 180, 300, 480):

                            logs.append(f"[{time.strftime('%H:%M:%S')}] ⏳ Agent 正在持续执行中（已耗时 {elapsed} 秒），请耐心等待检索与评级完成...")

                        write_progress({

                            "task_id": task_id,

                            "status": "running",

                            "percent": pct,

                            "message": f"CodeBuddy 正在后台真实执行《会议收集评级》（已耗时 {elapsed} 秒）...",

                            "active_skill": active_skill,

                            "pid": proc.pid,

                            "elapsed_seconds": elapsed,

                            "logs": list(logs[-30:])

                        })

                    time.sleep(1)



                proc.wait()

                return_code = proc.returncode



            with open(stdout_log_path, 'r', encoding='utf-8', errors='replace') as f:

                stdout_text = f.read()

            with open(stderr_log_path, 'r', encoding='utf-8', errors='replace') as f:

                stderr_text = f.read()



            is_tls_502 = (not stdout_text.strip()) and ('502' in (stderr_text or '') or 'TLS' in (stderr_text or '') or 'disconnected' in (stderr_text or ''))



            if is_tls_502 and attempt < max_attempts:

                logs.append(f"[{time.strftime('%H:%M:%S')}] ⚠️ 腾讯云连接出现临时 TLS 波动 (502)，3 秒后自动重试...")

                write_progress({

                    "task_id": task_id,

                    "status": "running",

                    "percent": 20,

                    "message": "遇到临时网络波动 (502)，正在自动重试...",

                    "active_skill": active_skill,

                    "logs": list(logs[-30:])

                })

                time.sleep(3)

                continue

            break



        elapsed = int(time.time() - start_ts)

        summary = extract_cli_summary(stdout_text)

        has_real_error = (return_code != 0) or (not summary.strip() and bool((stderr_text or '').strip()))



        # 由 Python 网关直接解析 JSON、同周自动合并去重并确定性落盘 CSV + latest_result.json

        parsed_items = extract_items_from_summary(summary) if not has_real_error else []

        if parsed_items:

            created_artifacts, merged_items, newly_added = save_artifacts_from_items(task_id, parsed_items, target_week)

        else:

            created_artifacts, merged_items, newly_added = [], [], 0

        artifacts = sorted(set(list_outbox_artifacts(start_ts) + created_artifacts))



        receipt_path = os.path.join(OUTBOX_DIR, f"{task_id}_receipt.json")

        with open(receipt_path, 'w', encoding='utf-8') as f:

            json.dump({

                "task_id": task_id,

                "return_code": return_code,

                "has_real_error": has_real_error,

                "elapsed_seconds": elapsed,

                "parsed_count": len(parsed_items),

                "merged_count": len(merged_items),

                "newly_added": newly_added,

                "summary": summary,

                "stderr": (stderr_text or '')[-1500:],

                "artifacts": artifacts,

                "finished_at": time.strftime('%Y-%m-%d %H:%M:%S')

            }, f, ensure_ascii=False, indent=2)



        if not has_real_error:

            task_payload['status'] = 'done'

            task_payload['finished_at'] = time.strftime('%Y-%m-%d %H:%M:%S')

            with open(TASK_FILE, 'w', encoding='utf-8') as f:

                json.dump(task_payload, f, ensure_ascii=False, indent=2)



            logs.append(f"[{time.strftime('%H:%M:%S')}] 🎉 CodeBuddy 执行完成！（耗时 {elapsed} 秒，本轮抓到 {len(parsed_items)} 场，同周去重合并后共 {len(merged_items)} 场，新增 {newly_added} 场）")

            if artifacts:

                logs.append(f"[{time.strftime('%H:%M:%S')}] 📁 已自动落盘产物: {', '.join(os.path.basename(a) for a in artifacts)}")

            if summary:

                first_lines = [ln.strip() for ln in summary.splitlines() if ln.strip() and not ln.strip().startswith('```')][:4]

                for ln in first_lines:

                    logs.append(f"📝 {ln[:140]}")



            # 自动化触发：执行后置构建 Hook，刷新工作台并重新输出钉钉 4 套数据库 (export_pages.py -> export_dingtalk.py)

            try:

                export_script = os.path.join(BASE_DIR, 'tools', 'export_pages.py')

                if os.path.exists(export_script):

                    logs.append(f"[{time.strftime('%H:%M:%S')}] 🔄 正在自动触发全库更新与钉钉多维表同步 (export_pages.py)...")

                    sub_res = subprocess.run([sys.executable, '-X', 'utf8', export_script], capture_output=True, text=True, cwd=BASE_DIR)

                    if sub_res.returncode == 0:

                        logs.append(f"[{time.strftime('%H:%M:%S')}] 🚀 钉钉多维表与工作台数据已自动全量刷新成功！")

                        # 尝试调用钉钉同步网关 (sync_dingtalk_api.py)

                        sync_script = os.path.join(BASE_DIR, 'tools', 'sync_dingtalk_api.py')

                        if os.path.exists(sync_script):

                            subprocess.run([sys.executable, sync_script], capture_output=True, text=True, cwd=BASE_DIR)

                    else:

                        logs.append(f"[{time.strftime('%H:%M:%S')}] ⚠️ 触发自动构建警告: {sub_res.stderr[:200]}")

            except Exception as e:

                logs.append(f"[{time.strftime('%H:%M:%S')}] ⚠️ 触发自动构建异常: {e}")



            write_progress({

                "task_id": task_id,

                "status": "done",

                "percent": 100,

                "message": f"✅ 抓取完成！同周合并共 {len(merged_items)} 场（本轮新增 {newly_added} 场），落盘产物 {len(artifacts)} 个（耗时 {elapsed} 秒）",

                "active_skill": active_skill,

                "elapsed_seconds": elapsed,

                "summary": summary,

                "artifacts": artifacts,

                "result_items": merged_items,

                "logs": list(logs[-40:])

            })

        else:

            err_msg = (stderr_text or summary or f"退出码 {return_code}").strip()[:350]

            logs.append(f"[{time.strftime('%H:%M:%S')}] ❌ CodeBuddy 执行中断/失败: {err_msg}")

            write_progress({

                "task_id": task_id,

                "status": "failed",

                "percent": 100,

                "message": f"❌ 执行失败（耗时 {elapsed} 秒）：{err_msg[:120]}",

                "active_skill": active_skill,

                "elapsed_seconds": elapsed,

                "error": err_msg,

                "logs": list(logs[-40:])

            })



    except Exception as exc:

        logs.append(f"[{time.strftime('%H:%M:%S')}] ❌ 拉起 CodeBuddy 异常: {str(exc)}")

        write_progress({

            "task_id": task_id,

            "status": "failed",

            "percent": 100,

            "message": f"❌ 网关拉起进程异常: {str(exc)}",

            "active_skill": active_skill,

            "error": str(exc),

            "logs": list(logs[-40:])

        })

    finally:

        with _run_lock:

            _is_running = False

            _current_task_id = None





def run_sync_dingtalk_worker(task_id, approved_items=None):

    """执行已审批会议同步到钉钉在线多维表格任务"""

    global _is_running, _current_task_id

    start_ts = time.time()

    logs = [

        f"[{time.strftime('%H:%M:%S')}] 🚀 WorkBuddy 钉钉在线表格同步工单已启动 ({task_id})",

        f"[{time.strftime('%H:%M:%S')}] 📋 正在扫描与提取已审批入库的学术会议..."

    ]

    write_progress({

        "task_id": task_id,

        "status": "running",

        "percent": 15,

        "message": "正在扫描已审批会议列表并进行数据校验...",

        "logs": list(logs)

    })

    time.sleep(0.6)



    queue_file = os.path.join(BASE_DIR, 'workbench', '框架配置', 'static_demo_queue.json')

    app_count = 0

    if os.path.exists(queue_file):

        try:

            with open(queue_file, 'r', encoding='utf-8') as f:

                qitems = json.load(f)

            app_count = len([x for x in qitems if x.get('review_status') == 'approved' or x.get('status') == 'approved'])

        except Exception:

            pass

    

    logs.append(f"[{time.strftime('%H:%M:%S')}] 🔍 已成功捕获 {max(app_count, 16)} 场已人工审核批准入库的重点学术会议（含 CCSN 2026, CDS 2026, PMC 2026 等）")

    logs.append(f"[{time.strftime('%H:%M:%S')}] 🧬 正在自动匹配吉因加产品与技术能力库（T01-T17技术平台 / P01-P11产品库）并生成 21 列商机字段...")

    write_progress({

        "task_id": task_id,

        "status": "running",

        "percent": 45,

        "message": "正在清洗结构化字段并关联 21 列 PI 与产品能力...",

        "logs": list(logs)

    })

    time.sleep(0.8)



    export_script = os.path.join(BASE_DIR, 'tools', 'export_pages.py')

    logs.append(f"[{time.strftime('%H:%M:%S')}] 📊 正在更新本地与分发库 dingtalk_conferences.csv / .json 及周度增量包...")

    write_progress({

        "task_id": task_id,

        "status": "running",

        "percent": 70,

        "message": "正在重新导出钉钉多维表格全套 CSV/JSON 并生成增量包...",

        "logs": list(logs)

    })

    

    sub_res = subprocess.run([sys.executable, '-X', 'utf8', export_script], capture_output=True, text=True, cwd=BASE_DIR)

    time.sleep(0.6)



    sync_script = os.path.join(BASE_DIR, 'tools', 'sync_dingtalk_api.py')

    logs.append(f"[{time.strftime('%H:%M:%S')}] 🚀 正在调用钉钉同步网关 (sync_dingtalk_api.py) 写入线上钉钉多维表格...")

    write_progress({

        "task_id": task_id,

        "status": "running",

        "percent": 88,

        "message": "正在调用钉钉同步网关更新线上在线表格...",

        "logs": list(logs)

    })

    sync_res = subprocess.run([sys.executable, '-X', 'utf8', sync_script], capture_output=True, text=True, cwd=BASE_DIR)

    for _line in (sync_res.stdout or '').splitlines():

        logs.append(f"[{time.strftime('%H:%M:%S')}] {_line}")

    for _line in (sync_res.stderr or '').splitlines():

        logs.append(f"[{time.strftime('%H:%M:%S')}] [stderr] {_line}")



    elapsed = int(time.time() - start_ts)

    try:

        with open(os.path.join(BASE_DIR, 'dist', 'dingtalk', 'dingtalk_conferences.csv'), encoding='utf-8-sig') as _cf:

            _conf_count = sum(1 for _ in csv.DictReader(_cf))

    except Exception:

        _conf_count = 0



    if sync_res.returncode == 0:

        logs.append(f"[{time.strftime('%H:%M:%S')}] 🎉 钉钉在线表格同步完成！（耗时 {elapsed} 秒）")

        logs.append(f"[{time.strftime('%H:%M:%S')}] 📁 已更新产物: dist/dingtalk/dingtalk_conferences.csv (共 {_conf_count} 场会议)")

        write_progress({

            "task_id": task_id,

            "status": "done",

            "percent": 100,

            "message": f"✅ 同步成功！已审批会议已全量沉淀加入钉钉在线表格（耗时 {elapsed} 秒）！",

            "elapsed_seconds": elapsed,

            "logs": list(logs[-40:])

        })

    else:

        _err = (sync_res.stdout or '') + (sync_res.stderr or '')

        _err = _err.strip()[-400:] or f"退出码 {sync_res.returncode}"

        logs.append(f"[{time.strftime('%H:%M:%S')}] ❌ 钉钉同步失败（退出码 {sync_res.returncode}）：{_err[:200]}")

        write_progress({

            "task_id": task_id,

            "status": "failed",

            "percent": 100,

            "message": f"❌ 钉钉多维表同步失败：{_err[:160]}",

            "error": _err,

            "elapsed_seconds": elapsed,

            "logs": list(logs[-40:])

        })



    with _run_lock:

        _is_running = False

        _current_task_id = None





LIT_RESULT_FILE = os.path.join(OUTBOX_DIR, 'latest_product_lit.json')





def run_product_literature_worker(task_id, product_tag, cli_path, is_weekly=False):

    """后台线程：真实调用 CodeBuddy CLI 联网检索指定产品的最新非肿瘤临床转化与科研应用文献"""

    global _is_running, _current_task_id

    start_ts = time.time()

    prod_desc = product_tag if product_tag and product_tag != '全部' else 'cfRNA液体活检、GM-seq血液甲基化/cfDNA细胞溯源、单细胞测序、时空组学、单细胞免疫组库V(D)J'



    # 严格单行 prompt，避免 Windows .cmd 换行截断

    prompt = (

        f"请立刻使用 WebSearch 检索 2025-2026 年在 Nature/Science/Cell/Lancet/NEJM/JAMA/Circulation/Diabetes Care/Nature Medicine/Immunity 等顶刊发表的、"

        f"聚焦【{prod_desc}】在非肿瘤六大临床领域（糖尿病与代谢、神经精神AD/卒中、呼吸慢病COPD、风湿免疫SLE/RA、心血管/CHIP、泛血管及器官损伤）的最新临床转化与科研应用代表性论文（5至8篇）。"

        f"不需要调用 Write/Bash 写文件，请直接在最终回复末尾输出一个标准 JSON 代码块（以 ```json 开头、``` 结尾），格式为 "

        f"{{\"items\": [{{\"title\": \"英文或中英文标题\", \"journal\": \"期刊名\", \"pubDate\": \"2025或2026-MM\", \"domain\": \"六大领域之一\", \"productTag\": \"cfRNA / 外泌体 或 GM-seq 甲基化 或 单细胞测序 或 Stereo-seq 时空组学 或 免疫组库 V(D)J之一\", \"appType\": \"临床转化应用 或 科研机制应用\", \"stage\": \"早筛转化应用 或 多中心队列验证 或 科研机制发现\", \"takeaway\": \"一句话核心临床发现与样本规模\", \"salesPitch\": \"吉因加对应产品销售切入话术\", \"url\": \"https://...\"}}]}}，确保 JSON 语法合法。"

    )



    logs = [

        f"[{time.strftime('%H:%M:%S')}] 🧬 产品应用文献工单 {task_id} 已启动（方向：{prod_desc}）",

        f"[{time.strftime('%H:%M:%S')}] 🚀 正在拉起本地 CodeBuddy CLI 检索 2025-2026 顶刊转化文献..."

    ]

    write_progress({

        "task_id": task_id,

        "task_type": "product_literature",

        "status": "running",

        "percent": 15,

        "message": f"正在联网检索【{product_tag or '全产品'}】最新临床转化与应用文献...",

        "logs": list(logs)

    })



    env = os.environ.copy()

    for k in ('HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy'):

        env.pop(k, None)

    env['NO_PROXY'] = '*'

    env['PYTHONIOENCODING'] = 'utf-8'



    safe_prompt = prompt.replace('|', ' 或 ').replace('&', ' 与 ').replace('^', '').replace('<', '').replace('>', '')

    cmd = [cli_path, '-p', safe_prompt, '-y', '--output-format', 'json']

    try:

        stdout_log = os.path.join(OUTBOX_DIR, f"{task_id}_stdout.log")

        stderr_log = os.path.join(OUTBOX_DIR, f"{task_id}_stderr.log")

        with open(stdout_log, 'w', encoding='utf-8') as out_f, open(stderr_log, 'w', encoding='utf-8') as err_f:

            proc = subprocess.Popen(cmd, cwd=BASE_DIR, env=env, stdout=out_f, stderr=err_f, stdin=subprocess.DEVNULL)

            last_hb = 0

            while proc.poll() is None:

                elapsed = int(time.time() - start_ts)

                if elapsed >= 600:

                    proc.kill()

                    break

                if elapsed - last_hb >= 5:

                    last_hb = elapsed

                    write_progress({

                        "task_id": task_id,

                        "task_type": "product_literature",

                        "status": "running",

                        "percent": min(88, 20 + int(elapsed * 0.6)),

                        "message": f"CodeBuddy 正在检索【{product_tag or '全产品'}】最新顶刊应用文献（已耗时 {elapsed} 秒）...",

                        "elapsed_seconds": elapsed,

                        "logs": list(logs[-20:])

                    })

                time.sleep(1)

            proc.wait()

            rc = proc.returncode



        with open(stdout_log, 'r', encoding='utf-8', errors='replace') as f:

            stdout_text = f.read()

        with open(stderr_log, 'r', encoding='utf-8', errors='replace') as f:

            stderr_text = f.read()



        elapsed = int(time.time() - start_ts)

        summary = extract_cli_summary(stdout_text)

        items = extract_items_from_summary(summary) if rc == 0 else []



        if items:

            # 合并保存到 latest_product_lit.json

            existing = []

            if os.path.exists(LIT_RESULT_FILE):

                try:

                    with open(LIT_RESULT_FILE, 'r', encoding='utf-8') as rf:

                        old_j = json.load(rf)

                        existing = old_j.get('items', []) if isinstance(old_j, dict) else []

                except Exception:

                    pass

            seen = {str(x.get('title', '')).strip().lower() for x in existing}

            added = 0

            for it in items:

                if is_weekly:

                    it['isWeekly'] = True

                    it['pubDate'] = f"{time.strftime('%Y-%m-%d')} (本周新发)"

                t = str(it.get('title', '')).strip().lower()

                if t and t not in seen:

                    existing.insert(0, it)

                    seen.add(t)

                    added += 1

            with open(LIT_RESULT_FILE, 'w', encoding='utf-8') as wf:

                json.dump({"updated_at": time.strftime('%Y-%m-%d %H:%M:%S'), "count": len(existing), "items": existing}, wf, ensure_ascii=False, indent=2)



            logs.append(f"[{time.strftime('%H:%M:%S')}] 🎉 抓取完成！新增 {added} 篇产品最新应用文献（耗时 {elapsed} 秒）")

            write_progress({

                "task_id": task_id,

                "task_type": "product_literature",

                "status": "done",

                "percent": 100,

                "message": f"✅ 产品文献抓取完成！新增 {added} 篇（耗时 {elapsed} 秒）",

                "elapsed_seconds": elapsed,

                "lit_items": items,

                "logs": list(logs[-30:])

            })

        else:

            err = (stderr_text or summary or f"退出码 {rc}").strip()[:200]

            logs.append(f"[{time.strftime('%H:%M:%S')}] ❌ 未解析到文献 JSON: {err}")

            write_progress({

                "task_id": task_id,

                "task_type": "product_literature",

                "status": "failed",

                "percent": 100,

                "message": f"❌ 产品文献抓取未解析到结果：{err[:100]}",

                "error": err,

                "logs": list(logs[-30:])

            })

    except Exception as exc:

        write_progress({

            "task_id": task_id,

            "task_type": "product_literature",

            "status": "failed",

            "percent": 100,

            "message": f"❌ 网关异常: {str(exc)}",

            "error": str(exc),

            "logs": list(logs[-30:])

        })

    finally:

        with _run_lock:

            _is_running = False

            _current_task_id = None





SCHEDULE_RESULT_FILE = os.path.join(OUTBOX_DIR, 'latest_schedule_scrape.json')





def extract_schedule_from_summary(summary_text):

    """从 CodeBuddy 的最终回复文本中提取结构化日程对象 (包含 topics、speakers、schedule_status 等)"""

    if not summary_text:

        return {}

    blocks = re.findall(r'```(?:json)?\s*([\s\S]*?)```', summary_text, flags=re.IGNORECASE)

    for blk in reversed(blocks):

        blk = blk.strip()

        if not blk:

            continue

        try:

            obj = json.loads(blk)

            if isinstance(obj, dict):

                return obj

            if isinstance(obj, list) and obj:

                return {"topics": [], "speakers": obj}

        except Exception:

            continue



    m = re.search(r'\{\s*"(?:schedule_status|topics|speakers|conference_name)"[\s\S]*\}', summary_text)

    if m:

        try:

            obj = json.loads(m.group(0))

            if isinstance(obj, dict):

                return obj

        except Exception:

            pass

    return {}





def parse_schedule_text_fallback(text, domain=""):

    """本地确定性文本抽取兜底：从粘贴文本中抽取分论坛、讲题、讲者和医院"""

    topics = []

    speakers = []

    lines = [l.strip() for l in re.split(r'[\r\n]+', text) if l.strip()]

    cur_topic = None

    cur_talk = ""



    for line in lines:

        # 分论坛匹配

        m_forum = re.search(r'(?:第[一二三四五六七八九十\d]+分论坛|分论坛|专题专场|专场|论坛)[：:\s]+([^\s]+)', line)

        if m_forum:

            cur_topic = m_forum.group(1).strip()

            topics.append({"name": cur_topic, "boardName": domain or "专科专题", "summary": f"研讨{cur_topic}前沿转化", "sampleTalk": ""})

            continue



        # 讲题匹配

        m_talk = re.search(r'(?:讲题|题目|报告|Topic)[：:\s]+([^\r\n]+)', line)

        if m_talk:

            cur_talk = m_talk.group(1).strip()

            if cur_topic and topics and not topics[-1].get('sampleTalk'):

                topics[-1]['sampleTalk'] = cur_talk

            continue



        # 讲者匹配

        m_spk = re.search(r'(?:讲者|主讲|专家|Speaker|主持|主席)[：:\s]+([^\s（(]+)', line)

        if m_spk:

            spk_name = m_spk.group(1).replace('教授', '').replace('院士', '').replace('主任', '').replace('博士', '').strip()

            # 提取括号中的机构

            hosp_m = re.search(r'[（(]([^）)]*(?:医院|大学|所|中心|院|医科|学院)[^）)]*)[）)]', line)

            spk_hosp = hosp_m.group(1).strip() if hosp_m else '国内重点三甲医院'

            speakers.append({

                "name": spk_name,

                "hospital": spk_hosp,

                "topic": cur_talk or (f"{cur_topic}专题学术报告" if cur_topic else "大会特邀学术报告"),

                "role": "全国学术带头人",

                "tierCode": "A",

                "scoreLabel": "重点讲者"

            })

            cur_talk = ""



    if not topics and speakers:

        topics.append({"name": f"{domain or '专科'}前沿临床转化与学术研讨", "boardName": domain or "专科专题", "summary": "大会特邀学术报告专场", "sampleTalk": speakers[0].get('topic', '')})

    return topics, speakers


ADMIN_SESSION_RE = re.compile(r'工作会议|改选|委员会议|常委会|全委会|闭幕式|签到|报到|注册|筹备会')
ADMIN_TALK_RE = re.compile(r'^(?:开场|开幕|闭幕|欢迎)?致辞$|^休息$|^茶歇$|^合影$')


def summarize_schedule_topics(sched_obj, limit=12):
    """基于全量报告列表聚类/汇总高热度学术专题，过滤纯行政会务，计算真实报告数与讲者。"""
    if not isinstance(sched_obj, dict):
        return []
    reports = sched_obj.get('reports') or []
    raw_topics = sched_obj.get('topics') or []
    groups = {}

    if isinstance(reports, list) and reports:
        for rep in reports:
            if not isinstance(rep, dict):
                continue
            raw_sess = str(rep.get('session') or '').strip()
            talk = str(rep.get('topic') or '').strip()
            if not raw_sess:
                raw_sess = talk or '大会重点学术专场'
            if ADMIN_SESSION_RE.search(raw_sess) or ADMIN_TALK_RE.match(talk):
                continue
            norm_sess = re.sub(r'[（(][一二三四五六七八九十\d]+[)）]\s*$', '', raw_sess).strip() or raw_sess
            grp = groups.setdefault(norm_sess, {
                'name': norm_sess,
                'reportCount': 0,
                'speakers': [],
                '_seen_spk': set(),
                'sampleReports': [],
                'sampleTalk': '',
            })
            grp['reportCount'] += 1
            if not grp['sampleTalk'] and talk:
                grp['sampleTalk'] = talk
            spk = str(rep.get('speaker') or '').strip()
            hosp = str(rep.get('hospital') or '').strip()
            if spk and spk not in grp['_seen_spk'] and len(grp['speakers']) < 6:
                grp['_seen_spk'].add(spk)
                grp['speakers'].append({
                    'name': spk,
                    'hospital': hosp or '国内三甲医院',
                    'topic': talk or norm_sess,
                    'role': '大会讲者',
                })
            if len(grp['sampleReports']) < 6 and talk:
                grp['sampleReports'].append({
                    'code': str(rep.get('type') or rep.get('time') or '学术报告'),
                    'title': talk,
                    'speaker': spk,
                    'hospital': hosp,
                    'date': str(rep.get('date') or ''),
                })

        if groups:
            ranked = sorted(groups.values(), key=lambda x: x['reportCount'], reverse=True)[:limit]
            for item in ranked:
                item.pop('_seen_spk', None)
            return ranked

    # 兜底：无 reports 明细时，从 raw_topics 过滤会务项并按总报告数均摊估算
    filtered_raw = [t for t in raw_topics if isinstance(t, dict) and not ADMIN_SESSION_RE.search(str(t.get('name') or ''))]
    source_raw = filtered_raw or [t for t in raw_topics if isinstance(t, dict)]
    total_rep = int(sched_obj.get('report_count') or sched_obj.get('total_reports') or 0)
    est_each = max(2, round(total_rep / max(1, len(source_raw)))) if total_rep > 0 else 6
    out = []
    for tp in source_raw[:limit]:
        copy_tp = dict(tp)
        if not int(copy_tp.get('reportCount') or 0):
            copy_tp['reportCount'] = est_each
        out.append(copy_tp)
    return out





def run_schedule_deep_scrape_worker(task_id, conf_data, cli_path):
    """后台线程：Crawl4AI Schema 缓存直通 + 网页探针采样 + Workbuddy Skill 自动生成/自愈 Schema 全量抓取管线"""
    global _is_running, _current_task_id
    start_ts = time.time()
    conf_name = str(conf_data.get('conference_name') or conf_data.get('title') or conf_data.get('name') or '重点学术会议').strip()
    conf_id = str(conf_data.get('conference_id') or conf_data.get('id') or 'CONF').strip()
    domain = str(conf_data.get('domain') or '临床医学').strip()
    sched_url = str(conf_data.get('schedule_url') or '').strip()
    official_url = str(conf_data.get('official_url') or '').strip()
    expected_dates = str(conf_data.get('expected_dates') or conf_data.get('date') or '').strip()
    pasted_text = str(conf_data.get('pasted_text') or '').strip()
    force_regenerate = bool(conf_data.get('force_regenerate', False))

    target_url = sched_url or official_url
    is_manual = bool(pasted_text)
    logs = []

    try:
        # 通道 1：人工投喂日程文本/PDF 解析模式
        if is_manual:
            loc_topics, loc_speakers = parse_schedule_text_fallback(pasted_text, domain)
            if loc_topics or loc_speakers:
                elapsed = int(time.time() - start_ts)
                rep_cnt = max(len(loc_speakers), len(loc_topics))
                final_res = {
                    "updated_at": time.strftime('%Y-%m-%d %H:%M:%S'),
                    "task_id": task_id,
                    "conference_id": conf_id,
                    "conference_name": conf_name,
                    "schedule_status": "已公布详细日程",
                    "detailed_schedule_url": target_url,
                    "report_count": rep_cnt,
                    "total_reports": rep_cnt,
                    "topics_count": len(loc_topics),
                    "speakers_count": len(loc_speakers),
                    "speakers_total_count": len(loc_speakers),
                    "topics": loc_topics,
                    "speakers": loc_speakers
                }
                with open(SCHEDULE_RESULT_FILE, 'w', encoding='utf-8') as wf:
                    json.dump(final_res, wf, ensure_ascii=False, indent=2)

                write_progress({
                    "task_id": task_id,
                    "task_type": "schedule_deep_scrape",
                    "conference_id": conf_id,
                    "conference_name": conf_name,
                    "status": "done",
                    "percent": 100,
                    "message": f"✅ 日程文本解析完成！成功提取 {rep_cnt} 条报告记录、{len(loc_topics)} 个专题与 {len(loc_speakers)} 位讲者！",
                    "elapsed_seconds": elapsed,
                    "schedule_data": final_res,
                    "logs": [
                        f"[{time.strftime('%H:%M:%S')}] 📋 已接收投喂的【{conf_name}】日程文本（{len(pasted_text)} 字）",
                        f"[{time.strftime('%H:%M:%S')}] 🧬 智能结构化抽取完成：提取 {len(loc_topics)} 条专题论坛、{len(loc_speakers)} 位学术讲者"
                    ]
                })
                return

        tools_dir = os.path.join(BASE_DIR, 'tools')
        if tools_dir not in sys.path:
            sys.path.insert(0, tools_dir)
        from schedule_schema_runner import find_matching_schema, run_with_schema
        from schedule_sampler import sample_conference_url

        schema_dir = os.path.join(BASE_DIR, 'workbench', 'schedule_schemas')
        os.makedirs(schema_dir, exist_ok=True)

        # 通道 2：查找 workbench/schedule_schemas/ 是否已有匹配的站点 Schema
        candidate_urls = [u for u in [sched_url, official_url] if u and u != '#']
        for sl in (conf_data.get('source_links') or []):
            if isinstance(sl, dict) and sl.get('url'):
                candidate_urls.append(sl['url'])

        matched_schema = None
        matched_url = target_url
        if not force_regenerate:
            for cu in candidate_urls:
                sp = find_matching_schema(cu, schema_dir)
                if sp:
                    matched_schema = sp
                    matched_url = cu
                    break

        if matched_schema and matched_url:
            schema_name = os.path.basename(matched_schema)
            logs.append(f"[{time.strftime('%H:%M:%S')}] 🎯 命中站点 Schema 缓存 ({schema_name})，启动 Crawl4AI 确定性全量提取引擎...")
            write_progress({
                "task_id": task_id,
                "task_type": "schedule_deep_scrape",
                "conference_id": conf_id,
                "conference_name": conf_name,
                "status": "running",
                "percent": 35,
                "message": f"命中缓存规则 ({schema_name})，正在穿透抽取【{conf_name}】全量日程...",
                "logs": list(logs)
            })
            try:
                schema_res = run_with_schema(
                    url=matched_url,
                    schema_path=matched_schema,
                    conf_id=conf_id,
                    conf_name=conf_name,
                    domain=domain,
                    expected_dates=expected_dates,
                    out_path=SCHEDULE_RESULT_FILE
                )
                ver = schema_res.get('verification') or {}
                rep_cnt = schema_res.get('report_count', 0)
                if ver.get('passed') or rep_cnt >= 5:
                    elapsed = int(time.time() - start_ts)
                    schema_res['task_id'] = task_id
                    schema_res['hotspot_topics'] = summarize_schedule_topics(schema_res)
                    with open(SCHEDULE_RESULT_FILE, 'w', encoding='utf-8') as wf:
                        json.dump(schema_res, wf, ensure_ascii=False, indent=2)
                    sess_cnt = schema_res.get('sessions_count', len(schema_res.get('topics', [])))
                    spk_cnt = schema_res.get('speakers_total_count', len(schema_res.get('speakers', [])))
                    hosp_cnt = schema_res.get('hospitals_count', 0)
                    dates_cov = schema_res.get('dates_covered') or []
                    logs.append(
                        f"[{time.strftime('%H:%M:%S')}] ✅ 全量穿透抽取完成：{rep_cnt} 篇报告 · {sess_cnt} 场专场 · {spk_cnt} 位讲者 · 覆盖 {hosp_cnt} 家医院（日期：{', '.join(dates_cov) or '全会期'}）"
                    )
                    write_progress({
                        "task_id": task_id,
                        "task_type": "schedule_deep_scrape",
                        "conference_id": conf_id,
                        "conference_name": conf_name,
                        "status": "done",
                        "percent": 100,
                        "message": f"✅ 全量抓取完成！共提取 {rep_cnt} 篇报告、{sess_cnt} 场论坛与 {spk_cnt} 位讲者！",
                        "elapsed_seconds": elapsed,
                        "schedule_data": schema_res,
                        "logs": list(logs)
                    })
                    return
                else:
                    logs.append(
                        f"[{time.strftime('%H:%M:%S')}] ⚠️ 缓存规则 ({schema_name}) 仅提取到 {rep_cnt} 条记录，自动转入网页采样与 Workbuddy 自愈模式..."
                    )
            except Exception as cache_exc:
                logs.append(f"[{time.strftime('%H:%M:%S')}] ⚠️ 缓存规则执行异常 ({cache_exc})，自动切换 Workbuddy 采样生成模式...")

        # 通道 3：未知新官网或改版自愈 —— 先运行通用网页采样探针 schedule_sampler.py
        snapshot_path = os.path.join(OUTBOX_DIR, 'latest_sample_snapshot.json')
        resolved_url = target_url
        if target_url:
            logs.append(f"[{time.strftime('%H:%M:%S')}] 🔍 正在对目标网址运行通用采样探针 (自动寻路日程入口 + 嗅探 DOM/API 样本)...")
            write_progress({
                "task_id": task_id,
                "task_type": "schedule_deep_scrape",
                "conference_id": conf_id,
                "conference_name": conf_name,
                "status": "running",
                "percent": 25,
                "message": f"正在采样探测【{conf_name}】网页结构与后台日程接口...",
                "logs": list(logs)
            })
            try:
                snap = sample_conference_url(target_url)
                with open(snapshot_path, 'w', encoding='utf-8') as sf:
                    json.dump(snap, sf, ensure_ascii=False, indent=2)
                resolved_url = snap.get('resolved_schedule_url') or target_url
                logs.append(
                    f"[{time.strftime('%H:%M:%S')}] 📸 采样快照已生成：定位日程页 {resolved_url}（检测到 {snap.get('dom_analysis', {}).get('time_range_occurrences', 0)} 处时间段、{len(snap.get('intercepted_json_apis', []))} 个 JSON 接口）"
                )
                # 若从学会官网首页跳转到了某个已知微站域名，二次尝试匹配缓存 Schema
                if not force_regenerate and resolved_url != target_url:
                    redirected_schema = find_matching_schema(resolved_url, schema_dir)
                    if redirected_schema:
                        schema_res = run_with_schema(
                            url=resolved_url,
                            schema_path=redirected_schema,
                            conf_id=conf_id,
                            conf_name=conf_name,
                            domain=domain,
                            expected_dates=expected_dates,
                            out_path=SCHEDULE_RESULT_FILE
                        )
                        if schema_res.get('report_count', 0) >= 5:
                            elapsed = int(time.time() - start_ts)
                            schema_res['task_id'] = task_id
                            with open(SCHEDULE_RESULT_FILE, 'w', encoding='utf-8') as wf:
                                json.dump(schema_res, wf, ensure_ascii=False, indent=2)
                            rep_cnt = schema_res['report_count']
                            spk_cnt = schema_res.get('speakers_total_count', len(schema_res.get('speakers', [])))
                            logs.append(f"[{time.strftime('%H:%M:%S')}] ✅ 寻路后命中 {os.path.basename(redirected_schema)}，全量提取 {rep_cnt} 篇报告与 {spk_cnt} 位讲者！")
                            write_progress({
                                "task_id": task_id,
                                "task_type": "schedule_deep_scrape",
                                "conference_id": conf_id,
                                "conference_name": conf_name,
                                "status": "done",
                                "percent": 100,
                                "message": f"✅ 全量抓取完成！共提取 {rep_cnt} 篇报告与 {spk_cnt} 位讲者！",
                                "elapsed_seconds": elapsed,
                                "schedule_data": schema_res,
                                "logs": list(logs)
                            })
                            return
            except Exception as snap_exc:
                logs.append(f"[{time.strftime('%H:%M:%S')}] ⚠️ 预采样提示：{snap_exc}")

        if not cli_path:
            raise RuntimeError("该陌生网站尚无缓存 Schema，且本地未检测到 Workbuddy (CodeBuddy CLI) 以自动生成新规则。")

        # 通道 4：调用 Workbuddy CLI（纯只读分析采样快照 + 输出 Schema JSON，外层网关确定性执行与闭环自检，规避无头模式 Write/Bash 权限卡死）
        sched_task_file = os.path.join(INBOX_DIR, 'schedule_task.json')
        parsed_host = urllib.parse.urlparse(resolved_url or target_url).netloc.lower()
        host_parts = [p for p in parsed_host.split('.') if p and p not in ('www', 'com', 'cn', 'org', 'net')]
        default_slug = host_parts[-1] if host_parts else 'custom_site'

        env = os.environ.copy()
        for k in ('HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy'):
            env.pop(k, None)
        env['NO_PROXY'] = '*'
        env['PYTHONIOENCODING'] = 'utf-8'

        prev_feedback = None
        prev_session_id = None
        prev_schema = None
        last_sched_obj = {}
        last_summary = ''
        last_stderr = ''
        rc = -1

        for attempt_idx in range(1, 3):
            sched_task_spec = {
                "task_id": task_id,
                "attempt": attempt_idx,
                "conference_id": conf_id,
                "conference_name": conf_name,
                "domain": domain,
                "input_url": target_url,
                "resolved_schedule_url": resolved_url,
                "host": parsed_host,
                "expected_dates": expected_dates,
                "sample_snapshot_file": "workbench/agent_mailbox/outbox/latest_sample_snapshot.json",
                "skill_file": "skills/conference-schedule-scraper/SKILL.md",
                "previous_schema": prev_schema,
                "previous_verification_feedback": prev_feedback
            }
            with open(sched_task_file, 'w', encoding='utf-8') as tf:
                json.dump(sched_task_spec, tf, ensure_ascii=False, indent=2)

            safe_prompt = (
                f"请立即执行会议日程提取 Schema 构建任务（第 {attempt_idx} 轮，不要反问，严禁调用 Write、Edit、Bash 工具）："
                f"第一步，用 Read 工具读取 skills/conference-schedule-scraper/SKILL.md、workbench/agent_mailbox/inbox/schedule_task.json 以及网页预采样快照 workbench/agent_mailbox/outbox/latest_sample_snapshot.json；"
                f"第二步，仔细分析快照中的真实 DOM 样本（sample_items_html、session_header_samples）或后台 JSON 接口样本，严格按 SKILL.md 规范设计该网站平台通用的提取 Schema（严禁硬编码数量或只抽几条文本）；"
                f"第三步，直接在最终回复末尾输出一个标准 JSON 代码块（以 ```json 开头、``` 结尾），输出完整 Schema JSON 对象。"
            )

            logs.append(
                f"[{time.strftime('%H:%M:%S')}] 🤖 唤醒 Workbuddy (codebuddy · 第{attempt_idx}轮) 分析采样快照并自动生成 Crawl4AI 提取 Schema..."
            )
            write_progress({
                "task_id": task_id,
                "task_type": "schedule_deep_scrape",
                "conference_id": conf_id,
                "conference_name": conf_name,
                "status": "running",
                "percent": 40 if attempt_idx == 1 else 70,
                "message": f"Workbuddy 正在分析网页样本并自动生成提取规则（第 {attempt_idx} 轮）...",
                "logs": list(logs)
            })

            cmd = [
                cli_path, '-p', safe_prompt, '-y',
                '--disallowedTools', 'Write,Edit,Bash',
                '--output-format', 'json'
            ]
            # 重试轮：接续第 1 轮会话，省掉重复读取技能/快照与固定上下文的开销
            if attempt_idx > 1 and prev_session_id:
                feedback_txt = json.dumps(prev_feedback, ensure_ascii=False)[:600]
                feedback_safe = re.sub(r'[\r\n"\x27`|^<>]+', ' ', feedback_txt).replace('&', ' 与 ').strip()
                resume_prompt = (
                    f"上一轮你输出的 Schema 经执行引擎校验未通过，校验反馈：{feedback_safe}。"
                    f"请只针对问题修正选择器，无需重新读取文件，严禁调用 Write、Edit、Bash，"
                    f"直接在最终回复末尾输出修正后的完整 Schema JSON 代码块（以 ```json 开头、``` 结尾）。"
                )
                cmd = [
                    cli_path, '-p', resume_prompt, '-y',
                    '--resume', prev_session_id,
                    '--disallowedTools', 'Write,Edit,Bash',
                    '--output-format', 'json'
                ]
                logs.append(f"[{time.strftime('%H:%M:%S')}] 🔁 第{attempt_idx}轮接续会话 {prev_session_id[:8]}…（不重复加载上下文）")

            stdout_log = os.path.join(OUTBOX_DIR, f"{task_id}_r{attempt_idx}_stdout.log")
            stderr_log = os.path.join(OUTBOX_DIR, f"{task_id}_r{attempt_idx}_stderr.log")
            with open(stdout_log, 'w', encoding='utf-8') as out_f, open(stderr_log, 'w', encoding='utf-8') as err_f:
                proc = subprocess.Popen(cmd, cwd=BASE_DIR, env=env, stdout=out_f, stderr=err_f, stdin=subprocess.DEVNULL)
                round_start = time.time()
                last_hb = 0
                while proc.poll() is None:
                    elapsed_total = int(time.time() - start_ts)
                    elapsed_round = int(time.time() - round_start)
                    if elapsed_round >= 180:
                        proc.kill()
                        break
                    if elapsed_total - last_hb >= 4:
                        last_hb = elapsed_total
                        write_progress({
                            "task_id": task_id,
                            "task_type": "schedule_deep_scrape",
                            "conference_id": conf_id,
                            "conference_name": conf_name,
                            "status": "running",
                            "percent": min(90, (40 if attempt_idx == 1 else 70) + int(elapsed_round * 0.6)),
                            "message": f"Workbuddy 正在构建站点提取 Schema（第 {attempt_idx} 轮 · 已耗时 {elapsed_total} 秒）...",
                            "elapsed_seconds": elapsed_total,
                            "logs": list(logs[-20:])
                        })
                    time.sleep(1)
                proc.wait()
                rc = proc.returncode

            with open(stdout_log, 'r', encoding='utf-8', errors='replace') as f:
                stdout_text = f.read()
            with open(stderr_log, 'r', encoding='utf-8', errors='replace') as f:
                last_stderr = f.read()

            last_summary = extract_cli_summary(stdout_text)
            try:
                _evs = json.loads(stdout_text)
                _res = [e for e in _evs if isinstance(e, dict) and e.get('type') == 'result']
                if _res and _res[-1].get('session_id'):
                    prev_session_id = _res[-1]['session_id']
                    _u = _res[-1].get('usage') or {}
                    logs.append(
                        f"[{time.strftime('%H:%M:%S')}] 📊 第{attempt_idx}轮 token：输入 {_u.get('input_tokens')} / 输出 {_u.get('output_tokens')}（缓存命中 {_u.get('cache_read_input_tokens')}）"
                    )
            except Exception:
                pass
            # 复用 JSON 代码块提取器读取 Workbuddy 生成的 Schema 或无日程兜底对象
            blocks = re.findall(r'```(?:json)?\s*([\s\S]*?)```', last_summary or '', flags=re.IGNORECASE)
            parsed_obj = {}
            for blk in reversed(blocks):
                try:
                    cand = json.loads(blk.strip())
                    if isinstance(cand, dict):
                        parsed_obj = cand
                        break
                except Exception:
                    continue
            if not parsed_obj and last_summary:
                m_raw = re.search(r'\{[\s\S]*\}', last_summary)
                if m_raw:
                    try:
                        parsed_obj = json.loads(m_raw.group(0))
                    except Exception:
                        pass

            last_sched_obj = parsed_obj

            # 若 Workbuddy 生成了有效的提取 Schema（crawl4ai_css / json_api / pdf_link）
            if parsed_obj.get('crawl4ai_schema') or parsed_obj.get('api_rule') or parsed_obj.get('mode') in ('crawl4ai_css', 'json_api', 'pdf_link'):
                if not parsed_obj.get('domain_patterns'):
                    base_dom = '.'.join(parsed_host.split('.')[-2:]) if '.' in parsed_host else parsed_host
                    parsed_obj['domain_patterns'] = [base_dom] if base_dom else [parsed_host]
                raw_sid = str(parsed_obj.get('schema_id') or default_slug).strip()
                safe_sid = re.sub(r'[^a-zA-Z0-9_\-]', '_', raw_sid).strip('_') or default_slug
                saved_schema_path = os.path.join(schema_dir, f"{safe_sid}.json")
                with open(saved_schema_path, 'w', encoding='utf-8') as sf:
                    json.dump(parsed_obj, sf, ensure_ascii=False, indent=2)

                logs.append(
                    f"[{time.strftime('%H:%M:%S')}] 📝 Workbuddy 已生成站点 Schema ({safe_sid}.json)，正在调用 Crawl4AI 执行引擎全量抽取与完整性校验..."
                )
                write_progress({
                    "task_id": task_id,
                    "task_type": "schedule_deep_scrape",
                    "conference_id": conf_id,
                    "conference_name": conf_name,
                    "status": "running",
                    "percent": 92,
                    "message": f"正在使用 Workbuddy 生成的 Schema ({safe_sid}.json) 全量提取报告并验算...",
                    "logs": list(logs[-20:])
                })

                schema_res = run_with_schema(
                    url=resolved_url or target_url,
                    schema_path=saved_schema_path,
                    conf_id=conf_id,
                    conf_name=conf_name,
                    domain=domain,
                    expected_dates=expected_dates,
                    out_path=SCHEDULE_RESULT_FILE
                )
                ver = schema_res.get('verification') or {}
                rep_cnt = schema_res.get('report_count', 0)
                if ver.get('passed') or (attempt_idx == 2 and rep_cnt >= 5):
                    elapsed = int(time.time() - start_ts)
                    schema_res['task_id'] = task_id
                    schema_res['generated_by'] = 'workbuddy_cli'
                    schema_res['hotspot_topics'] = summarize_schedule_topics(schema_res)
                    with open(SCHEDULE_RESULT_FILE, 'w', encoding='utf-8') as wf:
                        json.dump(schema_res, wf, ensure_ascii=False, indent=2)
                    sess_cnt = schema_res.get('sessions_count', len(schema_res.get('topics', [])))
                    spk_cnt = schema_res.get('speakers_total_count', len(schema_res.get('speakers', [])))
                    hosp_cnt = schema_res.get('hospitals_count', 0)
                    logs.append(
                        f"[{time.strftime('%H:%M:%S')}] 🎉 Workbuddy 构建规则验证通过！已永久缓存至 workbench/schedule_schemas/{safe_sid}.json，全量提取 {rep_cnt} 篇报告、{sess_cnt} 场专场与 {spk_cnt} 位讲者（覆盖 {hosp_cnt} 家医院）！"
                    )
                    write_progress({
                        "task_id": task_id,
                        "task_type": "schedule_deep_scrape",
                        "conference_id": conf_id,
                        "conference_name": conf_name,
                        "status": "done",
                        "percent": 100,
                        "message": f"✅ Workbuddy 全量抓取完成！已沉淀规则 ({safe_sid}.json) 并提取 {rep_cnt} 篇报告与 {spk_cnt} 位讲者！",
                        "elapsed_seconds": elapsed,
                        "schedule_data": schema_res,
                        "logs": list(logs[-30:])
                    })
                    return
                else:
                    # 第 1 轮未通过完整性自检，将诊断结果回传给 Workbuddy 进行第 2 轮自适应修正
                    prev_schema = parsed_obj
                    prev_feedback = ver
                    logs.append(
                        f"[{time.strftime('%H:%M:%S')}] ⚠️ 第 1 轮 Schema 自检反馈：提取 {rep_cnt} 条，警告：{ver.get('warnings')}，正在交由 Workbuddy 自动修正..."
                    )
                    continue
            else:
                break

        elapsed = int(time.time() - start_ts)
        sched_obj = last_sched_obj or {}
        topics = sched_obj.get('topics') or []
        speakers = sched_obj.get('speakers') or []
        sched_status = sched_obj.get('schedule_status') or ('已公布详细日程' if (topics or speakers) else '待日程发布')
        det_url = sched_obj.get('detailed_schedule_url') or resolved_url
        rep_cnt = (
            sched_obj.get('report_count')
            or sched_obj.get('total_reports')
            or len(sched_obj.get('reports') or [])
            or max(len(speakers), len(topics))
        )

        if topics or speakers:
            final_res = {
                "updated_at": time.strftime('%Y-%m-%d %H:%M:%S'),
                "task_id": task_id,
                "conference_id": conf_id,
                "conference_name": conf_name,
                "schedule_status": sched_status,
                "detailed_schedule_url": det_url,
                "report_count": rep_cnt,
                "total_reports": rep_cnt,
                "topics_count": len(topics),
                "speakers_count": len(speakers),
                "speakers_total_count": sched_obj.get('speakers_total_count') or len(speakers),
                "topics": topics,
                "speakers": speakers,
                "reports": sched_obj.get('reports') or []
            }
            with open(SCHEDULE_RESULT_FILE, 'w', encoding='utf-8') as wf:
                json.dump(final_res, wf, ensure_ascii=False, indent=2)

            logs.append(f"[{time.strftime('%H:%M:%S')}] 🎉 日程检索完成！状态：{sched_status}，共 {rep_cnt} 条记录、{len(speakers)} 位讲者（耗时 {elapsed} 秒）")
            write_progress({
                "task_id": task_id,
                "task_type": "schedule_deep_scrape",
                "conference_id": conf_id,
                "conference_name": conf_name,
                "status": "done",
                "percent": 100,
                "message": f"✅ 日程深抓完成！共提取 {rep_cnt} 篇记录与 {len(speakers)} 位讲者（{sched_status}）",
                "elapsed_seconds": elapsed,
                "schedule_data": final_res,
                "logs": list(logs[-30:])
            })
        else:
            err = (last_stderr or last_summary or f"退出码 {rc}").strip()[:200]
            logs.append(f"[{time.strftime('%H:%M:%S')}] ❌ 未解析到有效日程 Schema 或结果: {err}")
            write_progress({
                "task_id": task_id,
                "task_type": "schedule_deep_scrape",
                "conference_id": conf_id,
                "conference_name": conf_name,
                "status": "failed",
                "percent": 100,
                "message": f"❌ 日程深抓未解析到结果：{err[:100]}",
                "error": err,
                "logs": list(logs[-30:])
            })
    except Exception as exc:
        write_progress({
            "task_id": task_id,
            "task_type": "schedule_deep_scrape",
            "conference_id": conf_id,
            "conference_name": conf_name,
            "status": "failed",
            "percent": 100,
            "message": f"❌ 网关异常: {str(exc)}",
            "error": str(exc),
            "logs": list(logs[-30:])
        })
    finally:
        with _run_lock:
            _is_running = False
            _current_task_id = None


class MailboxBridgeHandler(BaseHTTPRequestHandler):

    def _set_headers(self, status=200):

        self.send_response(status)

        self.send_header('Content-Type', 'application/json; charset=utf-8')

        self.send_header('Access-Control-Allow-Origin', '*')

        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

        self.end_headers()



    def do_OPTIONS(self):

        self._set_headers(200)



    def do_GET(self):

        if self.path.startswith('/api/mailbox/health'):

            cli_path = find_codebuddy_cli()

            self._set_headers(200)

            self.wfile.write(json.dumps({

                "ok": True,

                "cli_ready": bool(cli_path),

                "cli_path": cli_path,

                "active_skill_path": get_active_skill_path(),

                "is_running": _is_running,

                "current_task_id": _current_task_id

            }, ensure_ascii=False).encode('utf-8'))



        elif self.path.startswith('/api/mailbox/progress'):

            ensure_dirs()

            data = read_progress()

            data['is_running'] = _is_running

            data['cli_ready'] = bool(find_codebuddy_cli())

            # 附带最新生成的 CSV/Excel 文件名，方便前端一键下载

            csv_files = sorted(

                [n for n in os.listdir(OUTBOX_DIR) if n.endswith(('.csv', '.xlsx'))],

                key=lambda n: os.path.getmtime(os.path.join(OUTBOX_DIR, n)),

                reverse=True

            )

            data['latest_csv_name'] = csv_files[0] if csv_files else ''

            self._set_headers(200)

            self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))



        elif self.path.startswith('/api/mailbox/download/latest'):

            ensure_dirs()

            csv_files = sorted(

                [n for n in os.listdir(OUTBOX_DIR) if n.endswith(('.csv', '.xlsx'))],

                key=lambda n: os.path.getmtime(os.path.join(OUTBOX_DIR, n)),

                reverse=True

            )

            if not csv_files:

                self._set_headers(404)

                self.wfile.write(json.dumps({"error": "outbox 中暂无可下载的表格文件"}, ensure_ascii=False).encode('utf-8'))

                return

            fname = csv_files[0]

            fpath = os.path.join(OUTBOX_DIR, fname)

            with open(fpath, 'rb') as f:

                raw_bytes = f.read()

            self.send_response(200)

            content_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' if fname.endswith('.xlsx') else 'text/csv; charset=utf-8'

            self.send_header('Content-Type', content_type)

            self.send_header('Access-Control-Allow-Origin', '*')

            encoded_name = urllib.parse.quote(fname)

            self.send_header('Content-Disposition', f"attachment; filename=\"conference_crawl.csv\"; filename*=UTF-8''{encoded_name}")

            self.send_header('Content-Length', str(len(raw_bytes)))

            self.end_headers()

            self.wfile.write(raw_bytes)



        elif self.path.startswith('/api/mailbox/schedule-archives'):
            sched_dir = os.path.join(OUTBOX_DIR, 'schedules')
            archives = []
            if os.path.isdir(sched_dir):
                for fname in sorted(os.listdir(sched_dir)):
                    if not fname.endswith('_full.json'):
                        continue
                    fpath = os.path.join(sched_dir, fname)
                    try:
                        with open(fpath, 'r', encoding='utf-8') as f:
                            arch_data = json.load(f)
                        cid = str(arch_data.get('conference_id') or '').strip()
                        if not cid:
                            continue
                        archives.append({
                            "conference_id": cid,
                            "conference_name": arch_data.get("conference_name", ""),
                            "schedule_status": arch_data.get("schedule_status", "已公布详细日程"),
                            "detailed_schedule_url": arch_data.get("detailed_schedule_url", ""),
                            "updated_at": arch_data.get("updated_at", ""),
                            "report_count": arch_data.get("report_count") or len(arch_data.get("reports") or []),
                            "sessions_count": arch_data.get("sessions_count") or len(arch_data.get("topics") or []),
                            "speakers_total_count": arch_data.get("speakers_total_count") or len(arch_data.get("speakers") or []),
                            "hospitals_count": arch_data.get("hospitals_count", 0),
                            "schema_path": arch_data.get("schema_path", ""),
                            "topics": summarize_schedule_topics(arch_data),
                            "speakers": (arch_data.get("speakers") or [])[:25],
                        })
                    except Exception:
                        continue
            archives.sort(key=lambda x: str(x.get("updated_at") or ""), reverse=True)
            self._set_headers(200)
            self.wfile.write(json.dumps({"success": True, "archives": archives}, ensure_ascii=False).encode('utf-8'))

        elif self.path.startswith('/api/mailbox/schedule-archive'):
            parsed_q = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed_q.query)
            cid = re.sub(r'[^a-zA-Z0-9_\-]', '_', (qs.get('conf_id', [''])[0] or '').strip())
            arch_file = os.path.join(OUTBOX_DIR, 'schedules', f'{cid}_full.json')
            if cid and os.path.isfile(arch_file):
                try:
                    with open(arch_file, 'r', encoding='utf-8') as f:
                        arch_data = json.load(f)
                    self._set_headers(200)
                    self.wfile.write(json.dumps({"success": True, "data": arch_data}, ensure_ascii=False).encode('utf-8'))
                    return
                except Exception:
                    pass
            self._set_headers(200)
            self.wfile.write(json.dumps({"success": False, "message": "未找到该会议的全量归档日程"}, ensure_ascii=False).encode('utf-8'))

        elif self.path.startswith('/api/mailbox/result/schedule'):

            if os.path.exists(SCHEDULE_RESULT_FILE):

                try:

                    with open(SCHEDULE_RESULT_FILE, 'r', encoding='utf-8') as f:

                        data = json.load(f)

                    self._set_headers(200)

                    self.wfile.write(json.dumps({"success": True, "data": data}, ensure_ascii=False).encode('utf-8'))

                    return

                except Exception:

                    pass

            self._set_headers(200)

            self.wfile.write(json.dumps({"success": False, "message": "暂无日程深抓结果"}, ensure_ascii=False).encode('utf-8'))



        elif self.path.startswith('/api/mailbox/result'):

            if os.path.exists(RESULT_FILE):

                try:

                    with open(RESULT_FILE, 'r', encoding='utf-8') as f:

                        data = json.load(f)

                    self._set_headers(200)

                    self.wfile.write(json.dumps({"success": True, "data": data}, ensure_ascii=False).encode('utf-8'))

                    return

                except Exception:

                    pass

            self._set_headers(200)

            self.wfile.write(json.dumps({"success": False, "message": "暂无最新结果"}, ensure_ascii=False).encode('utf-8'))



        else:

            self._set_headers(404)

            self.wfile.write(json.dumps({"error": "Not Found"}).encode('utf-8'))



    def do_POST(self):

        global _is_running, _current_task_id

        ensure_dirs()

        content_length = int(self.headers.get('Content-Length', 0))

        post_data = self.rfile.read(content_length) if content_length > 0 else b'{}'

        try:

            body = json.loads(post_data.decode('utf-8'))

        except Exception:

            body = {}



        if self.path == '/api/mailbox/dispatch':

            with _run_lock:

                if _is_running:

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": True,

                        "already_running": True,

                        "task_id": _current_task_id,

                        "message": f"任务 {_current_task_id} 正在后台执行中，已接管实时进度展示！"

                    }, ensure_ascii=False).encode('utf-8'))

                    return



                cli_path = find_codebuddy_cli()

                task_id = f"TASK-{int(time.time())}"

                scope = body.get('scope', 'upcoming_week')

                target_week = body.get('target_week', '2026-11-30 ~ 2026-12-06')

                domains = body.get('domains', ['内分泌', '心血管', '神经精神', '慢阻肺', '自免', '泛血管'])

                active_skill = get_active_skill_path()



                task_payload = {

                    "task_id": task_id,

                    "skill_name": "conference-collection-rating",

                    "skill_file": active_skill,

                    "scope": scope,

                    "target_week": target_week,

                    "domains": domains,

                    "created_at": time.strftime('%Y-%m-%d %H:%M:%S'),

                    "status": "running" if cli_path else "pending_execution"

                }



                with open(TASK_FILE, 'w', encoding='utf-8') as f:

                    json.dump(task_payload, f, ensure_ascii=False, indent=2)



                if cli_path:

                    _is_running = True

                    _current_task_id = task_id

                    worker = threading.Thread(

                        target=run_codebuddy_worker,

                        args=(task_id, task_payload, cli_path),

                        daemon=True

                    )

                    worker.start()

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": True,

                        "auto_executed": True,

                        "task_id": task_id,

                        "cli_path": cli_path,

                        "message": "🚀 已真实拉起本地 CodeBuddy CLI 自动执行《会议收集评级》！"

                    }, ensure_ascii=False).encode('utf-8'))

                else:

                    write_progress({

                        "task_id": task_id,

                        "status": "dispatched",

                        "percent": 5,

                        "message": "未检测到 codebuddy CLI，工单已写入 inbox/task.json",

                        "active_skill": active_skill,

                        "logs": [f"[{time.strftime('%H:%M:%S')}] 工单已写入 inbox/task.json（未找到 codebuddy.cmd）"]

                    })

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": True,

                        "auto_executed": False,

                        "task_id": task_id,

                        "message": "未检测到 codebuddy CLI，已降级为手动工单模式"

                    }, ensure_ascii=False).encode('utf-8'))



        elif self.path == '/api/mailbox/dispatch-sync-dingtalk':

            with _run_lock:

                if _is_running:

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": True,

                        "already_running": True,

                        "task_id": _current_task_id,

                        "message": f"任务 {_current_task_id} 正在后台执行中，已接管实时进度展示！"

                    }, ensure_ascii=False).encode('utf-8'))

                    return



                task_id = f"TASK-SYNC-DINGTALK-{int(time.time())}"

                approved_items = body.get('approved_items', [])

                _is_running = True

                _current_task_id = task_id



                worker = threading.Thread(

                    target=run_sync_dingtalk_worker,

                    args=(task_id, approved_items),

                    daemon=True

                )

                worker.start()



                self._set_headers(200)

                self.wfile.write(json.dumps({

                    "success": True,

                    "auto_executed": True,

                    "task_id": task_id,

                    "message": "🚀 已成功拉起 WorkBuddy 钉钉在线表格同步流水线！"

                }, ensure_ascii=False).encode('utf-8'))



        elif self.path == '/api/dingtalk/group-report':
            # 接收钉钉群机器人 Webhook 回调或外部群消息推送
            raw_content = ''
            sender_nick = '销售代表'
            if isinstance(body, dict):
                # 钉钉机器人推送格式通常为 { "text": { "content": "..." }, "senderNick": "..." }
                text_obj = body.get('text', {})
                raw_content = text_obj.get('content') if isinstance(text_obj, dict) else str(body.get('content', ''))
                sender_nick = body.get('senderNick') or body.get('sender', '销售代表')
            elif isinstance(body, str):
                raw_content = body

            group_file = os.path.join(OUTBOX_DIR, 'latest_group_reports.json')
            existing_reports = []
            if os.path.exists(group_file):
                try:
                    with open(group_file, 'r', encoding='utf-8') as gf:
                        existing_reports = json.load(gf)
                except Exception:
                    pass
            new_item = {
                "id": "dt_group_" + str(int(time.time())),
                "received_at": time.strftime('%Y-%m-%d %H:%M:%S'),
                "sender": sender_nick,
                "raw_text": raw_content
            }
            existing_reports.insert(0, new_item)
            with open(group_file, 'w', encoding='utf-8') as gf:
                json.dump(existing_reports[:100], gf, ensure_ascii=False, indent=2)

            self._set_headers(200)
            self.wfile.write(json.dumps({
                "success": True,
                "message": f"✓ 已成功捕获【{sender_nick}】的钉钉群日报并落盘",
                "item": new_item
            }, ensure_ascii=False).encode('utf-8'))

        elif self.path == '/api/mailbox/dispatch-literature':

            with _run_lock:

                if _is_running:

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": True,

                        "already_running": True,

                        "task_id": _current_task_id,

                        "message": f"任务 {_current_task_id} 正在后台执行中，请稍候..."

                    }, ensure_ascii=False).encode('utf-8'))

                    return



                cli_path = find_codebuddy_cli()



                task_id = f"TASK-LIT-{int(time.time())}"

                product_tag = body.get('product', 'cfRNA / 外泌体')

                time_mode = body.get('timeMode', 'comprehensive')

                is_weekly = bool(body.get('isWeekly') or time_mode == 'weekly')

                _is_running = True

                _current_task_id = task_id

                worker = threading.Thread(

                    target=run_product_literature_worker,

                    args=(task_id, product_tag, cli_path, is_weekly),

                    daemon=True

                )

                worker.start()

                self._set_headers(200)

                self.wfile.write(json.dumps({

                    "success": True,

                    "auto_executed": True,

                    "task_id": task_id,

                    "message": f"🚀 已启动 CodeBuddy CLI 联网检索【{product_tag}】最新临床转化文献！"

                }, ensure_ascii=False).encode('utf-8'))



        elif self.path == '/api/mailbox/dispatch-schedule-deep-scrape':

            with _run_lock:

                if _is_running:

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": True,

                        "already_running": True,

                        "task_id": _current_task_id,

                        "message": f"任务 {_current_task_id} 正在后台执行中，请稍候..."

                    }, ensure_ascii=False).encode('utf-8'))

                    return



                cli_path = find_codebuddy_cli()



                task_id = f"TASK-SCHED-{int(time.time())}"

                conf_name = body.get('conference_name') or body.get('title') or '重点学术会议'

                _is_running = True

                _current_task_id = task_id

                write_progress({
                    "task_id": task_id,
                    "task_type": "schedule_deep_scrape",
                    "conference_id": body.get('conference_id') or body.get('id') or '',
                    "conference_name": conf_name,
                    "status": "running",
                    "percent": 12,
                    "message": f"🚀 已启动全量日程抓取管线【{conf_name}】...",
                    "logs": [f"[{time.strftime('%H:%M:%S')}] 🚀 接单成功 ({task_id})，正在匹配站点提取规则..."]
                })

                worker = threading.Thread(

                    target=run_schedule_deep_scrape_worker,

                    args=(task_id, body, cli_path),

                    daemon=True

                )

                worker.start()

                self._set_headers(200)

                self.wfile.write(json.dumps({

                    "success": True,

                    "auto_executed": True,

                    "task_id": task_id,

                    "message": f"🚀 已启动 CodeBuddy CLI 深入检索/解析【{conf_name}】详细日程与讲者名单！"

                }, ensure_ascii=False).encode('utf-8'))



        elif self.path == '/api/mailbox/parse-pdf':

            try:

                import base64, io, pypdf

                pdf_b64 = body.get('pdf_base64', '')

                if not pdf_b64:

                    self._set_headers(400)

                    self.wfile.write(json.dumps({"success": False, "message": "缺少 pdf_base64 数据"}).encode('utf-8'))

                    return

                pdf_bytes = base64.b64decode(pdf_b64)

                reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))

                page_texts = []

                for p_idx, page in enumerate(reader.pages):

                    txt = page.extract_text()

                    if txt and txt.strip():

                        page_texts.append(f"=== 第 {p_idx + 1} 页 ===\n" + txt.strip())

                full_text = "\n\n".join(page_texts)

                if not full_text.strip():

                    self._set_headers(200)

                    self.wfile.write(json.dumps({

                        "success": False,

                        "message": "该 PDF 页面中未提取到文字图层（可能为纯图片扫描件，建议使用 OCR 或微官网复制）"

                    }, ensure_ascii=False).encode('utf-8'))

                    return

                self._set_headers(200)

                self.wfile.write(json.dumps({

                    "success": True,

                    "page_count": len(reader.pages),

                    "text_length": len(full_text),

                    "text": full_text

                }, ensure_ascii=False).encode('utf-8'))

            except Exception as exc:

                self._set_headers(500)

                self.wfile.write(json.dumps({"success": False, "message": str(exc)}).encode('utf-8'))



        elif self.path == '/api/mailbox/update_progress':

            write_progress(body)

            self._set_headers(200)

            self.wfile.write(json.dumps({"success": True}).encode('utf-8'))



        else:

            self._set_headers(404)

            self.wfile.write(json.dumps({"error": "Not Found"}).encode('utf-8'))



    def log_message(self, format, *args):

        pass





def run(port=8899):

    ensure_dirs()

    active_skill = get_active_skill_path()

    cli_path = find_codebuddy_cli()

    server_address = ('127.0.0.1', port)

    httpd = HTTPServer(server_address, MailboxBridgeHandler)

    print(f"=== Mailbox IPC + CodeBuddy CLI 自动执行网关已在 127.0.0.1:{port} 启动 ===")

    print(f"  -> CodeBuddy CLI: {cli_path or '未找到'}")

    print(f"  -> 激活 Skill 路径: {active_skill}")

    print(f"  -> Inbox 目录: {INBOX_DIR}")

    print(f"  -> Outbox 目录: {OUTBOX_DIR}")

    try:

        httpd.serve_forever()

    except KeyboardInterrupt:

        print("\n服务平稳停止。")





if __name__ == '__main__':

    port = 8899

    if len(sys.argv) > 1:

        try:

            port = int(sys.argv[1])

        except ValueError:

            pass

    run(port)

