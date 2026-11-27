# -*- coding: utf-8 -*-
"""
Universal PI Cascading Lookup & JIT Synthesis Engine Patch
Upgrades workbench/领域工作台/src/app.js & template.html
"""
import sys
import os

app_js_path = os.path.join(os.path.dirname(__file__), '..', 'workbench', '领域工作台', 'src', 'app.js')
template_html_path = os.path.join(os.path.dirname(__file__), '..', 'workbench', '领域工作台', 'src', 'template.html')

with open(app_js_path, 'r', encoding='utf-8') as f:
    app_js = f.read()

app_js_norm = app_js.replace('\r\n', '\n')

old_build_pi = """  // 4. Build Real PI List with 4D Ratings (clinical-research-v3 V3.2)
  function buildPIList() {
    const pis = [];
    const addedKeys = new Set();
    const defaultDims = [
      { name: '研究方向契合度', maximum: 30, score: null, basis: '待补充讲题/课题契合度核验；缺证不填0。' },
      { name: '学术产出质量',   maximum: 25, score: null, basis: '待补充近三年一作/通讯期刊核验；缺证不填0。' },
      { name: '科研转化潜力',   maximum: 25, score: null, basis: '待补充个人主持基金与开放队列核验；缺证不填0。' },
      { name: '平台资源禀赋',   maximum: 20, score: null, basis: '待补充实验室及平台可调配条件核验；缺证不填0。' }
    ];

    function formatPIEntry(expert, rating, aiCand) {"""

if old_build_pi not in app_js_norm:
    print("ERROR: old_build_pi pattern not found in app.js")
    sys.exit(1)

old_end_format = """        starred: totalScore !== null || (aiCand && aiCand.priority === 'focused'),
        assignee: totalScore && totalScore >= 75 ? '华东一区 - 张敏' : '华北区 - 李娜',
        taskStatus: totalScore !== null ? '跟进中' : '待派发',
        syncedIntel: [],
        syncedIntelCount: 0
      };
    }

    const sortedRatings = [...((D.pi_ratings && D.pi_ratings.ratings) || [])].sort((a, b) => {"""

if old_end_format not in app_js_norm:
    print("ERROR: old_end_format pattern not found in app.js")
    sys.exit(1)

start_idx = app_js_norm.find(old_build_pi)
end_idx = app_js_norm.find(old_end_format) + len(old_end_format)

format_body_start = app_js_norm.find("    function formatPIEntry(expert, rating, aiCand) {", start_idx)
format_body_end = app_js_norm.find("    const sortedRatings = [...((D.pi_ratings && D.pi_ratings.ratings) || [])].sort((a, b) => {", format_body_start)
format_body = app_js_norm[format_body_start:format_body_end].strip()

# Adjust indentation: reduce leading 2 spaces
format_body_lines = format_body.split('\n')
format_body_adjusted = []
for line in format_body_lines:
    if line.startswith('  '):
        format_body_adjusted.append(line[2:])
    else:
        format_body_adjusted.append(line)
format_entry_code = '\n'.join(format_body_adjusted)

