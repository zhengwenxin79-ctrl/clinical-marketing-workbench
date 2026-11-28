#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
通用会议日程网页采样探针 (schedule_sampler.py)
-------------------------------------------------
不绑定任何特定会务网站的硬编码解析逻辑，负责在数秒内完成：
1. 自动寻路：若输入的是大会首页（日程特征稀疏），自动扫描并跟随“日程 / 议程 / 学术安排 / Program”子链接；
2. 双模探测：先用高速 HTTP 探测；若发现是前端动态渲染 SPA（如 Vue/React 空壳），自动启用 Playwright 无头浏览器渲染并拦截后台 JSON API；
3. 微缩切片：输出 < 8KB 的结构化《网页采样快照》（包含拦截到的 JSON 接口样本、重复度最高的 DOM 列表选择器及 3 条真实原始节点样本、日期/会场分片线索、PDF 链接），供 Workbuddy 零盲猜生成 Crawl4AI 提取 Schema。
"""

import argparse
import json
import os
import re
import ssl
import sys
import urllib.parse
import urllib.request
from collections import Counter

TIME_RANGE_RE = re.compile(r'\b\d{1,2}:\d{2}\s*[-~至–—]\s*\d{1,2}:\d{2}\b')
DATE_RE = re.compile(r'\b202\d[-/.年]\d{1,2}[-/.月]\d{1,2}日?\b')
SCHEDULE_NAV_KEYWORDS = (
    '全部日程', '详细日程', '学术日程', '会议日程', '大会日程', '日程安排', '日程一览', '议程',
    'program', 'schedule', 'agenda'
)


def fetch_http_html(url: str, timeout: int = 15) -> tuple[str, str]:
    """高速获取原始 HTML，兼容自签名证书与 UTF-8 / GB18030 编码，返回 (final_url, html)。"""
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': (
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
                'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
            ),
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        }
    )
    with urllib.request.urlopen(req, context=ctx, timeout=timeout) as resp:
        raw = resp.read()
        final_url = resp.geturl() or url
        ctype = resp.headers.get('Content-Type', '')

    charset_match = re.search(r'charset=([\w\-]+)', ctype, re.I)
    candidates = []
    if charset_match:
        candidates.append(charset_match.group(1))
    candidates.extend(['utf-8', 'gb18030', 'gbk'])

    for enc in candidates:
        try:
            return final_url, raw.decode(enc)
        except Exception:
            continue
    return final_url, raw.decode('utf-8', errors='ignore')


def discover_schedule_links(base_url: str, html: str) -> dict:
    """从页面中发现潜在的日程子页面链接、全量无过滤链接以及 PDF 日程手册链接。"""
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, 'lxml')

    schedule_candidates = []
    pdf_links = []
    date_or_tab_links = []
    seen_urls = set()

    for a in soup.find_all('a'):
        href = (a.get('href') or '').strip()
        onclick = (a.get('onclick') or '').strip()
        text = re.sub(r'\s+', ' ', a.get_text(' ', strip=True))

        resolved = ''
        if href and not href.lower().startswith(('javascript:', '#', 'mailto:', 'tel:')):
            resolved = urllib.parse.urljoin(base_url, href)

        # PDF 附件识别
        if resolved and ('.pdf' in resolved.lower() or any(k in text for k in ('手册', 'PDF', 'pdf', '下载'))):
            if '.pdf' in resolved.lower():
                pdf_links.append({'text': text[:60], 'url': resolved})

        # 日程导航入口识别
        score = 0
        for idx, kw in enumerate(SCHEDULE_NAV_KEYWORDS):
            if kw in text.lower() or (resolved and kw in resolved.lower()):
                score += (20 - idx)
        if resolved and re.search(r'/(?:program|schedule|agenda)(?:/|$|\?)', resolved, re.I):
            score += 25
        if score > 0 and resolved and resolved not in seen_urls:
            seen_urls.add(resolved)
            schedule_candidates.append({'score': score, 'text': text[:60], 'url': resolved})

        # 日期/分会场切换线索（包括 href 或 onclick）
        if DATE_RE.search(text) or any(k in text for k in ('分会场', '主会场', '不限', '全部', 'Day')):
            date_or_tab_links.append({
                'text': text[:50],
                'href': resolved or href,
                'onclick': onclick[:120]
            })

    # 同时扫描 li[onclick] 等常见微站交互写法
    for el in soup.find_all(attrs={'onclick': True}):
        if el.name == 'a':
            continue
        onclick = (el.get('onclick') or '').strip()
        text = re.sub(r'\s+', ' ', el.get_text(' ', strip=True))
        if onclick and (DATE_RE.search(text) or any(k in text for k in ('分会场', '主会场', '不限', 'gosearch'))):
            date_or_tab_links.append({
                'text': text[:50],
                'href': '',
                'onclick': onclick[:120]
            })

    # 扫描脚本中隐藏的完整日程路由（例如 '/msite/program/details/cn/?'）
    for m in re.finditer(r'["\'](/[a-zA-Z0-9_\-/]*(?:program|schedule|agenda)[a-zA-Z0-9_\-/?=&]*)["\']', html):
        rel = m.group(1)
        full = urllib.parse.urljoin(base_url, rel)
        if full not in seen_urls:
            seen_urls.add(full)
            schedule_candidates.append({'score': 18, 'text': f'[script route] {rel}', 'url': full})

    schedule_candidates.sort(key=lambda x: x['score'], reverse=True)
    return {
        'schedule_candidates': schedule_candidates[:10],
        'pdf_links': pdf_links[:8],
        'date_or_tab_links': date_or_tab_links[:25],
    }


def trim_json_sample(obj, max_list_len: int = 2, max_str_len: int = 160, depth: int = 0):
    """递归裁剪拦截到的 JSON 响应，只保留前 2 个数组元素以展示精确字段名，极度节省 Token。"""
    if depth > 6:
        return '...'
    if isinstance(obj, list):
        return [trim_json_sample(x, max_list_len, max_str_len, depth + 1) for x in obj[:max_list_len]]
    if isinstance(obj, dict):
        out = {}
        for k, v in list(obj.items())[:25]:
            if isinstance(v, list):
                out[f'{k} (len={len(v)})'] = trim_json_sample(v, max_list_len, max_str_len, depth + 1)
            else:
                out[k] = trim_json_sample(v, max_list_len, max_str_len, depth + 1)
        return out
    if isinstance(obj, str):
        return obj[:max_str_len] + ('...' if len(obj) > max_str_len else '')
    return obj


def probe_with_playwright(url: str, wait_ms: int = 4500) -> dict:
    """使用 Playwright 无头浏览器渲染动态 SPA 并拦截所有后台 JSON API 响应。"""
    intercepted_apis = []
    rendered_html = ''
    final_url = url
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return {'error': 'playwright_not_installed', 'html': '', 'apis': [], 'final_url': url}

    try:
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
            if not browser:
                return {'error': 'no_browser_binary_available', 'html': '', 'apis': [], 'final_url': url}

            context = browser.new_context(ignore_https_errors=True)
            page = context.new_page()

            def handle_response(resp):
                try:
                    ctype = (resp.headers.get('content-type') or '').lower()
                    if 'json' not in ctype and not resp.url.lower().endswith('.json'):
                        return
                    data = resp.json()
                    raw_str = json.dumps(data, ensure_ascii=False)
                    if len(raw_str) < 120:
                        return
                    req = resp.request
                    intercepted_apis.append({
                        'url': resp.url,
                        'method': req.method,
                        'post_data': (req.post_data or '')[:300],
                        'payload_bytes': len(raw_str),
                        'sample_structure': trim_json_sample(data),
                    })
                except Exception:
                    pass

            page.on('response', handle_response)
            page.goto(url, wait_until='domcontentloaded', timeout=25000)
            page.wait_for_timeout(wait_ms)
            final_url = page.url
            rendered_html = page.content()
            browser.close()
    except Exception as exc:
        return {'error': str(exc), 'html': rendered_html, 'apis': intercepted_apis, 'final_url': final_url}

    intercepted_apis.sort(key=lambda x: x['payload_bytes'], reverse=True)
    return {
        'error': None,
        'html': rendered_html,
        'apis': intercepted_apis[:6],
        'final_url': final_url,
    }


def extract_dom_samples(html: str) -> dict:
    """对 HTML 去噪剪枝，自动定位重复出现的日程行容器并抽样 3 条真实原始节点。"""
    from bs4 import BeautifulSoup, Comment
    soup = BeautifulSoup(html, 'lxml')

    for tag in soup(['script', 'style', 'svg', 'noscript', 'iframe']):
        tag.decompose()
    for c in soup.find_all(string=lambda t: isinstance(t, Comment)):
        c.extract()

    # 清理无用内联样式，保留 class / id / onclick / href / colspan 等关键提取特征
    keep_attrs = {'class', 'id', 'href', 'onclick', 'colspan', 'rowspan'}
    for el in soup.find_all(True):
        attrs = dict(el.attrs)
        new_attrs = {}
        for k, v in attrs.items():
            if k in keep_attrs or k.startswith('data-'):
                new_attrs[k] = v
        el.attrs = new_attrs

    # 统计包含时间格式或多列特征的候选重复节点选择器
    sig_counter = Counter()
    sig_elements = {}

    for el in soup.find_all(['tr', 'li', 'div', 'article', 'section']):
        txt = re.sub(r'\s+', ' ', el.get_text(' ', strip=True))
        if len(txt) < 12 or len(txt) > 800:
            continue
        # 避免外层巨型容器把所有子项包进去
        if len(el.find_all(el.name)) > 4:
            continue

        classes = el.get('class') or []
        cls_suffix = '.' + '.'.join(classes[:2]) if classes else ''
        parent = el.parent
        parent_prefix = ''
        if parent and parent.name in ('tbody', 'table', 'ul', 'ol', 'div'):
            p_cls = parent.get('class') or []
            parent_prefix = parent.name + ('.' + p_cls[0] if p_cls else '') + ' > '

        sig = f'{parent_prefix}{el.name}{cls_suffix}'
        has_time = bool(TIME_RANGE_RE.search(txt) or re.search(r'\b\d{1,2}:\d{2}\b', txt))
        if has_time or el.name == 'tr':
            sig_counter[sig] += 1
            sig_elements.setdefault(sig, []).append(el)

    candidates = []
    for sig, cnt in sig_counter.most_common(8):
        if cnt >= 3:
            candidates.append({'selector_hint': sig, 'count': cnt})

    sample_items_html = []
    if candidates:
        best_sig = candidates[0]['selector_hint']
        elems = sig_elements[best_sig]
        pick_indices = sorted({0, min(3, len(elems) - 1), min(12, len(elems) - 1)})
        for idx in pick_indices:
            raw_item = str(elems[idx])
            sample_items_html.append(raw_item[:1500])

    # 提取分论坛/分会场标题候选样本
    session_samples = []
    for el in soup.find_all(['h1', 'h2', 'h3', 'h4', 'div', 'span']):
        if len(el.find_all(True)) > 3:
            continue
        txt = re.sub(r'\s+', ' ', el.get_text(' ', strip=True))
        if 6 <= len(txt) <= 120 and (
            any(k in txt for k in ('分会场', '主会场', '论坛', '专场', '主旨', 'WORKSHOP', 'Session'))
            or (DATE_RE.search(txt) and '|' in txt)
        ):
            cls = '.'.join(el.get('class') or [])
            session_samples.append({
                'tag_selector': f"{el.name}{'.' + cls if cls else ''}",
                'text': txt
            })
            if len(session_samples) >= 8:
                break

    dates_in_page = sorted(set(DATE_RE.findall(soup.get_text(' ', strip=True))))
    time_occurrences = len(TIME_RANGE_RE.findall(soup.get_text(' ', strip=True)))

    return {
        'time_range_occurrences': time_occurrences,
        'dates_detected_in_dom': dates_in_page[:15],
        'dom_repeating_candidates': candidates[:5],
        'sample_items_html': sample_items_html,
        'session_header_samples': session_samples,
    }


def sample_conference_url(url: str, force_browser: bool = False) -> dict:
    """主入口：执行自动寻路 + 双通道网页采样并返回微缩快照字典。"""
    visited_chain = [url]
    current_url = url
    html = ''
    http_error = None

    try:
        current_url, html = fetch_http_html(url)
    except Exception as exc:
        http_error = str(exc)

    nav_info = discover_schedule_links(current_url, html) if html else {
        'schedule_candidates': [], 'pdf_links': [], 'date_or_tab_links': []
    }
    dom_info = extract_dom_samples(html) if html else {'time_range_occurrences': 0}

    # 若当前页只是大会首页（时间段极少），自动跳往得分最高的日程子链接
    if dom_info.get('time_range_occurrences', 0) < 6 and nav_info['schedule_candidates']:
        for cand in nav_info['schedule_candidates'][:3]:
            cand_url = cand['url']
            # 若存在带空过滤参数的全量列表特征（如 cnconf details），优先规范化为空参
            if '/program/details/' in cand_url and '?' not in cand_url:
                cand_url = cand_url.rstrip('/') + '/?d=&h=&g=&r='
            try:
                sub_final, sub_html = fetch_http_html(cand_url)
                sub_dom = extract_dom_samples(sub_html)
                sub_nav = discover_schedule_links(sub_final, sub_html)
                # 如果进了二级日程概览页但里面还有更全的 details 链接，再追一步
                if sub_dom.get('time_range_occurrences', 0) < 10 and sub_nav['schedule_candidates']:
                    best_deep = sub_nav['schedule_candidates'][0]['url']
                    if best_deep != sub_final and best_deep not in visited_chain:
                        visited_chain.append(sub_final)
                        sub_final, sub_html = fetch_http_html(best_deep)
                        sub_dom = extract_dom_samples(sub_html)
                        sub_nav = discover_schedule_links(sub_final, sub_html)

                if sub_dom.get('time_range_occurrences', 0) > dom_info.get('time_range_occurrences', 0):
                    current_url = sub_final
                    html = sub_html
                    dom_info = sub_dom
                    nav_info = sub_nav
                    visited_chain.append(current_url)
                    break
            except Exception:
                continue

    # 若静态 HTML 依然没有发现排期表（典型 Vue/React SPA 如 sciconf/hoohui），启用 Playwright 渲染并拦截 JSON API
    intercepted_apis = []
    used_browser = False
    browser_error = None
    if force_browser or dom_info.get('time_range_occurrences', 0) < 6:
        used_browser = True
        pw_res = probe_with_playwright(current_url)
        browser_error = pw_res.get('error')
        intercepted_apis = pw_res.get('apis') or []
        if pw_res.get('html') and len(pw_res['html']) > len(html):
            current_url = pw_res.get('final_url') or current_url
            html = pw_res['html']
            dom_info = extract_dom_samples(html)
            nav_info = discover_schedule_links(current_url, html)

    parsed_host = urllib.parse.urlparse(current_url).netloc
    return {
        'input_url': url,
        'resolved_schedule_url': current_url,
        'host': parsed_host,
        'visited_chain': visited_chain,
        'html_bytes': len(html),
        'used_headless_browser': used_browser,
        'http_error': http_error,
        'browser_error': browser_error,
        'intercepted_json_apis': intercepted_apis,
        'dom_analysis': dom_info,
        'navigation_clues': nav_info,
    }


def main():
    parser = argparse.ArgumentParser(description='通用会议日程网页采样探针')
    parser.add_argument('--url', required=True, help='会议官网或日程微站 URL')
    parser.add_argument('--out', default='', help='采样快照 JSON 输出路径')
    parser.add_argument('--browser', action='store_true', help='强制使用无头浏览器拦截 API')
    args = parser.parse_args()

    snapshot = sample_conference_url(args.url, force_browser=args.browser)
    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump(snapshot, f, ensure_ascii=False, indent=2)

    summary = {
        'resolved_schedule_url': snapshot['resolved_schedule_url'],
        'html_bytes': snapshot['html_bytes'],
        'used_headless_browser': snapshot['used_headless_browser'],
        'json_apis_captured': len(snapshot['intercepted_json_apis']),
        'time_ranges_in_dom': snapshot['dom_analysis'].get('time_range_occurrences', 0),
        'dates_detected': snapshot['dom_analysis'].get('dates_detected_in_dom', []),
        'top_dom_candidates': snapshot['dom_analysis'].get('dom_repeating_candidates', []),
        'pdf_links_found': len(snapshot['navigation_clues'].get('pdf_links', [])),
        'snapshot_saved_to': args.out or '(stdout)',
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
