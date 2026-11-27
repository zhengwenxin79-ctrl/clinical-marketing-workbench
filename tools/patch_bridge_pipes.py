# -*- coding: utf-8 -*-
import sys
import os

bridge_path = os.path.join(os.path.dirname(__file__), '..', 'tools', 'workbuddy_mailbox_bridge.py')

with open(bridge_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

for i, line in enumerate(lines):
    if 'cfRNA / 外泌体|GM-seq 甲基化' in line:
        lines[i] = line.replace('|', ' 或 ')
        print(f"✓ Replaced pipes in line {i+1}")
    elif '已公布详细日程|部分获取分论坛' in line:
        lines[i] = line.replace('|', ' 或 ')
        print(f"✓ Replaced pipes in line {i+1}")
    elif 'cmd = [cli_path, \'-p\', prompt, \'-y\', \'--output-format\', \'json\']' in line:
        indent = line[:len(line) - len(line.lstrip())]
        lines[i] = f"{indent}safe_prompt = prompt.replace('|', ' 或 ').replace('&', ' 与 ').replace('^', '').replace('<', '').replace('>', '')\n{indent}cmd = [cli_path, '-p', safe_prompt, '-y', '--output-format', 'json']\n"
        print(f"✓ Injected safe_prompt in line {i+1}")

with open(bridge_path, 'w', encoding='utf-8', newline='\r\n') as f:
    f.writelines(lines)

print("✓ Successfully patched workbuddy_mailbox_bridge.py")