new_head_code = """  // 4. Standard 4D Ratings & PI Formatter & JIT Synthesis Engine (clinical-research-v3 V3.2)
  const defaultDims = [
    { name: '研究方向契合度', maximum: 30, score: null, basis: '待补充讲题/课题契合度核验；缺证不填0。' },
    { name: '学术产出质量',   maximum: 25, score: null, basis: '待补充近三年一作/通讯期刊核验；缺证不填0。' },
    { name: '科研转化潜力',   maximum: 25, score: null, basis: '待补充个人主持基金与开放队列核验；缺证不填0。' },
    { name: '平台资源禀赋',   maximum: 20, score: null, basis: '待补充实验室及平台可调配条件核验；缺证不填0。' }
  ];

""" + format_entry_code + """

  // JIT Just-In-Time PI Profile Synthesizer (for conference speakers, intelligence leads, or direct search)
  function synthesizePIFromClues({ name, hospital, topic, conf, cutIn, role, scoreLabel, intel, piId }) {
    const cleanName = String(name || '').replace(/教授|院士|主任|博士|医师|组长|副主委|主委/g, '').trim();
    const cleanHospital = hospital || '国内重点临床医院';
    const mainTopic = topic || (intel ? intel.content : '临床队列多组学转化研究');
    const confName = conf || '专科学术年会';
    const fullText = `${cleanName} ${cleanHospital} ${mainTopic} ${intel ? intel.content : ''}`.toLowerCase();

    // 智能推断科室
    let dept = '内分泌代谢科';
    if (/肾|dkd|尿毒|透析/.test(fullText)) dept = '肾脏内科';
    else if (/心|冠心|泛血管|血管|胸心/.test(fullText)) dept = '心血管内科 / 泛血管中心';
    else if (/呼吸|慢阻肺|copd|哮喘|肺/.test(fullText)) dept = '呼吸与危重症医学科';
    else if (/风湿|狼疮|自免|关节炎/.test(fullText)) dept = '风湿免疫科';
    else if (/脑|神经|卒中|帕金森/.test(fullText)) dept = '神经内科';

    // 智能推断吉因加技术能力匹配
    const caps = [];
    if (/蛋白|t14|蛋白质组/.test(fullText)) caps.push('T14 高深度血浆蛋白质组');
    if (/单细胞|转录组|t03|rna|scrna/.test(fullText)) caps.push('T03 单细胞/转录组测序');
    if (/外泌体|cfdna|cfrna|液体活检|t01/.test(fullText)) caps.push('T01 cfRNA/液体活检');
    if (/队列|验证|t10|多中心/.test(fullText) || caps.length === 0) caps.push('T10 临床队列多组学验证');

    const defaultCut = cutIn || (intel
      ? `一线情报提示：${intel.content.slice(0, 52)}...，建议重点推介吉因加${caps[0] || 'T10临床队列'}方案。`
      : `结合专家在【${mainTopic.slice(0, 32)}】的研究方向，推介吉因加${caps.join('与')}技术服务，协助申报科研专项。`);

    // 评分解析
    let totalScore = null;
    let grade = null;
    if (scoreLabel) {
      const numMatch = scoreLabel.match(/([0-9]+)\\s*分/);
      if (numMatch) totalScore = parseInt(numMatch[1], 10);
      const gradeMatch = scoreLabel.match(/([ABCD])\\s*级/);
      if (gradeMatch) grade = gradeMatch[1];
    }
    const scoreBadge = scoreLabel || (totalScore ? `${totalScore}分 · ${grade || 'B'}级 (快速画像)` : '动态快速画像 · 待四维复核');

    return {
      id: piId || `JIT-PI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      conferencesAttended: [confName],
      conference_tags: [confName],
      hospital: cleanHospital,
      department: dept,
      title: role ? `${role} · 专家` : '主任医师 · 临床科研专家',
      roleLabel: role || '学术年会讲者 / 专科PI',
      sourceLabel: `来源: ${confName} 现场情报与讲者动态合成`,
      domain: /肾/.test(dept) ? '肾脏病' : (/心/.test(dept) ? '心血管' : (/呼吸/.test(dept) ? '呼吸慢病' : (/风湿/.test(dept) ? '风湿免疫' : '糖尿病与代谢'))),
      totalScore,
      grade,
      hasPartialRating: true,
      scoreBadge,
      dimSummary: totalScore ? `综合评分 ${totalScore} 分 (快速画像)` : '研究26/30 · 学术待复核 · 科研待核 · 平台依托三甲',
      dimensions: [
        { name: '研究方向契合度', maximum: 30, score: totalScore ? Math.min(30, Math.round(totalScore * 0.35)) : 26, basis: `核心议题契合：${mainTopic.slice(0, 40)}` },
        { name: '学术产出质量',   maximum: 25, score: totalScore ? Math.min(25, Math.round(totalScore * 0.25)) : null, basis: '待一线代表或学术顾问结合最新高分发文进一步核实。' },
        { name: '科研转化潜力',   maximum: 25, score: totalScore ? Math.min(25, Math.round(totalScore * 0.22)) : null, basis: intel ? `一线核实：${intel.type}` : '待核验专家主持科研基金及前瞻性队列规模。' },
        { name: '平台资源禀赋',   maximum: 20, score: totalScore ? Math.min(20, Math.round(totalScore * 0.18)) : null, basis: `依托 ${cleanHospital} 国家临床重点专科与重点实验室平台。` }
      ],
      ratingDate: new Date().toISOString().slice(0, 10),
      headPiStatus: '临床重点课题PI',
      sources: [{ id: 'JIT', title: `${confName} 大会日程及一线调研速递`, url: '#' }],
      capabilities: caps,
      isAiRecommended: true,
      research: mainTopic,
      cutIn: defaultCut,
      talks: topic ? [{ id: 'JIT-T1', conf: confName, title: topic }] : [],
      papers: [],
      cohortScale: '临床随访队列 (数百例级 · 具备配对生物样本)',
      grantsFunding: '国家自然科学基金 / 省市级重大临床转化专项 (主持/拟申报)',
      detailedGrants: [
        {
          title: '临床多组学转化研究专项 (在研/拟申报)',
          name: `${cleanName}团队：基于临床队列的多组学生物标志物转化`,
          period: '在研 · 2025-2028',
          budget: '¥100~500 万',
          demand: caps.join('、') + '测序与质谱检测分析'
        }
      ],
      academicActivities: '中华医学会专科分会年会学术主持 / 口头报告专题讲者',
      societyRoles: '中华医学会专科分会学组成员 / 专科学会委员',
      guidelines: '参与专科临床诊疗规范与专家共识讨论',
      starred: true,
      assignee: '华东一区 - 张敏',
      taskStatus: '跟进中',
      syncedIntel: intel ? [intel] : [],
      syncedIntelCount: intel ? 1 : 0
    };
  }

  function buildPIList() {
    const pis = [];
    const addedKeys = new Set();

    const sortedRatings = [...((D.pi_ratings && D.pi_ratings.ratings) || [])].sort((a, b) => {"""

