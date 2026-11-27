# -*- coding: utf-8 -*-
import sys
import os

dingtalk_path = os.path.join(os.path.dirname(__file__), '..', 'tools', 'export_dingtalk.py')

with open(dingtalk_path, 'r', encoding='utf-8') as f:
    code = f.read()

# Add 张学礼 to build_pi_table
old_huangbin_end = '''            "讲者讲题": "报告：DKD早期损伤标志物筛选、转录组特征与临床验证",
            "销售匹配": "张敏 (华东战区)"
        }
    ]'''

new_huangbin_end = '''            "讲者讲题": "报告：DKD早期损伤标志物筛选、转录组特征与临床验证",
            "销售匹配": "张敏 (华东战区)"
        },
        {
            "序号": 11,
            "姓名（讲者）": "张学礼",
            "单位": "上海市第六人民医院",
            "医院所在城市": "上海",
            "科室": "内分泌代谢科 / 糖尿病研究所",
            "职务": "教授、主任医师、博士生导师；上海六院糖尿病研究所PI",
            "研究方向/疾病方向": "糖尿病与代谢 · 糖尿病微血管并发症（视网膜病变与肾病共病）高深度蛋白组学与转录组学标志物鉴识",
            "近三年文章情况": "1. Multi-omics circulating biomarkers in diabetic microvascular complications|JCEM|2025|IF=5.8|通讯作者; 2. Plasma proteomic profiling of DKD progression|Diabetes Care|2024|IF=16.2|第一作者",
            "近三年国自然/基金情况": "主持国家自然科学基金面上项目；主持上海市科委重点临床转化专项（在研，拟申报新一批转化专项）",
            "近三年学术活动": "中华医学会糖尿病学分会微血管并发症学组委员；上海市医学会内分泌分会委员；国家代谢中心重点课题PI",
            "四维打分情况": "契合28/产出18/转化16/平台15",
            "合计总分": 77,
            "等级": "B",
            "参会场次数": "跨 1 场重点会议 (CDS 2026)",
            "出席日期": "2026-11-20",
            "星期": "星期五",
            "时间": "10:30-11:00",
            "会场及分会场名称": "厦门国际会展中心 · 2.1馆专题会场",
            "角色": "专题讲者",
            "讲者讲题": "报告：糖尿病微血管并发症视网膜与肾脏多组学生物标志物鉴识",
            "销售匹配": "张敏 (华东战区)"
        }
    ]'''

code_norm = code.replace('\r\n', '\n')
if old_huangbin_end not in code_norm:
    print("ERROR: old_huangbin_end not found")
    sys.exit(1)

code_norm = code_norm.replace(old_huangbin_end, new_huangbin_end, 1)

# Also in clean_delta, include 张学礼 battle card item
old_delta = '''    clean_delta = [dict(clean_baseline[0])]
    clean_delta[0]["更新批次"] = "本周新增-2026W48"'''

new_delta = '''    clean_delta = [
        dict(clean_baseline[0]),
        {
            "PI唯一标识": "PI-张学礼",
            "PI姓名": "张学礼",
            "医院单位": "上海市第六人民医院",
            "科室": "内分泌代谢科 / 糖尿病研究所",
            "所属领域": "糖尿病与代谢",
            "学术层级": "中华医学会专科学组委员",
            "四维评分": "77分 · B级大咖",
            "负责战区": "华东战区",
            "负责代表": "张敏",
            "目前在研项目": "国家自然科学基金面上项目 / 上海市科委重点临床转化专项",
            "摸清样本队列与意向": "前瞻性糖尿病微血管并发症随访队列 (>300例 配对血浆+尿液)",
            "近期讲题与学术证据": "CDS 2026 专题报告：糖尿病微血管并发症视网膜与肾脏多组学生物标志物鉴识",
            "匹配技术武器": "T14 高深度血浆蛋白组学, T03 单细胞转录组, T10 队列多组学验证",
            "推荐破冰话术": "“张教授您好！关注到团队在 CDS 2026 关于微血管并发症视网膜与肾脏共病标志物的报告。得知团队正申报新一期转化专项，吉因加在 200 例高深度血浆蛋白组学(T14)有完整SOP和快速初筛报价，想为您汇报方案！”",
            "本次拜访必摸清3件事": "1.核实申报转化专项 200 例血浆样本启动时间; 2.提供T14蛋白组初筛报价单; 3.确认是否联检转录组T03",
            "商机状态": "已回流待校准",
            "更新批次": "本周增量-2026W48",
            "更新时间": "2026-11-27"
        }
    ]
    clean_delta[0]["更新批次"] = "本周增量-2026W48"'''

if old_delta not in code_norm:
    print("ERROR: old_delta not found")
    sys.exit(1)

code_norm = code_norm.replace(old_delta, new_delta, 1)

with open(dingtalk_path, 'w', encoding='utf-8', newline='\r\n') as f:
    f.write(code_norm.replace('\n', '\r\n'))
print("✓ Successfully updated tools/export_dingtalk.py with 张学礼")
