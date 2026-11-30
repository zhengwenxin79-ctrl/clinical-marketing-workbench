#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
通用会议日程确定性 Schema 执行引擎 (schedule_schema_runner.py)
--------------------------------------------------------------
基于 Crawl4AI (JsonCssExtractionStrategy) + JSON API 分页器 + PDF 解析器：
1. 接收任意会议 URL 与声明式 JSON Schema（由缓存命中或由 Workbuddy 采样生成）；
2. 零大模型输出 Token 消耗，毫秒/秒级全量抽取数百至上千条结构化报告、分论坛与讲者医院；
3. 内置完整性自检（校验报告总数、字段非空率、会期多日覆盖率），若网站改版失效自动返回校验失败信号触发自愈。
"""

import argparse
import glob
import html as html_mod
import json
import os
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from schedule_sampler import fetch_http_html, discover_schedule_links

DATE_RE = re.compile(r'(202\d[-/.]\d{1,2}[-/.]\d{1,2})')
NOISE_SPEAKER_PATTERNS = re.compile(
    r'^(?:待定|全体|茶歇|讨论|休息|午餐|晚餐|开幕式|闭幕式|合影|卫星会|未知|无|主持人?|讲者|评委|点评专家|团队)$'
)
TIER_A_HOSP_KEYWORDS = (
    '协和', '中日友好', '瑞金', '华西', '湘雅', '广州医科大学附属第一', '广医一院', '解放军总医院', '301',
    '北京大学第一', '北京大学人民', '北京大学第三', '北医三院', '复旦大学附属中山', '复旦大学附属华山',
    '上海市肺科', '上海交通大学医学院附属仁济', '上海市第六人民', '同济医院', '协和医院', '浙江大学医学院附属第二',
    '浙大二院', '邵逸夫', '江苏省人民', '鼓楼医院', '南方医院', '广东省人民', '中国医科大学附属第一',
    '北京朝阳医院', '北京安贞', '阜外医院', '北京天坛', '宣武医院', '齐鲁医院', '西京医院', '新桥医院'
)


def clean_text(val: str) -> str:
    if not val:
        return ''
    txt = html_mod.unescape(str(val))
    txt = re.sub(r'[\s\u3000]+', ' ', txt).strip()
    return txt


def clean_speaker_name(raw_name: str) -> tuple[str, bool]:
    """清洗讲者姓名，剥离职称后缀，返回 (纯姓名, 是否自带院士/主委等高阶头衔)。"""
    txt = clean_text(raw_name)
    if not txt:
        return '', False
    # 合并全角空格排版的中文姓名，如 "曹　雷" -> "曹雷"
    if re.fullmatch(r'[\u4e00-\u9fff·•\s]+', txt):
        txt = re.sub(r'\s+', '', txt)
    is_senior = any(k in txt for k in ('院士', '主委', '会长', '院长', '所长'))
    txt = re.sub(r'（[^）]*）|\([^)]*\)', '', txt)
    txt = re.sub(r'(?:教授|院士|主任医师|副主任医师|主任|博士|研究员|老师|医生|医师|团队)$', '', txt).strip()
    txt = txt.strip('·•:：,，;； ')
    if len(txt) < 2 or len(txt) > 18 or NOISE_SPEAKER_PATTERNS.match(txt):
        return '', False
    if re.search(r'\d{2,}', txt):
        return '', False
    return txt, is_senior


def normalize_speaker_entries(tk: dict) -> tuple[str, str, list[tuple[str, str]]]:
    """统一解析嵌套对象数组、字符串数组或扁平讲者字段，返回 (主讲者, 主医院, [(讲者, 医院), ...])。"""
    default_hosp = clean_text(tk.get('hospital') or '')
    sp_entries = tk.get('speakers')
    pairs = []
    if isinstance(sp_entries, list) and sp_entries:
        for item in sp_entries:
            if isinstance(item, dict):
                sp = clean_text(item.get('name') or item.get('speaker') or '')
                hp = clean_text(item.get('hospital') or default_hosp)
            else:
                sp = clean_text(str(item))
                hp = default_hosp
            if sp:
                pairs.append((sp, hp))
    elif isinstance(sp_entries, str) and sp_entries.strip():
        pairs.append((clean_text(sp_entries), default_hosp))

    if not pairs:
        sp = clean_text(tk.get('speaker') or '')
        if sp or default_hosp:
            pairs.append((sp, default_hosp))

    first_sp, first_hosp = pairs[0] if pairs else ('', default_hosp)
    return first_sp, first_hosp, pairs


def find_matching_schema(url: str, schema_dir: str) -> str | None:
    """根据 URL 域名在 workbench/schedule_schemas/ 中查找已缓存的站点 Schema。"""
    if not url or not os.path.isdir(schema_dir):
        return None
    host = urllib.parse.urlparse(url).netloc.lower()
    if not host:
        return None

    for path in sorted(glob.glob(os.path.join(schema_dir, '*.json'))):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                cfg = json.load(f)
            patterns = cfg.get('domain_patterns') or []
            if isinstance(cfg.get('domain_pattern'), str):
                patterns.append(cfg['domain_pattern'])
            for pat in patterns:
                clean_pat = pat.lower().lstrip('*.')
                if clean_pat and (host == clean_pat or host.endswith('.' + clean_pat) or clean_pat in host):
                    return path
        except Exception:
            continue
    return None


def fetch_html_with_optional_js(url: str, render_js: bool = False, wait_selector: str = '') -> tuple[str, str]:
    """根据 Schema 要求选择高速 HTTP 或 Playwright 渲染获取 HTML。"""
    if not render_js:
        return fetch_http_html(url)

    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = None
            for channel in (None, 'msedge', 'chrome'):
                try:
                    kwargs = {'headless': True, 'args': ['--no-proxy-server']}
                    if channel:
                        kwargs['channel'] = channel
                    browser = p.chromium.launch(**kwargs)
                    break
                except Exception:
                    continue
            if browser:
                ctx = browser.new_context(ignore_https_errors=True)
                page = ctx.new_page()
                page.goto(url, wait_until='domcontentloaded', timeout=25000)
                if wait_selector:
                    try:
                        page.wait_for_selector(wait_selector, timeout=8000)
                    except Exception:
                        page.wait_for_timeout(3500)
                else:
                    page.wait_for_timeout(3500)
                final_u = page.url
                content = page.content()
                browser.close()
                return final_u, content
    except Exception:
        pass
    return fetch_http_html(url)


def run_crawl4ai_css_extract(url: str, html: str, c4a_schema: dict, session_selector: str = '') -> list[dict]:
    """执行标准 Crawl4AI CSS/XPath Schema 提取（自动剔除嵌套子表重复命中，并支持自动关联最近的前置专场标题节点）。"""
    uses_xpath = str(c4a_schema.get('baseSelector', '')).strip().startswith(('/', './'))
    if not uses_xpath:
        try:
            from bs4 import BeautifulSoup
            soup = BeautifulSoup(html, 'lxml')

            def eval_fields(node, fields_spec):
                item = {}
                for f in fields_spec:
                    fname = f['name']
                    sel = f.get('selector', '')
                    ftype = f.get('type', 'text')
                    if ftype in ('nested_list', 'list'):
                        sub_nodes = node.select(sel) if sel else []
                        sub_fields = f.get('fields') or []
                        if sub_fields:
                            item[fname] = [eval_fields(sn, sub_fields) for sn in sub_nodes]
                        else:
                            item[fname] = [clean_text(sn.get_text(' ', strip=True)) for sn in sub_nodes]
                    elif ftype == 'nested':
                        sub_node = node.select_one(sel) if sel else None
                        item[fname] = eval_fields(sub_node, f.get('fields') or []) if sub_node else {}
                    elif ftype == 'attribute':
                        target = node.select_one(sel) if sel else node
                        attr_name = f.get('attribute', 'href')
                        item[fname] = clean_text(target.get(attr_name, '')) if target else ''
                    else:
                        target = node.select_one(sel) if sel else node
                        val = clean_text(target.get_text(' ', strip=True)) if target else ''
                        if f.get('regex') and val:
                            m = re.search(f['regex'], val)
                            val = m.group(1) if (m and m.groups()) else (m.group(0) if m else val)
                        item[fname] = val
                return item

            raw_base_nodes = soup.select(c4a_schema['baseSelector'])
            base_id_set = {id(n) for n in raw_base_nodes}
            # 排除嵌套在另一个命中行内部的子表行（使用 id() 指针哈希避免 BS4 Tag 递归子树相等比较开销）
            base_nodes = [n for n in raw_base_nodes if not any(id(p) in base_id_set for p in n.parents)]
            clean_base_id_set = {id(n) for n in base_nodes}

            sess_id_set = {id(n) for n in soup.select(session_selector)} if session_selector else set()
            node_to_sess = {}
            if sess_id_set and base_nodes:
                cur_sess_txt = ''
                for el in soup.descendants:
                    eid = id(el)
                    if eid in sess_id_set:
                        cur_sess_txt = clean_text(el.get_text(' ', strip=True))
                    elif eid in clean_base_id_set and cur_sess_txt:
                        node_to_sess[eid] = cur_sess_txt

            if base_nodes:
                results = []
                for n in base_nodes:
                    row_obj = eval_fields(n, c4a_schema.get('fields') or [])
                    nid = id(n)
                    if nid in node_to_sess and not row_obj.get('session'):
                        stxt = node_to_sess[nid]
                        dm = DATE_RE.search(stxt)
                        if dm and not row_obj.get('date'):
                            row_obj['date'] = dm.group(1)
                        row_obj['session'] = re.sub(
                            r'^(?:202\d[-/.]\d{1,2}[-/.]\d{1,2}\s*)?(?:\d{1,2}:\d{2}\s*[-~至–]\s*\d{1,2}:\d{2}\s*)?\|\s*',
                            '',
                            stxt
                        ).strip()
                    results.append(row_obj)
                return results
        except Exception:
            pass

    try:
        if uses_xpath:
            from crawl4ai.extraction_strategy import JsonXPathExtractionStrategy
            return JsonXPathExtractionStrategy(c4a_schema).extract(url, html)
        from crawl4ai.extraction_strategy import JsonCssExtractionStrategy
        return JsonCssExtractionStrategy(c4a_schema).extract(url, html)
    except Exception:
        return []


def execute_css_mode(url: str, schema_cfg: dict) -> dict:
    """执行 HTML/CSS 模式抽取（支持首页自动寻路、URL 路径重写、多日期链接遍历、层级或扁平提取）。"""
    entry = schema_cfg.get('entry_rule') or {}
    render_js = bool(entry.get('render_js', False))
    wait_for = entry.get('wait_for', '')

    target_url = url
    if entry.get('url_path_override'):
        parsed = urllib.parse.urlparse(url)
        base_origin = f'{parsed.scheme}://{parsed.netloc}'
        target_url = urllib.parse.urljoin(base_origin, entry['url_path_override'])
    elif entry.get('auto_discover_schedule_link', True):
        try:
            from schedule_sampler import sample_conference_url
            cur_u, init_html = fetch_http_html(url)
            if len(re.findall(r'\b\d{1,2}:\d{2}\b', init_html)) < 8:
                snap = sample_conference_url(url)
                if snap.get('resolved_schedule_url'):
                    target_url = snap['resolved_schedule_url']
        except Exception:
            pass

    final_url, html = fetch_html_with_optional_js(target_url, render_js=render_js, wait_selector=wait_for)
    pages_to_parse = [(final_url, html)]

    # 若配置了多日期/多会场链接遍历选择器，自动拉取各子页合并
    follow_sel = entry.get('follow_date_links_selector', '').strip()
    if follow_sel:
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(html, 'lxml')
        extra_urls = []
        for a in soup.select(follow_sel):
            href = (a.get('href') or '').strip()
            if href and not href.startswith(('javascript:', '#')):
                u = urllib.parse.urljoin(final_url, href)
                if u != final_url and u not in extra_urls:
                    extra_urls.append(u)
        for eu in extra_urls[:20]:
            try:
                eu_final, eu_html = fetch_html_with_optional_js(eu, render_js=render_js, wait_selector=wait_for)
                pages_to_parse.append((eu_final, eu_html))
            except Exception:
                continue

    c4a_schema = schema_cfg['crawl4ai_schema']
    is_hierarchical = any(f.get('name') == 'talks' and f.get('type') in ('nested_list', 'list') for f in c4a_schema.get('fields', []))

    all_reports = []
    sessions_list = []
    seen_sessions = set()
    sess_sel = schema_cfg.get('session_selector', '')

    for page_url, page_html in pages_to_parse:
        raw_items = run_crawl4ai_css_extract(page_url, page_html, c4a_schema, session_selector=sess_sel)

        if is_hierarchical:
            current_hall = ''
            for block in raw_items:
                hall_hint = clean_text(block.get('hall') or '')
                if hall_hint and not block.get('talks'):
                    current_hall = hall_hint
                    continue
                sess_raw = clean_text(block.get('session_title') or block.get('session') or hall_hint or '')
                date_m = DATE_RE.search(sess_raw)
                sess_date = date_m.group(1) if date_m else clean_text(block.get('date') or '')
                # 提炼干净的专场名称（去掉前导日期时间段）
                sess_name = re.sub(r'^202\d[-/.]\d{1,2}[-/.]\d{1,2}\s*[\d:\-~至]*\s*\|\s*', '', sess_raw).strip()
                if not sess_name:
                    sess_name = sess_raw or current_hall or '学术专题'

                talks = block.get('talks') or []
                valid_in_sess = 0
                sample_talk_title = ''

                for tk in talks:
                    topic = clean_text(tk.get('topic') or '')
                    time_str = clean_text(tk.get('time') or '')
                    talk_type = clean_text(tk.get('talk_type') or '')
                    if not topic and not tk.get('speaker') and not tk.get('speakers'):
                        continue

                    first_sp, first_hosp, sp_pairs = normalize_speaker_entries(tk)

                    all_reports.append({
                        'date': sess_date,
                        'hall': current_hall,
                        'session': sess_name,
                        'time': time_str,
                        'type': talk_type,
                        'topic': topic,
                        'speaker': first_sp,
                        'hospital': first_hosp,
                        'speaker_pairs': sp_pairs,
                    })
                    valid_in_sess += 1
                    if not sample_talk_title and topic and topic not in ('讨论', '茶歇', '点评', '致辞', '总结'):
                        sample_talk_title = topic

                if valid_in_sess > 0 and sess_name not in seen_sessions:
                    seen_sessions.add(sess_name)
                    sessions_list.append({
                        'name': sess_name,
                        'date': sess_date,
                        'hall': current_hall,
                        'talk_count': valid_in_sess,
                        'sampleTalk': sample_talk_title,
                    })
        else:
            # 扁平报告行模式 + 可选 session_selector 提取专场列表
            sess_sel = schema_cfg.get('session_selector', '')
            if sess_sel:
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(page_html, 'lxml')
                for sn in soup.select(sess_sel):
                    stxt = clean_text(sn.get_text(' ', strip=True))
                    stxt_clean = re.sub(
                        r'^(?:202\d[-/.]\d{1,2}[-/.]\d{1,2}\s*)?(?:\d{1,2}:\d{2}\s*[-~至–]\s*\d{1,2}:\d{2}\s*)?\|\s*',
                        '',
                        stxt
                    ).strip()
                    if len(stxt_clean) >= 3 and stxt_clean not in seen_sessions:
                        seen_sessions.add(stxt_clean)
                        dm = DATE_RE.search(stxt)
                        sessions_list.append({
                            'name': stxt_clean,
                            'date': dm.group(1) if dm else '',
                            'hall': '',
                            'talk_count': 0,
                            'sampleTalk': '',
                        })

            for tk in raw_items:
                topic = clean_text(tk.get('topic') or '')
                time_str = clean_text(tk.get('time') or '')
                talk_type = clean_text(tk.get('talk_type') or '')
                sess_date = clean_text(tk.get('date') or '')
                if not sess_date:
                    dm = DATE_RE.search(time_str)
                    sess_date = dm.group(1) if dm else ''

                first_sp, first_hosp, sp_pairs = normalize_speaker_entries(tk)

                if not topic and not first_sp:
                    continue
                all_reports.append({
                    'date': sess_date,
                    'hall': clean_text(tk.get('hall') or ''),
                    'session': clean_text(tk.get('session') or ''),
                    'time': time_str,
                    'type': talk_type,
                    'topic': topic,
                    'speaker': first_sp,
                    'hospital': first_hosp,
                    'speaker_pairs': sp_pairs,
                })

    # 若页面顶层带有日期集合而行内未带日期，补充检测到的全部日期供完整性统计
    detected_dates = sorted({r['date'] for r in all_reports if r.get('date')})
    if not detected_dates:
        for _, ph in pages_to_parse:
            detected_dates.extend(DATE_RE.findall(ph))
        detected_dates = sorted(set(detected_dates))

    return {
        'detailed_schedule_url': final_url,
        'reports': all_reports,
        'sessions': sessions_list,
        'dates_covered': detected_dates,
    }


def get_nested_path(obj, path_str: str):
    if not path_str:
        return obj
    cur = obj
    for part in path_str.split('.'):
        if isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
    return cur


def execute_json_api_mode(url: str, schema_cfg: dict) -> dict:
    """执行 SPA 动态 JSON 接口模式（自动遍历分页或单次全量请求）。"""
    rule = schema_cfg['api_rule']
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    url_id = ''
    if rule.get('url_id_regex'):
        m = re.search(rule['url_id_regex'], url)
        if m:
            url_id = m.group(1)

    api_url_tpl = rule['url_template'].replace('{id}', url_id)
    method = (rule.get('method') or 'GET').upper()
    pagination = rule.get('pagination') or {}
    start_p = int(pagination.get('start', 1))
    max_p = int(pagination.get('max_pages', 1))
    page_param = pagination.get('param', '')

    all_reports = []
    sessions_list = []
    seen_sessions = set()
    dates_set = set()

    for page_no in range(start_p, start_p + max_p):
        req_url = api_url_tpl.replace('{page}', str(page_no))
        headers = {'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}
        data_bytes = None

        if method == 'POST':
            body_tpl = json.loads(json.dumps(rule.get('post_body') or {}))
            for k, v in list(body_tpl.items()):
                if isinstance(v, str):
                    body_tpl[k] = v.replace('{id}', url_id).replace('{page}', str(page_no))
                    if body_tpl[k].isdigit() and k in ('cid', 'id', 'pageNum', 'pageSize', 'page'):
                        body_tpl[k] = int(body_tpl[k])
            if page_param:
                body_tpl[page_param] = page_no
            if rule.get('content_type') == 'form':
                headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
                data_bytes = urllib.parse.urlencode(body_tpl).encode('utf-8')
            else:
                headers['Content-Type'] = 'application/json; charset=UTF-8'
                data_bytes = json.dumps(body_tpl).encode('utf-8')
        elif page_param and '{page}' not in api_url_tpl:
            sep = '&' if '?' in req_url else '?'
            req_url = f'{req_url}{sep}{page_param}={page_no}'

        req = urllib.request.Request(req_url, data=data_bytes, headers=headers, method=method)
        with urllib.request.urlopen(req, context=ctx, timeout=15) as resp:
            payload = json.loads(resp.read().decode('utf-8', errors='ignore'))

        items = get_nested_path(payload, rule.get('sessions_path', ''))
        if not items or not isinstance(items, list):
            break

        fields_map = rule.get('fields') or {}
        splitter = fields_map.get('splitter', '')
        talks_subpath = rule.get('talks_path', '')

        if talks_subpath:
            for sess in items:
                sname = clean_text(sess.get(rule.get('session_name_field', 'session')) or '专题论坛')
                sdate = clean_text(sess.get(rule.get('session_date_field', 'date')) or '')
                if sdate:
                    dates_set.add(sdate)
                talks = get_nested_path(sess, talks_subpath) or []
                sample_t = ''
                for tk in talks:
                    topic = clean_text(tk.get(fields_map.get('topic', 'title')) or '')
                    time_s = clean_text(tk.get(fields_map.get('time', 'time')) or '')
                    raw_sp = clean_text(tk.get(fields_map.get('speaker', 'speaker')) or '')
                    raw_hp = clean_text(tk.get(fields_map.get('hospital', 'hospital')) or '')
                    if splitter and splitter in raw_sp:
                        sps = [x.strip() for x in raw_sp.split(splitter) if x.strip()]
                        hps = [x.strip() for x in raw_hp.split(splitter) if x.strip()]
                        pairs = [(sps[i], hps[i] if i < len(hps) else (hps[0] if hps else '')) for i in range(len(sps))]
                    else:
                        pairs = [(raw_sp, raw_hp)]
                    if not topic and not raw_sp:
                        continue
                    if not sample_t and topic:
                        sample_t = topic
                    all_reports.append({
                        'date': sdate,
                        'hall': clean_text(sess.get(rule.get('hall_field', 'hall')) or ''),
                        'session': sname,
                        'time': time_s,
                        'type': clean_text(tk.get(fields_map.get('type', 'type')) or ''),
                        'topic': topic,
                        'speaker': pairs[0][0] if pairs else '',
                        'hospital': pairs[0][1] if pairs else '',
                        'speaker_pairs': pairs,
                    })
                if sname not in seen_sessions and talks:
                    seen_sessions.add(sname)
                    sessions_list.append({
                        'name': sname,
                        'date': sdate,
                        'hall': '',
                        'talk_count': len(talks),
                        'sampleTalk': sample_t,
                    })
        else:
            for tk in items:
                topic = clean_text(tk.get(fields_map.get('topic', 'title')) or '')
                raw_sp = clean_text(tk.get(fields_map.get('speaker', 'speaker')) or '')
                raw_hp = clean_text(tk.get(fields_map.get('hospital', 'hospital')) or '')
                sdate = clean_text(tk.get(fields_map.get('date', 'date')) or '')
                sname = clean_text(tk.get(fields_map.get('session', 'session')) or '学术专场')
                if sdate:
                    dates_set.add(sdate)
                if not topic and not raw_sp:
                    continue
                all_reports.append({
                    'date': sdate,
                    'hall': '',
                    'session': sname,
                    'time': clean_text(tk.get(fields_map.get('time', 'time')) or ''),
                    'type': '',
                    'topic': topic,
                    'speaker': raw_sp,
                    'hospital': raw_hp,
                    'speaker_pairs': [(raw_sp, raw_hp)],
                })
                if sname not in seen_sessions:
                    seen_sessions.add(sname)
                    sessions_list.append({'name': sname, 'date': sdate, 'hall': '', 'talk_count': 1, 'sampleTalk': topic})

    return {
        'detailed_schedule_url': url,
        'reports': all_reports,
        'sessions': sessions_list,
        'dates_covered': sorted(dates_set),
    }


def execute_pdf_mode(url: str, schema_cfg: dict) -> dict:
    """下载并解析 PDF 日程手册。"""
    import io
    import pypdf

    pdf_url = schema_cfg.get('pdf_url') or url
    if not pdf_url.lower().endswith('.pdf'):
        cur_u, html = fetch_http_html(url)
        nav = discover_schedule_links(cur_u, html)
        if nav['pdf_links']:
            pdf_url = nav['pdf_links'][0]['url']

    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(pdf_url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, context=ctx, timeout=25) as resp:
        pdf_bytes = resp.read()

    reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
    full_text = '\n'.join((p.extract_text() or '') for p in reader.pages)

    reports = []
    sessions = []
    cur_sess = '大会学术日程'
    dates_found = sorted(set(DATE_RE.findall(full_text)))

    for raw_line in full_text.splitlines():
        line = clean_text(raw_line)
        if not line:
            continue
        if any(k in line for k in ('分会场', '分论坛', '专场', '主会场')) and len(line) < 60:
            cur_sess = line
            if not any(s['name'] == cur_sess for s in sessions):
                sessions.append({'name': cur_sess, 'date': '', 'hall': '', 'talk_count': 0, 'sampleTalk': ''})
            continue
        tm = re.match(r'^(\d{1,2}:\d{2}\s*[-~至–]\s*\d{1,2}:\d{2})\s+(.+)$', line)
        if tm:
            time_part, rest = tm.group(1), tm.group(2)
            parts = [p.strip() for p in re.split(r'\s{2,}|\t|\|', rest) if p.strip()]
            topic = parts[0] if parts else rest
            spk = parts[1] if len(parts) > 1 else ''
            hosp = parts[2] if len(parts) > 2 else ''
            reports.append({
                'date': '', 'hall': '', 'session': cur_sess,
                'time': time_part, 'type': '学术报告', 'topic': topic,
                'speaker': spk, 'hospital': hosp, 'speaker_pairs': [(spk, hosp)]
            })

    return {
        'detailed_schedule_url': pdf_url,
        'reports': reports,
        'sessions': sessions,
        'dates_covered': dates_found,
    }


def execute_medmei_api_mode(url: str, schema_cfg: dict) -> dict:
    """智会兔(meetingmedmei.cn)通用无鉴权后端日程 API 抓取器。"""
    from concurrent.futures import ThreadPoolExecutor

    parsed = urllib.parse.urlparse(url)
    origin = f'{parsed.scheme}://{parsed.netloc}'
    full_target = f'{parsed.path}#{parsed.fragment}?{parsed.query}'
    id_match = (
        re.search(r'#/(?:mNewVenue|newvenue|scheduleDetailnew|mHome|mVenue|venue|detail)/(\d+)', url, re.I)
        or re.search(r'basicInformationId=(\d+)', full_target, re.I)
        or re.search(r'/(\d+)(?:\?|$)', url)
    )
    if not id_match:
        raise ValueError(f'无法从智会兔 URL 提取会议 basicInformationId: {url}')
    basic_id = id_match.group(1)

    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    def fetch_json(api_path: str, retries: int = 2) -> dict:
        req_url = origin + api_path
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/json, text/plain, */*',
            'Referer': url,
        }
        for attempt in range(retries + 1):
            try:
                req = urllib.request.Request(req_url, headers=headers)
                with urllib.request.urlopen(req, context=ctx, timeout=20) as resp:
                    return json.loads(resp.read().decode('utf-8', errors='ignore'))
            except Exception:
                if attempt == retries:
                    raise
                time.sleep(0.4 * (attempt + 1))
        return {}

    slots_payload = fetch_json(f'/meeting/meetingacademic/listOfAllAcademic/{basic_id}')
    slots = slots_payload.get('data') or []
    academic_ids = [str(s.get('academicId')) for s in slots if isinstance(s, dict) and s.get('academicId')]

    def fetch_slot_detail(aid: str) -> dict:
        try:
            return (fetch_json(f'/meeting/meetingacademic/noAuth/{aid}').get('data')) or {}
        except Exception:
            return {}

    details = []
    if academic_ids:
        with ThreadPoolExecutor(max_workers=5) as pool:
            details = list(pool.map(fetch_slot_detail, academic_ids))

    all_reports = []
    session_agg = {}
    dates_set = set()

    for d in details:
        if not isinstance(d, dict) or not d:
            continue
        venue_vo = d.get('meetingVenueVO') or {}
        forum_vo = d.get('meetingForumVO') or {}
        date_vo = d.get('meetingDateVO') or {}
        vname = clean_text(venue_vo.get('venueName') or '')
        vhall = clean_text(venue_vo.get('venueAddressName') or '')
        fname = clean_text(forum_vo.get('forumName') or '')
        atitle = clean_text(d.get('academicTitle') or '')
        sess_name = fname or vname or atitle or '大会学术专场'

        sdate = clean_text(date_vo.get('meetingDate') or '')
        if not sdate and d.get('startTime'):
            sdate = clean_text(str(d.get('startTime'))[:10])
        if sdate:
            dates_set.add(sdate)

        talks = d.get('meetingScheduleVOS') or []
        for tk in talks:
            if not isinstance(tk, dict):
                continue
            topic = clean_text(tk.get('scheduleTitle') or '')
            if not topic:
                continue
            st = clean_text(str(tk.get('startTime') or '')[11:16])
            et = clean_text(str(tk.get('endTime') or '')[11:16])
            time_str = f'{st}-{et}' if (st and et) else (st or clean_text(str(d.get('startTime') or '')[11:16]))
            tk_date = clean_text(str(tk.get('startTime') or '')[:10]) or sdate
            if tk_date:
                dates_set.add(tk_date)

            pairs = []
            for role_obj in (tk.get('meetingScheduleRoles') or []):
                if not isinstance(role_obj, dict):
                    continue
                for rg in (role_obj.get('meetingScheduleRoleGuests') or []):
                    gvo = (rg or {}).get('meetingGuestVO') or {}
                    gn = clean_text(gvo.get('guestName') or '')
                    unit_vo = gvo.get('meetingGuestUnit') or {}
                    gh = clean_text(unit_vo.get('unitName') or '')
                    if gn:
                        pairs.append((gn, gh))

            first_sp, first_hp = pairs[0] if pairs else ('', '')
            all_reports.append({
                'date': tk_date,
                'hall': vhall or vname,
                'session': sess_name,
                'time': time_str,
                'type': clean_text(tk.get('scheduleTypeName') or '学术报告'),
                'topic': topic,
                'speaker': first_sp,
                'hospital': first_hp,
                'speaker_pairs': pairs,
            })

            s_entry = session_agg.setdefault(sess_name, {
                'name': sess_name,
                'date': tk_date,
                'hall': vhall or vname,
                'talk_count': 0,
                'sampleTalk': topic,
            })
            s_entry['talk_count'] += 1

    return {
        'detailed_schedule_url': url,
        'reports': all_reports,
        'sessions': list(session_agg.values()),
        'dates_covered': sorted(dates_set),
    }


def aggregate_and_verify(raw_result: dict, conf_id: str, conf_name: str, domain: str, expected_dates: str = '') -> dict:
    """对全量提取结果进行去噪统计、讲者频次画像与完整性校验。"""
    reports = raw_result.get('reports') or []
    sessions = raw_result.get('sessions') or []
    dates_covered = raw_result.get('dates_covered') or []

    # 统计每位讲者的真实报告场次、代表性讲题与医院
    speaker_stats = {}
    hospital_counter = Counter()

    for r in reports:
        topic = r.get('topic') or ''
        is_substantive_talk = topic not in ('讨论', '点评', '茶歇', '致辞', '总结', '开场', '主持', '')
        for raw_sp, raw_hp in (r.get('speaker_pairs') or []):
            spk, is_senior = clean_speaker_name(raw_sp)
            if not spk:
                continue
            hosp = clean_text(raw_hp)
            if hosp:
                hospital_counter[hosp] += 1
            key = f'{spk}|{hosp}'
            if key not in speaker_stats:
                speaker_stats[key] = {
                    'name': spk,
                    'hospital': hosp or '国内重点医院',
                    'talk_count': 0,
                    'best_topic': '',
                    'all_topics': [],
                    'is_senior': is_senior,
                }
            st = speaker_stats[key]
            st['talk_count'] += 1
            if is_senior:
                st['is_senior'] = True
            if is_substantive_talk and topic and topic not in st['all_topics']:
                st['all_topics'].append(topic)
                if len(topic) > len(st['best_topic']):
                    st['best_topic'] = topic
            elif not st['best_topic'] and topic:
                st['best_topic'] = topic

    # 按学术权重排序讲者：重点医院 + 高频发言 + 权威关键词优先
    ranked_speakers = []
    for st in speaker_stats.values():
        hosp = st['hospital']
        best_t = st['best_topic'] or (st['all_topics'][0] if st['all_topics'] else f'{conf_name}专题发言')
        is_tier_a = any(k in hosp for k in TIER_A_HOSP_KEYWORDS)
        is_keynote = st['is_senior'] or any(
            kw in best_t for kw in ('Lancet', 'NEJM', 'JAMA', '指南', '共识', '主旨', '中国模式', '全国', '队列')
        )
        priority_score = (st['talk_count'] * 10) + (25 if is_tier_a else 0) + (30 if is_keynote else 0)
        role = '全国学术带头人' if (is_keynote or (is_tier_a and st['talk_count'] >= 2)) else '专科学术骨干'
        cnt_suffix = f" ({st['talk_count']}场)" if st['talk_count'] > 1 else ''
        ranked_speakers.append({
            '_priority': priority_score,
            'name': st['name'],
            'hospital': hosp,
            'topic': '；'.join(st['all_topics'][:2]) if st['all_topics'] else best_t,
            'talkCount': st['talk_count'],
            'role': role,
            'tierCode': 'A' if is_tier_a else 'B',
            'scoreLabel': f'重点讲者{cnt_suffix}' if priority_score >= 35 else f'日程讲者{cnt_suffix}',
        })

    ranked_speakers.sort(key=lambda x: x['_priority'], reverse=True)
    for sp in ranked_speakers:
        sp.pop('_priority', None)

    # 构建专题列表（保留全部真实专场数统计，展示高信息量专场）
    substantive_sessions = [
        s for s in sessions
        if s.get('name') and not any(w in s['name'] for w in ('闭幕式', '报到', '注册'))
    ]
    topics_out = []
    for s in substantive_sessions[:40]:
        cnt_note = f"（含 {s['talk_count']} 场报告）" if s.get('talk_count') else ''
        date_prefix = f"{s['date']} " if s.get('date') else ''
        topics_out.append({
            'name': s['name'],
            'boardName': domain or '专科前沿专题',
            'summary': f"{date_prefix}{s['name']}{cnt_note}",
            'sampleTalk': s.get('sampleTalk') or s['name'],
            'reportCount': s.get('talk_count') or 0,
        })

    if not topics_out and reports:
        # 若扁平页面未单独切分专场，按日期或报告类型自动聚合专场摘要
        by_group = {}
        for r in reports:
            g = r.get('session') or r.get('date') or f'{domain}学术日程'
            by_group.setdefault(g, []).append(r)
        for gname, rlist in list(by_group.items())[:25]:
            topics_out.append({
                'name': gname,
                'boardName': domain or '专科前沿专题',
                'summary': f'{gname}（含 {len(rlist)} 场报告）',
                'sampleTalk': rlist[0].get('topic', ''),
                'reportCount': len(rlist),
            })

    # 完整性校验逻辑
    non_empty_topics = sum(1 for r in reports if r.get('topic'))
    non_empty_speakers = sum(1 for r in reports if r.get('speaker'))
    warnings = []
    if len(reports) == 0:
        warnings.append('提取到的报告条数为 0，当前选择器或接口规则未命中页面数据。')
    elif non_empty_topics / max(1, len(reports)) < 0.5:
        warnings.append('超过 50% 的记录缺少报告题目(topic)，请检查题目列选择器。')

    if expected_dates and '~' in expected_dates:
        parts = [p.strip() for p in expected_dates.split('~')]
        if len(parts) == 2 and parts[0] != parts[1] and len(dates_covered) == 1 and len(reports) < 60:
            warnings.append(
                f'会期跨度为 {expected_dates}，但当前仅检测到单日数据 ({dates_covered[0]}) 且仅 {len(reports)} 条，可能遗漏了其他日期 Tab！'
            )

    verification = {
        'passed': len(reports) >= 5 and len(warnings) == 0,
        'report_count': len(reports),
        'sessions_total_count': len(sessions) or len(topics_out),
        'speakers_total_count': len(ranked_speakers),
        'hospitals_total_count': len(hospital_counter),
        'dates_covered': dates_covered,
        'warnings': warnings,
    }

    # 清洗精简版报告数组（供前端详情弹窗直接按关键词/医院/讲者检索全部报告！）
    compact_reports = [
        {
            'date': r.get('date', ''),
            'hall': r.get('hall', ''),
            'session': r.get('session', ''),
            'time': r.get('time', ''),
            'type': r.get('type', ''),
            'topic': r.get('topic', ''),
            'speaker': r.get('speaker', ''),
            'hospital': r.get('hospital', ''),
        }
        for r in reports
    ]

    return {
        'updated_at': time.strftime('%Y-%m-%d %H:%M:%S'),
        'conference_id': conf_id,
        'conference_name': conf_name,
        'schedule_status': '已公布详细日程' if len(reports) > 0 else '待日程发布',
        'detailed_schedule_url': raw_result.get('detailed_schedule_url', ''),
        'report_count': len(reports),
        'total_reports': len(reports),
        'sessions_count': len(sessions) or len(topics_out),
        'topics_count': len(topics_out),
        'speakers_total_count': len(ranked_speakers),
        'speakers_count': len(ranked_speakers),
        'hospitals_count': len(hospital_counter),
        'dates_covered': dates_covered,
        'verification': verification,
        'topics': topics_out,
        'speakers': ranked_speakers[:120],
        'all_speakers': ranked_speakers,
        'reports': compact_reports,
    }


def run_with_schema(
    url: str,
    schema_path: str,
    conf_id: str = '',
    conf_name: str = '重点学术会议',
    domain: str = '临床医学',
    expected_dates: str = '',
    out_path: str = '',
) -> dict:
    with open(schema_path, 'r', encoding='utf-8') as f:
        schema_cfg = json.load(f)

    mode = schema_cfg.get('mode', 'crawl4ai_css')
    if mode == 'json_api':
        raw = execute_json_api_mode(url, schema_cfg)
    elif mode == 'medmei_api':
        raw = execute_medmei_api_mode(url, schema_cfg)
    elif mode == 'pdf_link':
        raw = execute_pdf_mode(url, schema_cfg)
    else:
        raw = execute_css_mode(url, schema_cfg)

    result = aggregate_and_verify(raw, conf_id=conf_id, conf_name=conf_name, domain=domain, expected_dates=expected_dates)
    result['schema_path'] = os.path.relpath(schema_path, PROJECT_ROOT).replace('\\', '/')

    # 1. 全量完整档案落盘至 outbox/schedules/<conf_id>_full.json
    safe_cid = re.sub(r'[^a-zA-Z0-9_\-]', '_', conf_id or 'CONF')
    schedules_dir = os.path.join(PROJECT_ROOT, 'workbench', 'agent_mailbox', 'outbox', 'schedules')
    os.makedirs(schedules_dir, exist_ok=True)
    full_archive_path = os.path.join(schedules_dir, f'{safe_cid}_full.json')
    with open(full_archive_path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    result['full_archive_path'] = os.path.relpath(full_archive_path, PROJECT_ROOT).replace('\\', '/')

    # 2. 工作台实时同步结果落盘（剔除超大 all_speakers 副本保持通信轻快，保留 reports 供前端搜索）
    ui_payload = dict(result)
    ui_payload.pop('all_speakers', None)
    if out_path:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(ui_payload, f, ensure_ascii=False, indent=2)

    return ui_payload


def main():
    parser = argparse.ArgumentParser(description='通用会议日程 Schema 确定性执行引擎')
    parser.add_argument('--url', required=True, help='会议官网或日程微站 URL')
    parser.add_argument('--schema', default='', help='指定 Schema JSON 路径；留空则自动按域名匹配缓存库')
    parser.add_argument('--conf-id', default='CONF', help='会议 ID')
    parser.add_argument('--conf-name', default='重点学术会议', help='会议名称')
    parser.add_argument('--domain', default='临床医学', help='所属临床领域')
    parser.add_argument('--expected-dates', default='', help='预期起止日期 如 2026-11-26~2026-11-29')
    parser.add_argument('--out', default='', help='工作台输出 JSON 路径')
    args = parser.parse_args()

    schema_dir = os.path.join(PROJECT_ROOT, 'workbench', 'schedule_schemas')
    schema_path = args.schema or find_matching_schema(args.url, schema_dir)
    if not schema_path or not os.path.isfile(schema_path):
        print(json.dumps({
            'matched_schema': False,
            'error': '未找到匹配的缓存 Schema，请先运行 schedule_sampler.py 并生成 Schema。'
        }, ensure_ascii=False, indent=2))
        sys.exit(2)

    res = run_with_schema(
        url=args.url,
        schema_path=schema_path,
        conf_id=args.conf_id,
        conf_name=args.conf_name,
        domain=args.domain,
        expected_dates=args.expected_dates,
        out_path=args.out,
    )

    summary = {
        'matched_schema': True,
        'schema_path': res['schema_path'],
        'conference_id': res['conference_id'],
        'conference_name': res['conference_name'],
        'schedule_status': res['schedule_status'],
        'detailed_schedule_url': res['detailed_schedule_url'],
        'report_count': res['report_count'],
        'total_reports': res['total_reports'],
        'sessions_count': res['sessions_count'],
        'topics_count': res['topics_count'],
        'speakers_total_count': res['speakers_total_count'],
        'hospitals_count': res['hospitals_count'],
        'dates_covered': res['dates_covered'],
        'verification': res['verification'],
        'full_archive_path': res['full_archive_path'],
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