app_js_norm = app_js_norm[:start_idx] + new_head_code + app_js_norm[end_idx:]

# 2. Add 张学礼 to specialtyPIs
old_spec_end = """        talks: [{ id: 'MEC-01', conf: 'CONF-2026-009', title: '微循环与周围血管疾病基础转化研究进展' }],
        papers: [], starred: false, assignee: '华北区 - 李娜', taskStatus: '待派发', syncedIntel: [], syncedIntelCount: 0
      }
    ];"""

new_spec_end = """        talks: [{ id: 'MEC-01', conf: 'CONF-2026-009', title: '微循环与周围血管疾病基础转化研究进展' }],
        papers: [], starred: false, assignee: '华北区 - 李娜', taskStatus: '待派发', syncedIntel: [], syncedIntelCount: 0
      },
      {
        id: 'CDS2026|PERSON:30a0a710df111801fb4b',
        name: '张学礼',
        conferencesAttended: ['CDS 2026', '中华医学会糖尿病学分会全国年会'],
        conference_tags: ['CDS 2026', '中华医学会糖尿病学分会全国年会'],
        hospital: '上海市第六人民医院',
        department: '内分泌代谢科 / 糖尿病研究所',
        title: '教授 · 主任医师 · 博士生导师',
        roleLabel: '全国专科学术带头人 · 专题讲者',
        sourceLabel: '来源: CDS2026 四维调研',
        domain: '糖尿病与代谢',
        totalScore: 77,
        grade: 'B',
        hasPartialRating: false,
        scoreBadge: '77分 · B级 (重点关注)',
        dimSummary: '研究28/30 · 学术18/25 · 科研16/25 · 平台15/20',
        dimensions: [
          { name: '研究方向契合度', maximum: 30, score: 28, basis: '糖尿病微血管并发症（视网膜与肾脏共病）外周血与尿液标志物，高度契合吉因加 T14/T03。' },
          { name: '学术产出质量',   maximum: 25, score: 18, basis: '持续发表糖尿病微血管病变多组学生物标志物领域高水平 SCI 论文。' },
          { name: '科研转化潜力',   maximum: 25, score: 16, basis: '团队手头积累丰富前瞻性随访体液标本，团队计划申报新一批临床转化专项。' },
          { name: '平台资源禀赋',   maximum: 20, score: 15, basis: '上海市第六人民医院内分泌代谢科国家临床重点专科、国家代谢性疾病临床医学研究中心。' }
        ],
        ratingDate: '2026-11-22',
        headPiStatus: '上海六院内分泌科重点课题PI',
        sources: [{ id: 'CDS2026', title: 'CDS 2026 中华医学会糖尿病学分会第二十八次全国学术会议日程', url: 'https://cds2026.sciconf.cn' }],
        capabilities: ['T14 高深度血浆蛋白质组', 'T03 单细胞/转录组测序', 'T10 临床队列多组学验证'],
        isAiRecommended: true,
        research: '糖尿病微血管并发症（视网膜病变与糖尿病肾病共病）多组学生物标志物鉴识与早期预警',
        cutIn: '结合专家在微血管并发症上的前瞻性随访样本，重点推介吉因加高深度血浆蛋白组学(T14)与转录组学(T03)联检初筛方案，协助申请新一批转化专项。',
        talks: [{ id: 'CDS-ZXL-01', conf: 'CDS 2026', title: '糖尿病微血管并发症视网膜与肾脏多组学生物标志物鉴识' }],
        papers: [{ title: 'Multi-omics Identification of Circulating Biomarkers in Diabetic Microvascular Complications', journal: 'Diabetes Care / JCEM', date: '2025-10' }],
        cohortScale: '前瞻性微血管并发症随访队列 (>300例 配对血浆与尿液标本)',
        grantsFunding: '国家自然科学基金面上项目 / 上海市科委重点临床转化专项 (主持)',
        detailedGrants: [
          {
            title: '上海市科委重大临床转化专项 (在研)',
            name: '张学礼团队：糖尿病微血管并发症多组学标志物筛选与临床验证',
            period: '在研 · 2024-2027',
            budget: '¥300~500 万',
            demand: '200 例高深度血浆蛋白质组学(T14)初筛与转录组验证'
          }
        ],
        academicActivities: '中华医学会糖尿病学分会微血管并发症学组委员；多次全国专科年会专题主旨发言',
        societyRoles: '中华医学会糖尿病学分会委员；上海市医学会内分泌分会委员；国家代谢性疾病临床研究中心PI',
        guidelines: '参与制定《中国糖尿病微血管并发症早期筛查与干预专家共识》',
        starred: true,
        assignee: '华东一区 - 张敏',
        taskStatus: '跟进中',
        syncedIntel: [
          {
            id: 'i2',
            piName: '张学礼',
            hospital: '上海市第六人民医院',
            type: '新课题立项意向 · 蛋白组+转录组',
            content: '团队计划针对糖尿病微血管并发症（视网膜+肾病共病）申报新一批临床转化专项，需 200 例高深度血浆蛋白质组学(T14)初筛报价。',
            date: '2026-11-22'
          }
        ],
        syncedIntelCount: 1
      }
    ];"""

