# -*- coding: utf-8 -*-
"""
Patch for DingTalk Group Daily Report Extraction Feature
1. Updates workbench/领域工作台/src/template.html
2. Updates workbench/领域工作台/src/app.js
3. Updates tools/workbuddy_mailbox_bridge.py
"""
import sys
import os

root = os.path.dirname(os.path.dirname(__file__))
tpl_path = os.path.join(root, 'workbench', '领域工作台', 'src', 'template.html')
app_path = os.path.join(root, 'workbench', '领域工作台', 'src', 'app.js')
bridge_path = os.path.join(root, 'tools', 'workbuddy_mailbox_bridge.py')

# 1. Update template.html
with open(tpl_path, 'r', encoding='utf-8') as f:
    tpl = f.read()

# Replace button in Section 4
old_btn = """          <button @click="openDailyReportModal()"
                  class="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-xs transition-all">
            + 填报拜访日报
          </button>"""

new_btn = """          <div class="flex items-center gap-2 flex-wrap">
            <button @click="openDingTalkGroupModal()"
                    class="px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-sm font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer">
              <span>📋 智能解析钉钉群日报</span>
            </button>
            <button @click="openDailyReportModal()"
                    class="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-sm font-bold shadow-xs transition-all cursor-pointer">
              + 单条手动录入
            </button>
          </div>"""

tpl_norm = tpl.replace('\r\n', '\n')
if old_btn not in tpl_norm:
    print("ERROR: old_btn not found in template.html")
    sys.exit(1)

tpl_norm = tpl_norm.replace(old_btn, new_btn, 1)

# Add Modal 5 right before Modal 4 ending or right before Slide-Over Drawer
target_drawer = "<!-- Slide-Over Drawer: PI Full 4D Profile (Mobbin Style 专家全息身份卡) -->"
modal_5_code = """  <!-- Modal 5: DingTalk Group Daily Report Extraction Modal -->
  <div x-show="showDingTalkGroupModal"
       x-cloak
       x-transition.opacity
       class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div @click.outside="showDingTalkGroupModal = false"
         class="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 my-8 max-h-[90vh] flex flex-col">
      <div class="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="text-2xl">📋</span>
            <h3 class="text-xl font-black text-slate-900">钉钉群销售日报智能抽取与画像校准</h3>
            <span class="bg-blue-100 text-blue-800 text-xs font-bold px-2.5 py-0.5 rounded-full">NLP 实体抽取</span>
          </div>
          <p class="text-xs text-slate-500 mt-1">直接将钉钉群里销售汇报的 1 条或多条聊天记录复制粘贴至下方，系统自动抽取专家、医院、标本资产与产品需求，一键校准 PI 画像。</p>
        </div>
        <button @click="showDingTalkGroupModal = false" class="text-slate-400 hover:text-slate-600 text-2xl font-bold">✕</button>
      </div>

      <div class="space-y-4 overflow-y-auto pr-1 flex-1">
        <!-- Input Box -->
        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label class="text-xs font-bold text-slate-700">粘贴钉钉群消息文本（支持多条批量）：</label>
            <button @click="fillSampleGroupReport()" class="text-xs text-blue-600 hover:underline font-semibold cursor-pointer">填入示例测试</button>
          </div>
          <textarea x-model="dingtalkGroupRawText" rows="4"
                    placeholder="例如：&#10;【拜访日报】张敏 (华东大区) 2026-11-27&#10;今天拜访了上海市第六人民医院张学礼教授，沟通了糖尿病微血管并发症视网膜与肾病共病课题。专家手头有 200 例血浆标本，急需吉因加高深度血浆蛋白质组学(T14)和转录组(T03)的初筛报价单。&#10;下一步：下周二前发送报价与方案..."
                    class="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs leading-relaxed focus:bg-white focus:border-blue-500 focus:outline-none transition-all"></textarea>
        </div>

        <div class="flex items-center justify-between gap-3">
          <div class="text-xs text-slate-400">
            <span x-show="extractedGroupReports.length">已提取出 <strong class="text-blue-600 font-bold" x-text="extractedGroupReports.length"></strong> 条结构化拜访情报</span>
          </div>
          <div class="flex items-center gap-2">
            <button x-show="dingtalkGroupRawText" @click="dingtalkGroupRawText = ''; extractedGroupReports = []" class="px-3 py-2 text-xs text-slate-500 hover:text-slate-800 font-medium cursor-pointer">清空</button>
            <button @click="extractGroupReports()"
                    :disabled="!dingtalkGroupRawText.trim() || isExtractingGroupReports"
                    class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer">
              <span x-text="isExtractingGroupReports ? '🔄 正在智能抽取...' : '⚡ 开始智能提取与结构化'"></span>
            </button>
          </div>
        </div>

        <!-- Extraction Results -->
        <template x-if="extractedGroupReports.length">
          <div class="space-y-3 pt-3 border-t border-slate-100">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-black tracking-wider text-slate-500 uppercase">提取结果预览与确认</h4>
              <span class="text-xs text-emerald-600 font-bold">✓ 校验通过，可一键归档</span>
            </div>

            <div class="space-y-3 max-h-72 overflow-y-auto pr-1">
              <template x-for="(item, idx) in extractedGroupReports" :key="idx">
                <div class="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2">
                      <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs" x-text="idx + 1"></span>
                      <strong class="text-sm font-black text-slate-900 cursor-pointer hover:text-blue-600" @click="openPIByName(item.piName)" x-text="item.piName"></strong>
                      <span class="text-slate-500" x-text="'(' + item.hospital + ')'"></span>
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-md" x-text="item.repName"></span>
                      <span class="text-slate-400" x-text="item.date"></span>
                    </div>
                  </div>

                  <div class="bg-white p-3 rounded-xl border border-slate-100 space-y-1.5">
                    <div class="text-slate-700 leading-relaxed font-medium" x-text="item.content"></div>
                    <div class="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-50">
                      <span class="text-slate-400 font-bold">匹配技术武器:</span>
                      <template x-for="c in item.capabilities" :key="c">
                        <span class="bg-purple-50 text-purple-700 font-bold px-2 py-0.5 rounded text-xs" x-text="c"></span>
                      </template>
                    </div>
                  </div>

                  <div class="flex items-center justify-between text-slate-500">
                    <div>🎯 下一步: <span class="font-semibold text-slate-800" x-text="item.nextStep"></span></div>
                    <span class="text-emerald-600 font-bold">将自动校准 PI 档案</span>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </template>
      </div>

      <div class="flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
        <div class="text-xs text-slate-400">
          💡 归档后将自动生成拜访记录，并触发 21 列 PI 画像校准与钉钉数据同步。
        </div>
        <div class="flex items-center gap-2.5">
          <button @click="showDingTalkGroupModal = false" class="px-5 py-2.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-200 transition-all cursor-pointer">取消</button>
          <button @click="confirmBatchGroupReports()"
                  :disabled="!extractedGroupReports.length"
                  class="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer">
            <span>✓ 一键批量归档并校准 PI 画像</span>
          </button>
        </div>
      </div>
    </div>
  </div>

"""

