# -*- coding: utf-8 -*-
import os
import sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
app_path = os.path.join(root, 'workbench', '领域工作台', 'src', 'app.js')
bridge_path = os.path.join(root, 'tools', 'workbuddy_mailbox_bridge.py')

print(f"Target app: {app_path}")
print(f"Target bridge: {bridge_path}")

# 1. Update app.js
with open(app_path, 'r', encoding='utf-8') as f:
    app_text = f.read()

if 'showDingTalkGroupModal' in app_text:
    print('app.js already contains showDingTalkGroupModal')
else:
    target_state = 'showDailyReportModal: false,'
    repl_state = '''showDailyReportModal: false,
    showDingTalkGroupModal: false,
    dingtalkGroupRawText: '',
    isExtractingGroupReports: false,
    extractedGroupReports: [],'''
    if target_state in app_text:
        app_text = app_text.replace(target_state, repl_state, 1)
        print('State properties added to app.js')
    else:
        print('ERROR: target_state not found in app.js')
        sys.exit(1)

    target_method_anchor = "this.showDailyReportModal = false;"
    # Find the occurrence inside submitDailyReport
    idx = app_text.find("submitDailyReport()")
    if idx == -1:
        print("ERROR: submitDailyReport() not found in app.js")
        sys.exit(1)

    close_idx = app_text.find("showPIDrawer: false,", idx)
    if close_idx == -1:
        print("ERROR: showPIDrawer anchor not found")
        sys.exit(1)

    # We want to insert right before showPIDrawer: false,
    methods_code = '''
    openDingTalkGroupModal() {
      this.showDingTalkGroupModal = true;
    },

    fillSampleGroupReport() {
      this.dingtalkGroupRawText = `【拜访日报】张敏 (华东大区) 2026-11-27
拜访专家：上海市第六人民医院内分泌代谢科 张学礼教授
沟通要点：今天下午针对糖尿病微血管并发症（视网膜+肾病共病）拜访了张教授团队。团队计划申报新一期临床转化专项，专家手头已冻存 200 例前瞻性随访血浆标本，急需吉因加高深度血浆蛋白质组学(T14)和转录组(T03)的初筛报价单。
下一步计划：下周二前发送技术方案与报价单，协助准备申报材料。

【拜访日报】李娜 (华北区) 2026-11-27
拜访专家：首都医科大学宣武医院神经内科 吉训明院士团队
沟通要点：针对中国脑卒中百万减残工程临床队列进行对接。团队具备完善的急性期脑血管病生物样本库，有意向在外周血微量 cfRNA 液体活检(T01)与超敏蛋白组学方向展开合作。
下一步计划：对接学术秘书，摸清首批拟启动盲筛的 100 例样本排期。`;
    },

    extractGroupReports() {
      const text = (this.dingtalkGroupRawText || '').trim();
      if (!text) return;
      this.isExtractingGroupReports = true;

      const rawBlocks = text.split(/(?=【(?:拜访日报|日报|学术拜访)】|^(?:销售|汇报人|代表)[：:])/m)
        .map(b => b.trim())
        .filter(b => b.length > 8);

      const blocks = rawBlocks.length ? rawBlocks : [text];
      const results = [];
      const today = new Date().toISOString().slice(0, 10);

      for (const block of blocks) {
        // 1. 销售姓名
        let repName = '一线销售代表';
        const repMatch = block.match(/(?:销售|代表|汇报人|发信人)[：:\s]*([^\s\n,，(（]+)/) ||
                         block.match(/【(?:拜访日报|日报)】\s*([^\s\n(（]+(?:\s*\([^)]+\))?)/);
        if (repMatch && repMatch[1]) {
          repName = repMatch[1].replace(/【|】/g, '').trim();
        } else {
          for (const s of (this.salespeople || [])) {
            if (block.includes(s.name)) { repName = s.label || s.name; break; }
          }
        }

        // 2. 日期
        let date = today;
        const dateMatch = block.match(/(\d{4}[-/年]\d{1,2}[-/月]\d{1,2})/);
        if (dateMatch) date = dateMatch[1].replace(/[年月]/g, '-').replace(/日/g, '');

        // 3. 专家姓名
        let piName = '';
        const piMatch = block.match(/(?:拜访专家|专家|医生|主任|教授|客户|PI)[：:\s]*([^\s\n,，(（]+)/);
        if (piMatch && piMatch[1]) {
          piName = piMatch[1].replace(/教授|院士|主任|博士|医师/g, '').trim();
        } else {
          for (const p of this.piList) {
            if (p.name && p.name.length >= 2 && block.includes(p.name)) {
              piName = p.name;
              break;
            }
          }
          if (!piName) {
            for (const [key, exp] of expertMap.entries()) {
              if (exp.display_name && exp.display_name.length >= 2 && block.includes(exp.display_name)) {
                piName = exp.display_name;
                break;
              }
            }
          }
        }
        if (!piName) piName = '重点跟进专家';

        // 4. 医院
        let hospital = '重点合作三甲医院';
        const hospMatch = block.match(/(?:医院|就职|单位)[：:\s]*([^\s\n,，]+(?:医院|中心|所|大学))/);
        if (hospMatch && hospMatch[1]) {
          hospital = hospMatch[1].trim();
        } else {
          const matchedPI = this.piList.find(p => p.name === piName);
          if (matchedPI) hospital = matchedPI.hospital;
          else {
            const hDirect = block.match(/([^\s\n,，(（]{2,16}(?:医院|医科大学附属医院|医学中心))/);
            if (hDirect) hospital = hDirect[1].trim();
          }
        }

        // 5. 下一步计划
        let nextStep = '协同技术支持提供方案并持续跟进';
        const nextMatch = block.match(/(?:下一步|后续|计划|待办)[：:\s]*([^\n]+)/);
        if (nextMatch && nextMatch[1]) nextStep = nextMatch[1].trim();

        // 6. 识别匹配产品能力
        const caps = [];
        const lowBlock = block.toLowerCase();
        if (/蛋白|t14|蛋白质组/.test(lowBlock)) caps.push('T14 高深度血浆蛋白质组');
        if (/单细胞|转录组|t03|scrna/.test(lowBlock)) caps.push('T03 单细胞/转录组');
        if (/cfrna|外泌体|cfdna|液体活检|t01/.test(lowBlock)) caps.push('T01 cfRNA/液体活检');
        if (/队列|验证|t10|多中心/.test(lowBlock) || caps.length === 0) caps.push('T10 临床队列多组学验证');

        // 7. 提取要点内容
        let content = block.replace(/【[^】]+】/g, '')
          .replace(/(?:销售|代表|汇报人|拜访专家|下一步|后续计划)[：:][^\n]*\n?/g, '')
          .trim();
        if (content.length < 10) content = block.trim();

        results.push({
          repName,
          date,
          piName,
          hospital,
          content,
          nextStep,
          capabilities: caps
        });
      }

      this.extractedGroupReports = results;
      this.isExtractingGroupReports = false;
      this.showToast(`成功智能抽取 ${results.length} 条群日报，请核对后确认归档`, 'success');
    },

    confirmBatchGroupReports() {
      if (!this.extractedGroupReports.length) return;
      let count = 0;
      for (const item of this.extractedGroupReports) {
        // 1. 写入 visitReports
        this.visitReports.unshift({
          id: 'vr_group_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          repName: item.repName,
          date: item.date,
          piName: item.piName,
          qualityTag: `${item.hospital} · 钉钉群提取`,
          content: item.content,
          nextStep: item.nextStep
        });

        // 2. 写入 intelList
        this.intelList.unshift({
          id: 'intel_group_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          piName: item.piName,
          hospital: item.hospital,
          type: item.capabilities[0] ? `${item.capabilities[0]} · 群情报` : '客户需求校准',
          content: item.content,
          date: item.date,
          synced: true
        });

        // 3. 校准或合成 PI
        let existingPI = this.piList.find(p => p.name === item.piName);
        if (existingPI) {
          existingPI.starred = true;
          existingPI.taskStatus = '跟进中';
          if (!existingPI.syncedIntel) existingPI.syncedIntel = [];
          existingPI.syncedIntel.unshift({
            id: 'intel_feed_' + Date.now(),
            type: '钉钉群日报提取',
            content: item.content,
            date: item.date
          });
          existingPI.syncedIntelCount = existingPI.syncedIntel.length;
          existingPI.cutIn = `一线群日报反馈：${item.content.slice(0, 48)}...，建议针对${item.capabilities.join('与')}快速提供报价与技术SOP。`;
        } else {
          const newPI = synthesizePIFromClues({
            name: item.piName,
            hospital: item.hospital,
            topic: item.content,
            conf: '钉钉群日报提取',
            cutIn: `一线代表群日报跟进：${item.content.slice(0, 50)}...`,
            role: '临床专家PI',
            scoreLabel: '一线核实线索',
            intel: { type: '钉钉群日报提取', content: item.content }
          });
          newPI.starred = true;
          newPI.capabilities = item.capabilities;
          this.piList.unshift(newPI);
          this.saveSynthesizedPI(newPI);
        }
        count++;
      }

      writeStore('clinical-workbench:visit-reports:v2', this.visitReports);
      writeStore('clinical-workbench:intel-list:v2', this.intelList);
      this.showDingTalkGroupModal = false;
      this.dingtalkGroupRawText = '';
      this.extractedGroupReports = [];
      this.showToast(`🎉 成功结构化归档 ${count} 条钉钉群日报并已校准 PI 画像！`, 'success');
    },

    '''
    app_text = app_text[:close_idx] + methods_code + app_text[close_idx:]
    with open(app_path, 'w', encoding='utf-8') as f:
        f.write(app_text)
    print('app.js successfully updated with methods!')

# 2. Update workbuddy_mailbox_bridge.py
with open(bridge_path, 'r', encoding='utf-8') as f:
    bridge_text = f.read()

if '/api/dingtalk/group-report' in bridge_text:
    print('workbuddy_mailbox_bridge.py already has /api/dingtalk/group-report endpoint')
else:
    anchor = "elif self.path == '/api/mailbox/dispatch-literature':"
    endpoint_code = '''elif self.path == '/api/dingtalk/group-report':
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

        '''
    if anchor in bridge_text:
        bridge_text = bridge_text.replace(anchor, endpoint_code + anchor, 1)
        with open(bridge_path, 'w', encoding='utf-8') as f:
            f.write(bridge_text)
        print('bridge successfully updated with group-report endpoint!')
    else:
        print('ERROR: anchor not found in bridge!')
        sys.exit(1)

print('SUCCESS: All files patched successfully!')