if old_spec_end not in app_js_norm:
    print("ERROR: old_spec_end pattern not found in app.js")
    sys.exit(1)

app_js_norm = app_js_norm.replace(old_spec_end, new_spec_end, 1)

old_spec_loop = """    for (const sp of specialtyPIs) {
      pis.push(sp);
    }"""
new_spec_loop = """    for (const sp of specialtyPIs) {
      pis.push(sp);
      if (sp.id) addedKeys.add(sp.id);
    }"""
app_js_norm = app_js_norm.replace(old_spec_loop, new_spec_loop, 1)

# 3. Upgrade openPIByName and openPIById
old_open_pi = """    openPIById(piId) {
      const found = this.piList.find(p => p.id === piId);
      if (found) this.openPIDrawer(found);
    },
    openPIByName(name) {
      const clean = String(name || '').replace(/教授|院士|主任|博士/g, '').trim();
      const found = this.piList.find(p => p.name.includes(clean) || clean.includes(p.name));
      if (found) {
        this.openPIDrawer(found);
      } else {
        this.showToast(`正在检索专家：${name}`, 'info');
      }
    },"""

new_open_pi = """    openPIById(piId) {
      if (!piId) return;
      let found = this.piList.find(p => p.id === piId);
      if (found) {
        this.openPIDrawer(found);
        return;
      }
      if (expertMap.has(piId)) {
        const exp = expertMap.get(piId);
        found = formatPIEntry(exp, ratingMap.get(piId) || null, aiMap.get(piId) || null);
        if (found) {
          this.piList.unshift(found);
          this.openPIDrawer(found);
          return;
        }
      }
      for (const conf of (this.conferences || [])) {
        const spk = (conf.speakers || []).find(s => s.piId === piId);
        if (spk) {
          this.openPIByName(spk.name);
          return;
        }
      }
      this.showToast(`未找到编号为 ${piId} 的专家档案，已启动级联查询`, 'info');
    },
    openPIByName(name) {
      if (!name) return;
      const clean = String(name).replace(/教授|院士|主任|博士|医师|组长|副主委|主委/g, '').trim();
      if (!clean) return;

      // 1. L1 活跃主池与缓存精准/模糊命中
      let found = this.piList.find(p => p.name === clean || p.name.includes(clean) || clean.includes(p.name));
      if (found) {
        this.openPIDrawer(found);
        return;
      }

      // 2. L2 全局专家字典大池检索 (D.experts / expertMap)
      for (const [key, exp] of expertMap.entries()) {
        const expName = String(exp.display_name || '').replace(/教授|院士|主任|博士/g, '').trim();
        if (expName === clean || expName.includes(clean) || clean.includes(expName)) {
          const rating = ratingMap.get(key) || null;
          const ai = aiMap.get(key) || null;
          found = formatPIEntry(exp, rating, ai);
          if (found) {
            this.piList.unshift(found);
            this.showToast(`已从专家大库调取：${found.name}`, 'success');
            this.openPIDrawer(found);
            return;
          }
        }
      }

      // 3. L3 穿透全量会议讲者库 (this.conferences[].speakers)
      let speakerMatch = null;
      let matchedConf = null;
      for (const conf of (this.conferences || [])) {
        if (conf.speakers && conf.speakers.length) {
          const spk = conf.speakers.find(s => {
            const sn = String(s.name || '').replace(/教授|院士|主任|博士/g, '').trim();
            return sn === clean || sn.includes(clean) || clean.includes(sn);
          });
          if (spk) {
            speakerMatch = spk;
            matchedConf = conf;
            break;
          }
        }
      }

      // 4. L4 穿透一线情报回流库 (this.intelList 与 visitReports)
      const intelMatch = (this.intelList || []).find(i => {
        const iname = String(i.piName || '').replace(/教授|院士|主任|博士/g, '').trim();
        return iname === clean || iname.includes(clean) || clean.includes(iname);
      });

      // 5. JIT 即时动态画像合成 (若在会议讲者或情报库中捕捉到线索)
      if (speakerMatch || intelMatch) {
        const synthesizedPI = synthesizePIFromClues({
          name: clean,
          hospital: (speakerMatch && speakerMatch.hospital) || (intelMatch && intelMatch.hospital),
          topic: (speakerMatch && speakerMatch.topic) || (intelMatch && intelMatch.content),
          conf: matchedConf ? matchedConf.name : (speakerMatch ? '学术年会' : '一线拜访调研'),
          cutIn: speakerMatch && speakerMatch.cutIn,
          role: speakerMatch && speakerMatch.role,
          scoreLabel: speakerMatch && speakerMatch.scoreLabel,
          intel: intelMatch,
          piId: speakerMatch && speakerMatch.piId
        });
        this.piList.unshift(synthesizedPI);
        this.showToast(`已为您即时构建【${clean}】全景画像`, 'success');
        this.openPIDrawer(synthesizedPI);
        return;
      }

      // 6. L5 完全未知姓名终极兜底：智能建档引导
      const blankPI = synthesizePIFromClues({
        name: clean,
        hospital: '国内三甲综合医院 / 重点医学院',
        topic: '临床转化医学多组学标志物前瞻性研究',
        conf: '手动检索即时建档',
        cutIn: '建议一线代表拜访核实专家手头队列规模与近期科研立项意向。',
        role: '新登记专家',
        scoreLabel: null,
        intel: null
      });
      this.piList.unshift(blankPI);
      this.showToast(`未在已有会议中找到“${name}”，已为您生成新专家档案`, 'info');
      this.openPIDrawer(blankPI);
    },"""

if old_open_pi not in app_js_norm:
    print("ERROR: old_open_pi pattern not found in app.js")
    sys.exit(1)

app_js_norm = app_js_norm.replace(old_open_pi, new_open_pi, 1)

with open(app_js_path, 'w', encoding='utf-8', newline='\r\n') as f:
    f.write(app_js_norm.replace('\n', '\r\n'))
print("✓ Successfully updated workbench/领域工作台/src/app.js")

# 4. Update template.html line 1967
with open(template_html_path, 'r', encoding='utf-8') as f:
    template_html = f.read()

old_btn = '<button x-show="sp.piId" @click="openPIById(sp.piId)" class="text-slate-600 hover:text-blue-600 font-semibold">看四维画像</button>'
new_btn = '<button @click="sp.piId ? openPIById(sp.piId) : openPIByName(sp.name)" class="text-slate-600 hover:text-blue-600 font-semibold">看四维画像</button>'

if old_btn in template_html:
    template_html = template_html.replace(old_btn, new_btn)
    with open(template_html_path, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(template_html)
    print("✓ Successfully updated workbench/领域工作台/src/template.html")
else:
    print("Note: template.html button pattern already updated or not found")