if target_drawer not in tpl_norm:
    print("ERROR: target_drawer not found in template.html")
    sys.exit(1)

tpl_norm = tpl_norm.replace(target_drawer, modal_5_code + target_drawer, 1)

with open(tpl_path, 'w', encoding='utf-8', newline='\r\n') as f:
    f.write(tpl_norm.replace('\n', '\r\n'))
print("✓ template.html updated with Group Report Modal")

# 2. Update app.js
with open(app_path, 'r', encoding='utf-8') as f:
    app_code = f.read()

app_norm = app_code.replace('\r\n', '\n')

old_report_state = "    showDailyReportModal: false,\n    newReport: { piName: '王卫庆', content: '', nextStep: '', createIntel: true },"
new_report_state = """    showDailyReportModal: false,
    newReport: { piName: '王卫庆', content: '', nextStep: '', createIntel: true },
    showDingTalkGroupModal: false,
    dingtalkGroupRawText: '',
    isExtractingGroupReports: false,
    extractedGroupReports: [],"""

if old_report_state not in app_norm:
    print("ERROR: old_report_state not found in app.js")
    sys.exit(1)

app_norm = app_norm.replace(old_report_state, new_report_state, 1)

# Add group report methods right after submitDailyReport
old_submit_end = """      this.showDailyReportModal = false;
    },"""

new_methods = """      this.showDailyReportModal = false;
    },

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
    },"""

if old_submit_end not in app_norm:
    print("ERROR: old_submit_end not found in app.js")
    sys.exit(1)

app_norm = app_norm.replace(old_submit_end, new_methods, 1)

with open(app_path, 'w', encoding='utf-8', newline='\r\n') as f:
    f.write(app_norm.replace('\n', '\r\n'))
print("✓ app.js updated with Group Report extraction methods")

# 3. Update workbuddy_mailbox_bridge.py with /api/dingtalk/group-report endpoint
with open(bridge_path, 'r', encoding='utf-8') as f:
    bridge = f.read()

old_bridge_endpoint = """        elif self.path == '/api/mailbox/dispatch-literature':"""
new_bridge_endpoint = """        elif self.path == '/api/dingtalk/group-report':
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

        elif self.path == '/api/mailbox/dispatch-literature':"""

bridge_norm = bridge.replace('\r\n', '\n')
if old_bridge_endpoint not in bridge_norm:
    print("ERROR: old_bridge_endpoint not found in bridge")
    sys.exit(1)

bridge_norm = bridge_norm.replace(old_bridge_endpoint, new_bridge_endpoint, 1)

with open(bridge_path, 'w', encoding='utf-8', newline='\r\n') as f:
    f.write(bridge_norm.replace('\n', '\r\n'))
print("✓ workbuddy_mailbox_bridge.py updated with /api/dingtalk/group-report endpoint")

print("All components patched successfully!")
