# -*- coding: utf-8 -*-
"""
AutoBuddy 钉钉销售日报智能抽取与画像校准工具
命令行用法:
  python tools/auto_fetch_daily_reports.py --text "【拜访日报】张敏 2026-11-27 拜访上海市第六人民医院张学礼教授..."
  python tools/auto_fetch_daily_reports.py --file path/to/chat_export.txt
  python tools/auto_fetch_daily_reports.py --poll  # 自动扫描并处理网关收件箱中收到的最新群消息
"""

import os
import sys
import json
import re
import time
import argparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTBOX_DIR = os.path.join(ROOT, 'workbench', 'agent_mailbox', 'outbox')
DATA_DIR = os.path.join(ROOT, 'workbench', '领域工作台', 'src')

def parse_report_text(raw_text):
    """
    智能实体抽取器：
    从自由文本中抽取销售、日期、医院、专家PI、课题需求、技术能力、下一步
    """
    raw_blocks = re.split(r'(?=【(?:拜访日报|日报|学术拜访)】|^(?:销售|汇报人|代表)[：:])', raw_text, flags=re.M)
    blocks = [b.strip() for b in raw_blocks if len(b.strip()) > 8]
    if not blocks:
        blocks = [raw_text.strip()]

    today = time.strftime('%Y-%m-%d')
    results = []

    for block in blocks:
        # 1. 销售
        rep_name = '一线销售代表'
        rep_match = re.search(r'(?:销售|代表|汇报人|发信人)[：:\s]*([^\s\n,，(（]+)', block)
        if not rep_match:
            rep_match = re.search(r'【(?:拜访日报|日报)】\s*([^\s\n(（]+(?:\s*\([^)]+\))?)', block)
        if rep_match and len(rep_match.group(1).strip()) <= 15:
            rep_name = re.sub(r'[【】]', '', rep_match.group(1)).strip()

        # 2. 日期
        date = today
        date_match = re.search(r'(\d{4}[-/年]\d{1,2}[-/月]\d{1,2})', block)
        if date_match:
            date = re.sub(r'[年月]', '-', date_match.group(1)).replace('日', '')

        # 3. 医院
        hospital = '重点合作三甲医院'
        hosp_match = re.search(r'(?:医院|就职|单位)[：:\s]*([^\s\n,，]+(?:医院|中心|所|大学))', block)
        if hosp_match:
            hospital = hosp_match.group(1).strip()
        else:
            h_direct = re.search(r'([^\s\n,，(（【】]{2,16}(?:医院|医科大学附属医院|医学中心))', block)
            if h_direct:
                raw_hosp = h_direct.group(1).strip()
                hospital = re.sub(r'^(?:今天|昨日|下午|上午)?(?:拜访|去了)?(?:了)?', '', raw_hosp).strip()

        # 4. 专家
        pi_name = ''
        pi_match = re.search(r'(?:拜访专家|专家|医生|主任|教授|客户|PI)[：:\s]*([^\s\n,，(（]+)', block)
        if pi_match and len(pi_match.group(1).strip()) <= 6:
            pi_name = re.sub(r'教授|院士|主任|博士|医师', '', pi_match.group(1)).strip()
        if not pi_name:
            # 尝试从 "拜访了[医院][专家]" 或常见专家库中匹配
            visit_match = re.search(r'拜访(?:了)?(?:[^\s\n,，(（]+(?:医院|中心))?([^\s\n,，(（]{2,4}?)(?:教授|主任|医生|院士|团队)', block)
            if visit_match:
                pi_name = visit_match.group(1).strip()
            else:
                for candidate in ['张学礼', '王卫庆', '宁光', '吉训明', '葛均波', '霍勇', '陈子江', '乔杰']:
                    if candidate in block:
                        pi_name = candidate
                        break
        if not pi_name:
            pi_name = '重点跟进专家'

        # 5. 下一步
        next_step = '协同技术支持提供方案并持续跟进'
        next_match = re.search(r'(?:下一步|后续|计划|待办)[：:\s]*([^\n]+)', block)
        if next_match:
            next_step = next_match.group(1).strip()

        # 6. 产品能力识别
        caps = []
        low = block.lower()
        if any(w in low for w in ['蛋白', 't14', '蛋白质组', 'dia']):
            caps.append('T14 高深度血浆蛋白质组')
        if any(w in low for w in ['单细胞', '转录组', 't03', 'scrna']):
            caps.append('T03 单细胞/转录组')
        if any(w in low for w in ['cfrna', '外泌体', 'cfdna', '液体活检', 't01']):
            caps.append('T01 cfRNA/液体活检')
        if any(w in low for w in ['队列', '验证', 't10', '多中心']) or not caps:
            caps.append('T10 临床队列多组学验证')

        results.append({
            "repName": rep_name,
            "date": date,
            "piName": pi_name,
            "hospital": hospital,
            "content": block.strip(),
            "nextStep": next_step,
            "capabilities": caps
        })

    return results

def main():
    parser = argparse.ArgumentParser(description="AutoBuddy 钉钉群日报智能抽取脚本")
    parser.add_argument('--text', type=str, help="钉钉群日报原始消息文本")
    parser.add_argument('--file', type=str, help="包含群聊天记录的文本文件路径")
    parser.add_argument('--poll', action='store_true', help="扫描桥接网关接收到的钉钉群消息并自动结构化")

    args = parser.parse_args()

    raw_text = ""
    if args.text:
        raw_text = args.text
    elif args.file and os.path.exists(args.file):
        with open(args.file, 'r', encoding='utf-8') as f:
            raw_text = f.read()
    elif args.poll:
        group_file = os.path.join(OUTBOX_DIR, 'latest_group_reports.json')
        if os.path.exists(group_file):
            with open(group_file, 'r', encoding='utf-8') as f:
                items = json.load(f)
            if items:
                print(f"[AutoBuddy] 发现 {len(items)} 条已接收的钉钉群消息，开始批量智能解析...")
                raw_text = "\n\n".join([item.get('raw_text', '') for item in items if item.get('raw_text')])
            else:
                print("[AutoBuddy] 当前群消息缓冲池为空。")
                return
        else:
            print("[AutoBuddy] 暂未收到钉钉群推送消息。")
            return
    else:
        # Default test
        raw_text = """【拜访日报】张敏 (华东大区) 2026-11-27
拜访专家：上海市第六人民医院内分泌代谢科 张学礼教授
沟通要点：今天下午针对糖尿病微血管并发症（视网膜+肾病共病）拜访了张教授团队。团队计划申报新一期临床转化专项，专家手头已冻存 200 例前瞻性随访血浆标本，急需吉因加高深度血浆蛋白质组学(T14)和转录组(T03)的初筛报价单。
下一步计划：下周二前发送技术方案与报价单，协助准备申报材料。"""

    extracted = parse_report_text(raw_text)
    print(f"\n=======================================================")
    print(f"  AutoBuddy 智能抽取结果 (共 {len(extracted)} 条)")
    print(f"=======================================================")
    for idx, item in enumerate(extracted, 1):
        print(f"[{idx}] 汇报人: {item['repName']} | 日期: {item['date']}")
        print(f"    专家: {item['piName']} ({item['hospital']})")
        print(f"    匹配技术武器: {', '.join(item['capabilities'])}")
        print(f"    下一步: {item['nextStep']}")
        print(f"    详情摘要: {item['content'][:60]}...")
        print("-" * 55)

    # 保存至 outbox 供前端与钉钉同步流水线使用
    os.makedirs(OUTBOX_DIR, exist_ok=True)
    out_file = os.path.join(OUTBOX_DIR, 'structured_group_daily_reports.json')
    with open(out_file, 'w', encoding='utf-8') as f:
        json.dump(extracted, f, ensure_ascii=False, indent=2)
    print(f"[AutoBuddy] 结构化情报已沉淀至: {out_file}\n")

if __name__ == '__main__':
    main()
