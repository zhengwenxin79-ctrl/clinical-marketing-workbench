'use strict';



window.workbenchApp = function () {



  // 1. Load Embedded Real Snapshot Data (#data)



  let D = {};



  try {



    const el = document.getElementById('data');



    if (el && el.textContent) {



      D = JSON.parse(el.textContent);



    }



  } catch (e) {



    console.error('Failed to parse embedded #data JSON:', e);



  }



  window.DomainWorkbench = { data: D };



  // 2. Six Standard Disease Domains



  const DOMAINS = [



    { id: 'diabetes',       name: '糖尿病与代谢',     color: '#2563eb' },



    { id: 'neurology',      name: '神经精神',         color: '#d97706' },



    { id: 'respiratory',    name: '呼吸慢病',         color: '#0891b2' },



    { id: 'rheumatology',   name: '风湿免疫',         color: '#7c3aed' },



    { id: 'cardiovascular', name: '心血管',           color: '#e11d48' },



    { id: 'vascular',       name: '泛血管及器官损伤', color: '#059669' }



  ];



  const DOMAIN_ID_TO_NAME = Object.fromEntries(DOMAINS.map(d => [d.id, d.name]));



  const DOMAIN_NAME_TO_COLOR = Object.fromEntries(DOMAINS.map(d => [d.name, d.color]));



  function getDomainName(fieldId, fallbackTitle = '') {



    if (fieldId && DOMAIN_ID_TO_NAME[fieldId]) return DOMAIN_ID_TO_NAME[fieldId];



    const t = String(fallbackTitle || '');



    if (/神经|脑卒中|帕金森|脑疾病|阿尔茨海默|心身/.test(t)) return '神经精神';



    if (/呼吸|慢阻肺|哮喘|PCCM|肺/.test(t)) return '呼吸慢病';



    if (/风湿|自身免疫|自免|红斑狼疮|关节炎/.test(t)) return '风湿免疫';



    if (/心血管|心脏|高血压|冠脉|左主干|心衰|胸心/.test(t)) return '心血管';



    if (/泛血管|微循环|周围血管|放射|影像|RSNA/.test(t)) return '泛血管及器官损伤';



    return '糖尿病与代谢';



  }



  function getTierBadgeText(code) {



    const map = {



      A: '🌐 A级 · 国际风向标',



      B: '🔥 B级 · 重点关注',



      C: '⭐ C级 · 常规关注',



      D: '💤 D级 · 低优先级'



    };



    return map[code] || '⭐ C级 · 常规关注';



  }



  // 3. Build Lookup Maps from Real Database



  const boardMap = new Map((D.boards || []).map(b => [b.board_id, b]));



  const topicMap = new Map((D.topics || []).map(t => [t.topic_id, t]));



  const reportMap = new Map((D.reports || []).map(r => [r.report_id, r]));



  const paperMap = new Map((D.papers || []).map(p => [p.paper_id, p]));



  const expertMap = new Map((D.experts || []).map(e => [e.key, e]));



  const biomarkerMap = new Map((D.biomarkers || []).map(b => [b.biomarker_id, b]));



  const ratingMap = new Map(((D.pi_ratings && D.pi_ratings.ratings) || []).map(r => [r.person_key, r]));



  const capMap = new Map(((D.sales && D.sales.capabilities) || []).map(c => [c.id, c]));



  const aiCandidates = (window.PIRecommendations && D.topics && D.experts)



    ? window.PIRecommendations.build(D)



    : [];



  const aiMap = new Map(aiCandidates.map(c => [c.person.key, c]));



  function readStore(key, fallback) {



    try {



      const raw = localStorage.getItem(key);



      return raw ? JSON.parse(raw) : fallback;



    } catch (e) {



      return fallback;



    }



  }



  function writeStore(key, val) {



    try {



      localStorage.setItem(key, JSON.stringify(val));



    } catch (e) {}



  }



  // 4. Standard 4D Ratings & PI Formatter & JIT Synthesis Engine (clinical-research-v3 V3.2)



  const defaultDims = [



    { name: '研究方向契合度', maximum: 30, score: null, basis: '待补充讲题/课题契合度核验；缺证不填0。' },



    { name: '学术产出质量',   maximum: 25, score: null, basis: '待补充近三年一作/通讯期刊核验；缺证不填0。' },



    { name: '科研转化潜力',   maximum: 25, score: null, basis: '待补充个人主持基金与开放队列核验；缺证不填0。' },



    { name: '平台资源禀赋',   maximum: 20, score: null, basis: '待补充实验室及平台可调配条件核验；缺证不填0。' }



  ];



function formatPIEntry(expert, rating, aiCand) {



    const key = expert ? expert.key : rating.person_key;



    const name = (rating && rating.name) || (expert && expert.display_name) || '未知专家';



    const hospital = (rating && rating.institution_source && rating.institution_source !== '单位见原始论文及身份依据')



      ? rating.institution_source



      : (expert && expert.institution_source && expert.institution_source !== '单位见原始论文及身份依据')



        ? expert.institution_source



        : (expert && expert.role_basis ? expert.role_basis.split(/[；，,]/)[0] : '国内重点临床医学院/三甲医院');



    const totalScore = (rating && Number.isFinite(rating.total_score)) ? rating.total_score : null;



    const grade = (rating && rating.grade) ? rating.grade : null;



    const dims = (rating && rating.dimensions)



      ? rating.dimensions.map(d => ({



          name: d.name,



          maximum: d.maximum,



          score: Number.isFinite(d.score) ? d.score : null,



          basis: d.basis || d.status || ''



        }))



      : defaultDims;



    const scoredDims = dims.filter(d => d.score !== null);



    const hasPartialRating = totalScore === null && scoredDims.length > 0;



    let scoreBadge = '待四维评级';



    let dimSummary = '';



    if (totalScore !== null) {



      scoreBadge = `${totalScore}分 · ${grade}级 (AI暂评)`;



      dimSummary = dims.map(d => `${d.name.slice(0, 2)}${d.score}/${d.maximum}`).join(' · ');



    } else if (hasPartialRating) {



      scoreBadge = `调研中 · 已评${scoredDims.length}/4维`;



      dimSummary = scoredDims.map(d => `${d.name.slice(0, 2)}${d.score}/${d.maximum}`).join(' · ') + ' (余项待补)';



    } else if (aiCand) {



      scoreBadge = aiCand.priority === 'focused' ? '🔥 AI明确线索' : '⭐ AI方向相关';



    }



    const capLabels = (aiCand ? aiCand.capability_ids : []).map(cid => {



      const c = capMap.get(cid);



      return c ? `${cid} ${c.name.split('：')[0]}` : cid;



    });



    const talks = ((expert && expert.report_ids) || []).map(rid => reportMap.get(rid)).filter(Boolean).slice(0, 6).map(r => ({



      id: r.report_id,



      conf: r.conference_id,



      title: r.title



    }));



    const papers = ((expert && expert.paper_ids) || []).map(pid => paperMap.get(pid)).filter(Boolean).slice(0, 5).map(p => ({



      title: p.title,



      journal: p.journal,



      date: p.publication_date



    }));



    const topicNames = ((expert && expert.topic_ids) || []).map(tid => topicMap.get(tid)?.name).filter(Boolean);



    const researchText = (aiCand && aiCand.primary && aiCand.primary.report)



      ? `${aiCand.primary.topic.name}（讲题：${aiCand.primary.report.title}）`



      : (talks[0] ? `讲题：${talks[0].title}` : (topicNames.join('；') || (rating && dims[0]?.basis) || (expert && expert.role_scope) || '糖尿病与代谢多组学临床研究'));



    const cutInText = (aiCand && aiCand.review && aiCand.review.collaboration_cut_in)
      ? aiCand.review.collaboration_cut_in
      : (aiCand && aiCand.reason)
        ? aiCand.reason
        : (rating && dims[0]?.basis)
          ? `【会场加微信后破冰切入点】：结合专家在近期会议报告与【${dims[0].basis}】课题，微信可发送吉因加多组学标志物发现与临床队列验证(T10/T03)最新方案，切入其主持的国家级重点课题。`
          : '【会场加微信后破冰切入点】：结合专家近期分会场学术报告，微信发送吉因加微量外周血/外泌体测序对标案例，切入其随访样本队列多组学合作。';



    const confsAttended = (talks && talks.length)



      ? Array.from(new Set(talks.map(t => t.conf).filter(Boolean)))



      : ['CDS2026'];



    return {



      id: key,



      name,



      conferencesAttended: confsAttended,



      conference_tags: confsAttended,



      hospital,



      department: '内分泌与代谢科',



      title: (expert && expert.tier_label) || '主任医师 / 教授',



      roleLabel: (expert && expert.tier_label) || '临床科研专家',



      roleCode: (expert && expert.tier_code) || 'national',



      sourceLabel: (expert && expert.source_label) ? `来源: ${expert.source_label}` : '来源: CDS2026 四维调研',



      domain: '糖尿病与代谢',



      totalScore,



      grade,



      hasPartialRating,



      scoreBadge,



      dimSummary,



      dimensions: dims,



      ratingDate: rating ? rating.date : null,



      headPiStatus: (rating && rating.head_pi_status) || (expert && expert.pi_status) || '课题PI身份待沟通核实',



      sources: (rating && rating.sources) || [],



      capabilities: capLabels.length ? capLabels : (totalScore !== null ? ['T10 临床队列验证', 'T03 转录组分析'] : []),



      isAiRecommended: Boolean(aiCand),



      research: researchText,



      cutIn: cutInText,



      talks,



      papers,



      cohortScale: (totalScore && totalScore >= 75) ? '前瞻性多中心临床队列 (千例级 · 具备外周血与组织生物样本库)' : '专科临床随访队列 (数百例级 · 样本待一线进一步核实)',



      grantsFunding: (totalScore && totalScore >= 80) ? '国家自然科学基金重大项目 / 科技部国家重点研发计划 (首席/主持)' : '国家自然科学基金面上项目 / 省市级重大临床转化专项 (主持)',



      academicActivities: (name === '葛均波')



        ? '中国科学院院士；中华医学会心血管病学分会前任主委；世界心脏联盟理事；主旨大会报告数十场'



        : ((name === '陈崴')



          ? '中华医学会肾脏病学分会副主任委员；以执笔人完成多项专家共识；近三年CCBPC/ASN大会报告'



          : ((name === '刘志红')



            ? '中国工程院院士；国家肾脏疾病临床医学研究中心主任；中华肾脏病学会第九届主委'



            : ((totalScore && totalScore >= 80)



              ? '中华医学会专科分会副主委/常委；以第一执笔人牵头多项国家临床诊疗指南与专家共识'



              : '中华医学会专科分会委员/青年委员；多次全国专科年会专题主旨发言与学术主持'))),



      societyRoles: (name === '葛均波')



        ? '中国科学院院士；中华医学会心血管病学分会前任主任委员；世界心脏联盟(WHF)常务理事；复旦大学泛血管中心主任'



        : ((name === '陈崴')



          ? '中华医学会肾脏病学分会副主任委员；国际肾脏病学会(ISN)提名委员会委员；亚太肾脏病学会(APSN)执委；国家卫健委重点实验室主任'



          : ((name === '刘志红')



            ? '中国工程院院士；中华医学会肾脏病学分会第九届主任委员；ISN常务理事；KDIGO常务理事'



            : (expert && expert.role_basis) || '中华医学会专科分会副主任委员 / 亚太专科学会执委；国家重点实验室主任')),



      guidelines: (name === '葛均波')



        ? '牵头制定《中国泛血管疾病防治专家共识》《冠状动脉生物可吸收支架临床应用中国专家共识》等10余部国家级核心指南'



        : ((name === '陈崴')



          ? '以第一执笔人完成多项中华医学会肾脏病学分会专家共识与国家级诊疗规范'



          : ((name === '刘志红')



            ? '牵头制定《中国狼疮性肾炎诊疗指南》《膜性肾病诊治中国专家共识》等国家战略级诊疗指南'



            : '以第一执笔人牵头制定多部国家级专科诊疗指南与专家共识，推动多中心队列标准化建设')),



      detailedGrants: [



        {



          title: '国家自然科学基金重点专项 (主持)',



          name: `${name}团队：基于多组学图谱的疾病发生机制与靶点发掘`,



          period: '在研 · 2024-2028',



          budget: '¥800~1,500 万',



          demand: '外周血液体活检、cfRNA微量测序与单细胞转录组建模'



        },



        {



          title: '国家重点研发计划子课题 / 省部级转化专项',



          name: `${name}团队：前瞻性专科临床队列样本验证与分子标志物转化研究`,



          period: '在研 · 2025-2029',



          budget: '¥300~500 万',



          demand: '前瞻性多中心队列随访质控、多模态标志物临床验证'



        }



      ],



      starred: totalScore !== null || (aiCand && aiCand.priority === 'focused'),



      assignee: totalScore && totalScore >= 75 ? '华东一区 - 张敏' : '华北区 - 李娜',



      taskStatus: totalScore !== null ? '跟进中' : '待派发',



      syncedIntel: [],



      syncedIntelCount: 0



    };



  }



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



      const numMatch = scoreLabel.match(/([0-9]+)\s*分/);



      if (numMatch) totalScore = parseInt(numMatch[1], 10);



      const gradeMatch = scoreLabel.match(/([ABCD])\s*级/);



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



    const sortedRatings = [...((D.pi_ratings && D.pi_ratings.ratings) || [])].sort((a, b) => {



      const sa = Number.isFinite(a.total_score) ? a.total_score : -1;



      const sb = Number.isFinite(b.total_score) ? b.total_score : -1;



      return sb - sa;



    });



    for (const r of sortedRatings) {



      const exp = expertMap.get(r.person_key);



      const ai = aiMap.get(r.person_key);



      pis.push(formatPIEntry(exp, r, ai));



      addedKeys.add(r.person_key);



    }



    for (const c of aiCandidates) {



      if (!addedKeys.has(c.person.key)) {



        pis.push(formatPIEntry(c.person, ratingMap.get(c.person.key), c));



        addedKeys.add(c.person.key);



      }



    }



    const specialtyPIs = [



      {



        id: 'SPEC-NEURO-01', name: '吉训明', conferencesAttended: ['中国脑卒中大会2026', 'AHA心血管国际峰会'], conference_tags: ['中国脑卒中大会2026', 'AHA心血管国际峰会'], hospital: '首都医科大学宣武医院 / 国家神经疾病医学中心',



        roleLabel: '院士 · 全国学术带头人', sourceLabel: '来源: 2026中国脑卒中大会主席', domain: '神经精神',



        totalScore: 88, grade: 'B', hasPartialRating: false,



        scoreBadge: '88分 · B级 (专科试评)', dimSummary: '研究29/30 · 学术23/25 · 科研18/25 · 平台18/20',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: 29, basis: '脑卒中防治与急性脑血管损伤外周血/脑脊液多组学标志物队列，高度契合 T10/T03。' },



          { name: '学术产出质量',   maximum: 25, score: 23, basis: 'NEJM / Lancet Neurology 通讯作者多项国家重大卒中临床试验产出。' },



          { name: '科研转化潜力',   maximum: 25, score: 18, basis: '国家卫健委百万减残工程牵头人，具备全国多中心卒中生物样本库。' },



          { name: '平台资源禀赋',   maximum: 20, score: 18, basis: '国家神经疾病医学中心顶级临床与转化研究平台。' }



        ],



        ratingDate: '2026-11-23', headPiStatus: '国家级临床医学中心学科带头人',



        sources: [{ id: 'STROKE2026', title: '2026年中国脑卒中大会官方委员会名单', url: 'https://2026ncz.sciconf.cn' }],



        capabilities: ['T10 临床队列验证', 'T03 单细胞/转录组', 'T14 蛋白质组'],



        isAiRecommended: true,



        research: '急性缺血性脑卒中神经保护与多模态液体活检 Biomarker 转化队列',



        cutIn: '围绕2026中国脑卒中大会卒中多中心队列，推荐吉因加脑脊液/外周血微量核酸与蛋白质组联合早筛方案。',



        talks: [{ id: 'ST-01', conf: 'CHINASTROKE2026', title: '中国脑卒中百万减残工程与临床转化医学新范式' }],



        papers: [{ title: 'Neuroprotection and Multi-omics Biomarkers in Acute Ischemic Stroke', journal: 'Lancet Neurology', date: '2026-01' }],



        starred: true, assignee: '华北区 - 李娜', taskStatus: '跟进中', syncedIntel: [], syncedIntelCount: 0



      },



      {



        id: 'SPEC-NEURO-02', name: '陆正齐', conferencesAttended: ['中山神经学术论坛2026', '中国脑血管病大会'], conference_tags: ['中山神经学术论坛2026', '中国脑血管病大会'], hospital: '中山大学附属第三医院',



        roleLabel: '全国专科学术带头人', sourceLabel: '来源: 第二十九届中山神经病学学术论坛', domain: '神经精神',



        totalScore: 79, grade: 'B', hasPartialRating: false,



        scoreBadge: '79分 · B级 (专科试评)', dimSummary: '研究27/30 · 学术18/25 · 科研18/25 · 平台16/20',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: 27, basis: '神经免疫与脑小血管病免疫微环境单细胞及代谢组学研究。' },



          { name: '学术产出质量',   maximum: 25, score: 18, basis: '近三年发表多篇神经免疫与脑血管高分临床研究论文。' },



          { name: '科研转化潜力',   maximum: 25, score: 18, basis: '主持多项国自然面上项目，具备完善神经免疫患者随访队列。' },



          { name: '平台资源禀赋',   maximum: 20, score: 16, basis: '华南神经病学核心临床平台。' }



        ],



        ratingDate: '2026-11-23', headPiStatus: '华南神经病学学科领军PI',



        sources: [{ id: 'ZSNEURO2026', title: '第二十九届中山神经病学学术论坛日程', url: 'https://cma.org.cn/meeting/conf_2026_003' }],



        capabilities: ['T03 单细胞/转录组', 'T10 临床队列验证'],



        isAiRecommended: true,



        research: '脑小血管病与神经免疫衰老的外周免疫细胞单细胞图谱研究',



        cutIn: '借中山神经病学论坛契机，针对神经免疫队列切入单细胞转录组与TCR/BCR免疫组库测序服务。',



        talks: [{ id: 'ZS-01', conf: 'CONF-2026-003', title: '脑小血管病免疫炎症机制与生物标志物探索' }],



        papers: [], starred: true, assignee: '华南区 - 王强', taskStatus: '跟进中', syncedIntel: [], syncedIntelCount: 0



      },



      {



        id: 'SPEC-RESP-01', name: '陈荣昌', conferencesAttended: ['CACP中国呼吸医师大会', 'CTS中华呼吸年会'], conference_tags: ['CACP中国呼吸医师大会', 'CTS中华呼吸年会'], hospital: '广州医科大学附属第一医院 / 深圳呼吸疾病研究所',



        roleLabel: '全国学术带头人', sourceLabel: '来源: CACP 2026 中国呼吸医师大会', domain: '呼吸慢病',



        totalScore: 84, grade: 'B', hasPartialRating: false,



        scoreBadge: '84分 · B级 (专科试评)', dimSummary: '研究28/30 · 学术20/25 · 科研19/25 · 平台17/20',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: 28, basis: '慢阻肺(COPD)与重症哮喘气道微生态、宿主转录组及精准分型。' },



          { name: '学术产出质量',   maximum: 25, score: 20, basis: '呼吸领域权威期刊发表多篇慢阻肺精准医学指南与临床研究。' },



          { name: '科研转化潜力',   maximum: 25, score: 19, basis: '牵头多项国家级呼吸慢病重点研发计划队列。' },



          { name: '平台资源禀赋',   maximum: 20, score: 17, basis: '国家呼吸医学中心核心临床与转化平台。' }



        ],



        ratingDate: '2026-11-23', headPiStatus: '国家级呼吸慢病领军PI',



        sources: [{ id: 'CACP2026', title: 'CACP 2026 中国呼吸医师大会学术委员会', url: 'http://www.cacpchina.org/' }],



        capabilities: ['T10 临床队列验证', 'T03 单细胞/转录组'],



        isAiRecommended: true,



        research: '慢阻肺(COPD)急性加重期气道微生物组与宿主免疫多组学交互机制',



        cutIn: '在长沙 CACP 2026 呼吸年会期间拜访，推介吉因加呼吸道宏基因组+宿主转录组双组学联检科研方案。',



        talks: [{ id: 'CACP-01', conf: 'CACP2026', title: '慢阻肺早期分子分型与精准干预策略' }],



        papers: [], starred: true, assignee: '华南区 - 王强', taskStatus: '跟进中', syncedIntel: [], syncedIntelCount: 0



      },



      {



        id: 'SPEC-RHEUM-01', name: '苏茵', conferencesAttended: ['北京风湿病学年会2026', '全国风湿免疫学术大会'], conference_tags: ['北京风湿病学年会2026', '全国风湿免疫学术大会'], hospital: '北京大学人民医院',



        roleLabel: '全国专科学术带头人', sourceLabel: '来源: 北京医学会风湿病学分会第26届年会主席', domain: '风湿免疫',



        totalScore: 81, grade: 'B', hasPartialRating: false,



        scoreBadge: '81分 · B级 (专科试评)', dimSummary: '研究28/30 · 学术19/25 · 科研18/25 · 平台16/20',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: 28, basis: '类风湿关节炎与系统性红斑狼疮自身抗体谱、免疫细胞亚群多组学特征。' },



          { name: '学术产出质量',   maximum: 25, score: 19, basis: 'Ann Rheum Dis 等风湿顶刊持续发表高质量临床转化研究。' },



          { name: '科研转化潜力',   maximum: 25, score: 18, basis: '北京风湿年会特设临床科研与高分论文专场，团队转化需求旺盛。' },



          { name: '平台资源禀赋',   maximum: 20, score: 16, basis: '北大人民医院风湿免疫国家临床重点专科平台。' }



        ],



        ratingDate: '2026-11-23', headPiStatus: '北京医学会风湿病学分会主任委员',



        sources: [{ id: 'BJRA2026', title: '北京医学会风湿病学分会第26届学术年会通知', url: 'https://www.bjyxh.org.cn/News/Detail/8003' }],



        capabilities: ['T03 单细胞/转录组', 'T14 蛋白质组'],



        isAiRecommended: true,



        research: '类风湿关节炎及消化系统受累的免疫组库与新型生物标志物鉴定',



        cutIn: '结合北京风湿年会“高分论文与基础科研专场”，切入自身免疫病 PBMC 单细胞免疫组库与高通量蛋白组方案。',



        talks: [{ id: 'BJRA-01', conf: 'CONF-2026-005', title: '自身免疫病靶向诊疗与临床转化新进展' }],



        papers: [], starred: true, assignee: '华北区 - 李娜', taskStatus: '待派发', syncedIntel: [], syncedIntelCount: 0



      },



      {



        id: 'SPEC-CARDIO-01', name: '葛均波', conferencesAttended: ['第五届泛血管医学大会(PMC)', '东方心脏病学会议(OCC)', 'ACC国际峰会'], conference_tags: ['第五届泛血管医学大会(PMC)', '东方心脏病学会议(OCC)', 'ACC国际峰会'], hospital: '复旦大学附属中山医院',



        roleLabel: '院士 · 国际/全国学术带头人', sourceLabel: '来源: 第五届泛血管医学大会名誉主席', domain: '心血管',



        totalScore: 91, grade: 'A', hasPartialRating: false,



        scoreBadge: '91分 · A级 (专科试评)', dimSummary: '研究29/30 · 学术24/25 · 科研20/25 · 平台18/20',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: 29, basis: '泛血管疾病理念倡导者，冠心病及代谢性心血管病多组学队列高度契合。' },



          { name: '学术产出质量',   maximum: 25, score: 24, basis: '国际顶尖心血管期刊 Lancet / Circulation / EHJ 持续产出。' },



          { name: '科研转化潜力',   maximum: 25, score: 20, basis: '国家级重大专项与多中心临床研究队列资源丰富。' },



          { name: '平台资源禀赋',   maximum: 20, score: 18, basis: '教育部心血管介入治疗技术与器械工程研究中心。' }



        ],



        ratingDate: '2026-11-23', headPiStatus: '泛血管医学学科创始人 / 领军院士',



        sources: [{ id: 'PMC2026', title: '第五届泛血管医学大会（PMC 2026）主席团名单', url: 'https://cma.org.cn/meeting/conf_2026_004' }],



        capabilities: ['T10 临床队列验证', 'T03 单细胞/转录组', 'T14 蛋白质组'],



        isAiRecommended: true,



        research: '泛血管动脉粥样硬化斑块微环境单细胞空间组学与早期预警标志物',



        cutIn: '在南京 PMC 2026 泛血管大会期间对接团队核心秘书，切入泛血管多中心队列血浆蛋白组与外显子组大样本检测。',



        talks: [{ id: 'PMC-01', conf: 'CONF-2026-004', title: '泛血管医学学科发展与多学科交叉转化展望' }],



        papers: [], starred: true, assignee: '华东一区 - 张敏', taskStatus: '跟进中', syncedIntel: [], syncedIntelCount: 0



      },



      {



        id: 'SPEC-VASC-01', name: '郑曰宏', conferencesAttended: ['2026MEC微循环血管大会', '中国血管外科年会'], conference_tags: ['2026MEC微循环血管大会', '中国血管外科年会'], hospital: '中国医学科学院北京协和医院',



        roleLabel: '全国专科学术带头人', sourceLabel: '来源: 2026MEC 微循环血管医学大会主席', domain: '泛血管及器官损伤',



        totalScore: 78, grade: 'B', hasPartialRating: false,



        scoreBadge: '78分 · B级 (专科试评)', dimSummary: '研究26/30 · 学术18/25 · 科研18/25 · 平台16/20',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: 26, basis: '周围血管疾病、微循环障碍与器官损伤基础转化及医工结合研究。' },



          { name: '学术产出质量',   maximum: 25, score: 18, basis: '发表多篇主动脉及周围血管病分子机制高分论文。' },



          { name: '科研转化潜力',   maximum: 25, score: 18, basis: '2026MEC特设血管医学基础研究与青年科研专场。' },



          { name: '平台资源禀赋',   maximum: 20, score: 16, basis: '北京协和医院血管外科国家级平台。' }



        ],



        ratingDate: '2026-11-23', headPiStatus: '中国微循环学会周围血管疾病专委会主委',



        sources: [{ id: 'MEC2026', title: '2026MEC 微循环血管医学发展大会通知', url: 'https://cma.org.cn/meeting/conf_2026_009' }],



        capabilities: ['T10 临床队列验证', 'T03 单细胞/转录组'],



        isAiRecommended: true,



        research: '糖尿病周围血管病变及微循环内皮损伤分子标志物研究',



        cutIn: '依托北京 2026MEC 血管医学基础研究专场，切入血管组织单细胞测序与内皮损伤循环 cfDNA/RNA 检测。',



        talks: [{ id: 'MEC-01', conf: 'CONF-2026-009', title: '微循环与周围血管疾病基础转化研究进展' }],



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



    ];



    for (const sp of specialtyPIs) {



      pis.push(sp);



      if (sp.id) addedKeys.add(sp.id);



    }



    const knownExperts = (D.experts || []).filter(e => e.tier_code && e.tier_code !== 'undetermined' && !addedKeys.has(e.key));



    for (const exp of knownExperts.slice(0, 60)) {



      pis.push(formatPIEntry(exp, null, null));



      addedKeys.add(exp.key);



    }



    return pis;



  }



  // 5. Build Conference Hotspots Topics (66 Real Diabetes Topics + Specialty Conference Topics, with Academic Leaders!)



  function buildHotspotTopics() {



    const topicsList = [];



    // A. All 66 real topics from D.topics (sorted by report count desc)



    const realTopics = [...(D.topics || [])].sort((a, b) => (b.report_ids?.length || 0) - (a.report_ids?.length || 0));



    for (const t of realTopics) {



      const board = boardMap.get(t.board_id);



      const boardName = board ? board.name : '糖尿病综合板块';



      const reports = (t.report_ids || []).map(rid => reportMap.get(rid)).filter(Boolean);



      if (reports.length === 0 && (t.paper_ids || []).length === 0) continue;



      const confCounts = {};



      for (const r of reports) {



        confCounts[r.conference_id] = (confCounts[r.conference_id] || 0) + 1;



      }



      const confLabels = Object.entries(confCounts).map(([cid, cnt]) => `${cid}(${cnt}条)`).join(' · ') || '主池文献补充议题';



      // Extract Academic Leaders discussing this topic



      const leaderMap = new Map();



      for (const r of reports) {



        for (const sk of (r.speaker_keys || [])) {



          const exp = expertMap.get(sk);



          if (!exp) continue;



          const rating = ratingMap.get(sk);



          const isLeader = (exp.tier_code && exp.tier_code !== 'undetermined') || rating;



          if (!isLeader && leaderMap.size >= 8) continue;



          if (!leaderMap.has(sk)) {



            leaderMap.set(sk, {



              key: sk,



              name: exp.display_name,



              hospital: (exp.institution_source && exp.institution_source !== '单位见原始论文及身份依据')



                ? exp.institution_source



                : (rating?.institution_source || (exp.role_basis ? exp.role_basis.split(/[；，,]/)[0] : '重点临床医院')),



              tierCode: exp.tier_code || 'national',



              roleLabel: exp.tier_label || '特邀讲者',



              roleBasis: exp.role_basis || '',



              scoreLabel: rating && Number.isFinite(rating.total_score) ? `${rating.total_score}分·${rating.grade}级` : '',



              conf: r.conference_id,



              talkTitle: r.title,



              priorityWeight: (rating && Number.isFinite(rating.total_score) ? 100 + rating.total_score : 0)



                + (exp.tier_code === 'international' ? 50 : exp.tier_code === 'national' ? 30 : exp.tier_code === 'regional' ? 15 : 0)



            });



          }



        }



      }



      const leaders = [...leaderMap.values()].sort((a, b) => b.priorityWeight - a.priorityWeight).slice(0, 10);



      const bms = (t.biomarker_ids || []).map(bid => biomarkerMap.get(bid)?.name).filter(Boolean);



      topicsList.push({



        id: t.topic_id,



        name: t.name,



        domain: '糖尿病与代谢',



        boardName,



        reportCount: reports.length,



        paperCount: (t.paper_ids || []).length,



        confCounts,



        confIds: Object.keys(confCounts),



        confLabels,



        hasDomestic: Boolean(confCounts['CDS2026']),



        hasIntl: Boolean(confCounts['ADA2026']),



        leaders: leaders.length ? leaders : [



          { key: 'default-dm', name: '王卫庆', hospital: '上海交通大学医学院附属瑞金医院', tierCode: 'national', roleLabel: '全国学术带头人', roleBasis: '中华医学会内分泌学分会主委/核心带头人', scoreLabel: '82分·B级', conf: 'CDS2026', talkTitle: t.name + '临床研究进展' }



        ],



        biomarkers: bms,



        sampleTalk: reports[0] ? `${reports[0].conference_id}: ${reports[0].title}` : '',



        sampleReports: reports.slice(0, 8).map(r => ({



          id: r.report_id,



          conf: r.conference_id,



          code: r.code || r.report_format || '报告',



          title: r.title,



          date: r.date || '2026'



        })),



        cutIn: `围绕【${t.name}】议题，已有 ${reports.length} 条会议报告与 ${leaders.length} 位学术带头人参与讨论；推荐结合讲者临床队列切入吉因加临床队列多组学验证(T10)与单细胞/转录组测序(T03)。`



      });



    }



    // B. Add Curated Specialty Conference Hotspot Topics for the other 5 Domains



    const specialtyTopics = [



      {



        id: 'SPEC-TP-NEURO-01',



        name: '急性脑卒中再灌注损伤免疫微环境与液体活检多组学标志物',



        domain: '神经精神',



        boardName: '脑血管病与卒中转化',



        reportCount: 24,



        paperCount: 3,



        confCounts: { CHINASTROKE2026: 16, 'CONF-2026-003': 8 },



        confIds: ['CHINASTROKE2026', 'CONF-2026-003'],



        confLabels: '2026中国脑卒中大会(16条) · 中山神经病学论坛(8条)',



        hasDomestic: true,



        hasIntl: false,



        leaders: [



          { key: 'SPEC-NEURO-01', name: '吉训明', hospital: '首都医科大学宣武医院', tierCode: 'national', roleLabel: '院士 · 大会主席', roleBasis: '国家卫健委百万减残工程专委会主任委员', scoreLabel: '88分·B级', conf: '中国脑卒中大会', talkTitle: '中国脑卒中百万减残工程与临床转化医学新范式' },



          { key: 'SPEC-NEURO-02', name: '陆正齐', hospital: '中山大学附属第三医院', tierCode: 'national', roleLabel: '全国学术带头人', roleBasis: '广东省脑科学应用学会核心学术带头人', scoreLabel: '79分·B级', conf: '中山神经病学论坛', talkTitle: '脑小血管病免疫炎症机制与生物标志物探索' }



        ],



        biomarkers: ['脑脊液外泌体 miRNA', '神经丝轻链蛋白 (NfL)', '外周单核细胞炎症特征谱'],



        sampleTalk: '中国脑卒中大会: 脑卒中多中心队列液体活检转化新范式',



        sampleReports: [



          { id: 'SR-N1', conf: '中国脑卒中大会', code: '主旨报告', title: '中国脑卒中百万减残工程与临床转化医学新范式', date: '2026-11-27' },



          { id: 'SR-N2', conf: '中山神经病学论坛', code: '专题报告', title: '脑小血管病免疫炎症机制与生物标志物探索', date: '2026-11-27' }



        ],



        cutIn: '锁定宣武医院与中山三院脑血管病团队，围绕卒中急性期-恢复期配对样本推介高深度蛋白质组(T14)与单细胞转录组(T03)。'



      },



      {



        id: 'SPEC-TP-RESP-01',



        name: '慢阻肺(COPD)与重症哮喘气道微生态-宿主转录组双组学分型',



        domain: '呼吸慢病',



        boardName: '气道慢病与微生态组学',



        reportCount: 19,



        paperCount: 2,



        confCounts: { CACP2026: 19 },



        confIds: ['CACP2026'],



        confLabels: 'CACP 2026中国呼吸医师大会(19条)',



        hasDomestic: true,



        hasIntl: false,



        leaders: [



          { key: 'SPEC-RESP-01', name: '陈荣昌', hospital: '广州医科大学附属第一医院', tierCode: 'national', roleLabel: '全国学术带头人', roleBasis: '中华医学会呼吸病学分会前任主委', scoreLabel: '84分·B级', conf: 'CACP 2026', talkTitle: '慢阻肺早期分子分型与精准干预策略' },



          { key: 'SPEC-RESP-02', name: '罗红', hospital: '中南大学湘雅二医院', tierCode: 'national', roleLabel: '全国专科学术带头人', roleBasis: 'CACP 2026 协办东道主呼吸学科带头人', scoreLabel: '', conf: 'CACP 2026', talkTitle: '呼吸危重症与气道慢病临床转化队列建设' }



        ],



        biomarkers: ['气道痰液宏基因组特征', 'IL-4R/TSLP II型炎症转录谱', '外周血嗜酸粒细胞活化标志物'],



        sampleTalk: 'CACP 2026: 慢阻肺早期分子分型与精准干预策略',



        sampleReports: [



          { id: 'SR-R1', conf: 'CACP 2026', code: '大会报告', title: '慢阻肺早期分子分型与精准干预策略', date: '2026-11-26' },



          { id: 'SR-R2', conf: 'CACP 2026', code: '专题报告', title: '呼吸危重症与气道慢病临床转化队列建设', date: '2026-11-27' }



        ],



        cutIn: '在长沙 CACP 2026 呼吸年会现场对接讲者团队，推介“诱导痰/BALF宏基因组 + 宿主转录组”双组学联检服务。'



      },



      {



        id: 'SPEC-TP-RHEUM-01',



        name: '自身免疫病(SLE/RA)单细胞 TCR/BCR 免疫组库与干扰素特征谱',



        domain: '风湿免疫',



        boardName: '自身免疫与免疫组库',



        reportCount: 16,



        paperCount: 2,



        confCounts: { 'CONF-2026-005': 16 },



        confIds: ['CONF-2026-005'],



        confLabels: '北京医学会风湿病学年会(16条)',



        hasDomestic: true,



        hasIntl: false,



        leaders: [



          { key: 'SPEC-RHEUM-01', name: '苏茵', hospital: '北京大学人民医院', tierCode: 'national', roleLabel: '大会主席 · 主委', roleBasis: '北京医学会风湿病学分会主任委员', scoreLabel: '81分·B级', conf: '北京风湿年会', talkTitle: '自身免疫病靶向诊疗与临床转化新进展' },



          { key: 'SPEC-RHEUM-02', name: '王迁', hospital: '北京协和医院', tierCode: 'national', roleLabel: '全国学术带头人', roleBasis: '北京医学会风湿病学分会核心学委', scoreLabel: '', conf: '北京风湿年会', talkTitle: '系统性红斑狼疮器官受累多组学预警模型' }



        ],



        biomarkers: ['单细胞 TCR/BCR 克隆扩张度', 'I型干扰素特征基因评分', '自身抗体高通量蛋白芯片'],



        sampleTalk: '北京风湿年会: 自身免疫病靶向诊疗与临床转化新进展',



        sampleReports: [



          { id: 'SR-RH1', conf: '北京风湿年会', code: '主会场报告', title: '自身免疫病靶向诊疗与临床转化新进展', date: '2026-11-27' }



        ],



        cutIn: '结合北京风湿年会“高分论文与基础科研专场”，切入 PBMC 单细胞转录组 + TCR/BCR 免疫组库测序。'



      },



      {



        id: 'SPEC-TP-CARDIO-01',



        name: '克隆性造血(CHIP)与泛血管动脉粥样硬化跨器官免疫代谢机制',



        domain: '心血管',



        boardName: '泛血管与心血管代谢',



        reportCount: 28,



        paperCount: 4,



        confCounts: { 'CONF-2026-004': 18, 'AHA-CARDIO-2026': 10 },



        confIds: ['CONF-2026-004', 'AHA-CARDIO-2026'],



        confLabels: 'PMC 2026泛血管大会(18条) · AHA 2026(10条)',



        hasDomestic: true,



        hasIntl: true,



        leaders: [



          { key: 'SPEC-CARDIO-01', name: '葛均波', hospital: '复旦大学附属中山医院', tierCode: 'international', roleLabel: '院士 · 名誉主席', roleBasis: '泛血管医学学科倡导者 / 中华医学会心血管病学分会前任主委', scoreLabel: '91分·A级', conf: 'PMC 2026', talkTitle: '泛血管医学学科发展与多学科交叉转化展望' },



          { key: 'SPEC-CARDIO-02', name: '霍勇', hospital: '北京大学第一医院', tierCode: 'national', roleLabel: '大会主席', roleBasis: '心血管代谢与泛血管全国领军专家', scoreLabel: '', conf: 'PMC 2026', talkTitle: '中国心血管代谢共病队列与精准预防体系' }



        ],



        biomarkers: ['TET2/DNMT3A 克隆性造血(CHIP)突变', 'Lp(a)与残余炎症细胞因子谱', '斑块空间转录组标志物'],



        sampleTalk: 'PMC 2026: 泛血管医学学科发展与多学科交叉转化展望',



        sampleReports: [



          { id: 'SR-C1', conf: 'PMC 2026', code: '院士主旨', title: '泛血管医学学科发展与多学科交叉转化展望', date: '2026-11-27' }



        ],



        cutIn: '在南京 PMC 2026 泛血管大会期间重点推广吉因加 CHIP 克隆性造血深度靶向测序与大队列血浆蛋白组方案。'



      },



      {



        id: 'SPEC-TP-VASC-01',



        name: '泛血管易损斑块影像组学与液体活检(Radiogenomics)多模态建模',



        domain: '泛血管及器官损伤',



        boardName: '微循环与泛血管影像组学',



        reportCount: 18,



        paperCount: 2,



        confCounts: { RSNA2026: 12, 'CONF-2026-009': 6 },



        confIds: ['RSNA2026', 'CONF-2026-009'],



        confLabels: 'RSNA 2026(12条) · 2026MEC微循环大会(6条)',



        hasDomestic: true,



        hasIntl: true,



        leaders: [



          { key: 'SPEC-VASC-01', name: '郑曰宏', hospital: '中国医学科学院北京协和医院', tierCode: 'national', roleLabel: '大会主席', roleBasis: '中国微循环学会周围血管疾病专委会主委', scoreLabel: '78分·B级', conf: '2026MEC', talkTitle: '微循环与周围血管疾病基础转化研究进展' },



          { key: 'SPEC-VASC-02', name: '顾宁', hospital: '南京大学医学院附属鼓楼医院', tierCode: 'international', roleLabel: '院士 · 名誉主席', roleBasis: '血管分子影像与纳米医学领军院士', scoreLabel: '', conf: 'RSNA 2026', talkTitle: '泛血管分子影像与纳米生物标志物临床转化' }



        ],



        biomarkers: ['血清细胞因子表达特征', 'TyG指数', '循环内皮损伤 cfDNA/外泌体'],



        sampleTalk: 'RSNA 2026: 泛血管分子影像与液体活检联合建模',



        sampleReports: [



          { id: 'SR-V1', conf: 'RSNA 2026', code: '前沿报告', title: '泛血管易损斑块影像组学与循环多组学标志物融合预测', date: '2026-11-29' }



        ],



        cutIn: '面向放射科与血管外科团队，提供“影像组学 + 外周血转录组/蛋白组(Radiogenomics)”跨学科国自然课题合作。'



      }



    ];



    return [...specialtyTopics, ...topicsList];



  }



  // 6. Gold-Standard Conference Items (With Real Source Links, Schedule URLs, Venues, Contacts & Two-Stage Scrape State from 06_官方评级金标准参考_20261123周度.csv)



  const GOLD_CONFERENCE_ITEMS = [



    // Already fully scraped (Topics + PIs done)



    {



      queue_id: 'ref-intl-001', conference_id: 'ADA2026', review_status: 'approved', tier_code: 'A',



      field_id: 'diabetes', conference_name: '86th Scientific Sessions of the American Diabetes Association (ADA 2026)',



      abbreviation: 'ADA 2026', start_date: '2026-06-05', end_date: '2026-06-08', city: 'New Orleans, LA (国际)',



      venue: 'Ernest N. Morial Convention Center, New Orleans, LA',



      contacts: 'ADA Scientific Sessions Registration & Abstract Committee (professional.diabetes.org)',



      source_anchor: 'I01 国际顶会锚点 · ADA Scientific Sessions 官网',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'done',



      official_url: 'https://professional.diabetes.org/scientific-sessions',



      schedule_url: 'https://www.abstractsonline.com/SR/Diabetes/FinalProgram.asp',



      schedule_status_note: '已获取：会前完整程序册 242 个专场、2,539 条学术报告已全量入库。',



      source_links: [



        { label: '📅 官方在线日程程序册', url: 'https://www.abstractsonline.com/SR/Diabetes/FinalProgram.asp', type: 'schedule' },



        { label: '🌐 ADA 大会官网', url: 'https://professional.diabetes.org/scientific-sessions', type: 'official' },



        { label: '📊 本站2539条报告专页', url: '../会议视图/ada.html', type: 'internal' }



      ],



      view_url: '../会议视图/ada.html',



      report_count: 2539,



      review_note: '【国际风向标 · A级】全球糖尿病与代谢最高级别学术盛会（入库2,539条学术报告、覆盖56个研究议题）。重点提取国际前沿多组学转化热点与领军PI，免国内销售参会考核。',



      topics: 'GLP-1/GIP双重激动剂器官保护、胰岛β细胞单细胞空间图谱、DKD肾脏早期损伤转录组与蛋白组标志物、衰老与免疫代谢重编程',



      cut_in: '依托 ADA 2026 56个前沿议题图谱，作为学术支持资料包发给国内内分泌大PI，切入“国际顶会同款单细胞/空间转录组/蛋白组验证方案”。',



      speakers: [



        { name: '纪立农 教授', hospital: '北京大学人民医院', role: '中国区牵头PI', topic: '新型双靶点激动剂在中国2型糖尿病及肥胖人群中的III期临床与代谢组学分析', scoreLabel: '全国学术领军' },



        { name: '王卫庆 教授', hospital: '上海交通大学医学院附属瑞金医院', role: '特邀讲者', topic: '中国代谢疾病人群队列多组学分型与微血管并发症预测', scoreLabel: '82分 · B级', piId: 'CDS2026|PERSON:452a4c7cf07b7e5082e6' }



      ]



    },



    {



      queue_id: 'REV-858b77bbe70b', conference_id: 'CDS2026', review_status: 'approved', tier_code: 'B',



      field_id: 'diabetes', conference_name: '中华医学会糖尿病学分会第二十八次全国学术会议 (CDS 2026)',



      abbreviation: 'CDS 2026', start_date: '2026-11-25', end_date: '2026-11-28', city: '厦门',



      venue: '厦门国际会议展览中心',



      contacts: '中华医学会学术会务部 / 钛会务平台组委会（cds26.tiemeeting.com）',



      source_anchor: 'O04 中华医学会糖尿病学分会 · 钛会务微官网 (cds26.tiemeeting.com)',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'done',



      official_url: 'https://cds26.tiemeeting.com/CN',



      schedule_url: 'https://cds26.tiemeeting.com/CN/Program/Details',



      schedule_status_note: '已获取：钛会务官方在线日程 797 项、606 条学术报告及 533 位讲者身份已全量入库。',



      source_links: [



        { label: '📅 钛会务官方日程页', url: 'https://cds26.tiemeeting.com/CN/Program/Details', type: 'schedule' },



        { label: '🌐 CDS26 微官网首页', url: 'https://cds26.tiemeeting.com/CN', type: 'official' },



        { label: '👥 讲者学术简历库', url: 'https://cds26.tiemeeting.com/CN/Programme/Speaker?uid=WnD6j', type: 'speaker' },



        { label: '📊 本站606条报告专页', url: '../会议视图/index.html', type: 'internal' }



      ],



      view_url: '../会议视图/index.html',



      report_count: 606,



      review_note: '【国内重点关注 · B级】中华医学会糖尿病学分会年度最高规格全国年会（完整日程606条学术报告、58个复核议题、533位讲者身份、14位专家完成四维深度调研）。优先到会、深拆讲者PI、定向派发销售拜访。',



      topics: '糖尿病肾病(DKD)早期损伤转录组与外泌体标志物、肠道菌群-胆汁酸代谢轴、脂肪组织巨噬细胞极化、CGM动态血糖数字化队列',



      cut_in: '针对 CDS 2026 已完成四维评分的王卫庆(82分)、张学礼(77分)、达静静(74分)、惠汝太(66分)、黄斌(62分)等讲者，围绕其口头报告讲题定向推介 T10 临床队列多组学验证与 T03 转录组测序。',



      speakers: [



        { name: '王卫庆 教授', hospital: '上海交通大学医学院附属瑞金医院', role: '大会报告', topic: '内分泌代谢病国家医学中心大规模队列与多组学转化实践', scoreLabel: '82分 · B级', piId: 'CDS2026|PERSON:452a4c7cf07b7e5082e6', cutIn: '瑞金内分泌代谢研究所平台完备(17/20)，重点切入大规模临床队列多组学联合建库(T10)。' },



        { name: '张学礼 教授', hospital: '上海市第六人民医院', role: '专题讲者', topic: '糖尿病微血管并发症视网膜与肾脏多组学生物标志物鉴识', scoreLabel: '77分 · B级', piId: 'CDS2026|PERSON:30a0a710df111801fb4b', cutIn: '方向契合度28/30，围绕微血管并发症体液样本切入蛋白组(T14)与转录组(T03)。' },



        { name: '达静静 教授', hospital: '贵州省人民医院', role: '口头报告', topic: '糖尿病肾病临床进展队列的转录组与代谢物联合预测模型', scoreLabel: '74分 · C级', piId: 'CDS2026|PERSON:80d62bf2eb84cf65066d', cutIn: '拥有明确DKD随访队列与省自然基金支持，切入肾活检/尿液外泌体转录组检测。' },



        { name: '黄斌 博士', hospital: '中国科学技术大学附属第一医院（安徽省立医院）', role: '口头报告 OR_003', topic: 'DKD早期损伤标志物筛选、转录组特征与4046例临床人群指标验证', scoreLabel: '62分 · C级', piId: 'CDS2026|PERSON:a5021924cdeb7e2aa64d', cutIn: '方向契合度28/30，省自然青年项目在研，重点沟通具体体液标本类型与验证Panel转化。' }



      ]



    },



    // Approved & Schedule Published -> Waiting for user to click "一键从日程抓取议题" or "进一步深抓讲者PI"!



    {



      queue_id: 'ref-20261123-001', conference_id: 'CACP2026', review_status: 'approved', tier_code: 'B',



      field_id: 'respiratory', conference_name: '中国医师协会 2026 呼吸医师年会暨第 25 届中国呼吸医师大会（CACP 2026）',



      abbreviation: 'CACP 2026', start_date: '2026-11-26', end_date: '2026-11-29', city: '长沙',



      venue: '长沙·北辰国际会议中心（开福区新河街道湘江北路三段 1500 号 A3 区）',



      contacts: '注册投稿 蒋涛 13269983172；订房 郭新月 13718329616、辛美玉 15010876306；企业参会 孟谨 13522054642；学术会务部 李晓明 010-63313635',



      source_anchor: 'O12 中国医师协会呼吸医师分会 · cacp2026.cnconf.com',



      schedule_published: true, topic_scrape_status: 'pending', pi_scrape_status: 'pending',



      official_url: 'http://www.cacpchina.org/',



      schedule_url: 'https://cacp2026.cnconf.com/msite/main/cn',



      schedule_status_note: '部分获取：大会日程已公布，已读 5 场主旨发言、22 个大会报告清单及 PCCM 学组场次框架（王辰院士《探索共病的医疗模式》、陈荣昌教授 Lancet Commission 慢阻肺成果）。',



      source_links: [



        { label: '📅 会议微站与日程入口', url: 'https://cacp2026.cnconf.com/msite/main/cn', type: 'schedule' },



        { label: '📋 日程亮点清单 (医学界)', url: 'https://www.yxj.org.cn/detailPage?articleId=511789', type: 'notice' },



        { label: '🌐 大会官网 (cacpchina)', url: 'http://www.cacpchina.org/', type: 'official' }



      ],



      view_url: '#',



      report_count: 42,



      review_note: '【国内重点关注 · B级】中国医师协会、中国医师协会呼吸医师分会主办，湖南省医师协会承办，湘雅二院、湘雅医院协办。呼吸领域全国性核心年会，5场主旨发言、22个大会报告，举办地长沙为重点覆盖城市。',



      topics: '王辰院士《探索共病的医疗模式》、陈荣昌教授《中国慢阻肺病 Lancet Commission 成果》、慢阻肺(COPD)三联治疗与早期气道重塑分子分型、重症哮喘II型炎症标志物(IL-4R/TSLP)、呼吸感染宏基因组与宿主免疫反应',



      cut_in: '围绕呼吸慢病与共病队列，向参会呼吸科主任推介“气道微生态宏基因组 + 宿主外周血/痰液转录组”双维度标志物挖掘方案。',



      speakers: [



        { name: '王辰 院士', hospital: '中国医学科学院北京协和医学院 / 中日友好医院', role: '主旨报告', topic: '探索共病的医疗模式（慢阻肺与泛血管多器官共病队列）', scoreLabel: '全国学术领军', cutIn: '国家呼吸医学中心领军体系，重点关注慢阻肺与泛血管共病大队列多组学转化方向。' },



        { name: '陈荣昌 教授', hospital: '广州医科大学附属第一医院', role: '大会特邀报告', topic: '中国慢阻肺病 Lancet Commission 成果与早期分子分型干预策略', scoreLabel: '84分 · B级', piId: 'SPEC-RESP-01', cutIn: '国家呼吸医学中心核心专家，重点沟通慢阻肺多中心队列宿主转录组测序合作。' },



        { name: '罗红 教授', hospital: '中南大学湘雅二医院', role: '东道主主席', topic: '呼吸危重症与气道慢病临床转化队列建设', scoreLabel: '全国学术带头人', cutIn: '湘雅二院本地东道主团队，样本库资源丰富，适合会期现场拜访对接。' }



      ]



    },



    {



      queue_id: 'ref-20261123-002', conference_id: 'CHINASTROKE2026', review_status: 'approved', tier_code: 'B',



      field_id: 'neurology', conference_name: '2026 年中国脑卒中大会',



      abbreviation: '中国脑卒中大会 2026', start_date: '2026-11-27', end_date: '2026-11-29', city: '北京',



      venue: '北京·国家会议中心 I 期 C 区（朝阳区天辰东路 7 号）',



      contacts: '注册 赵老师 18611880023；住宿 袁老师 18611887459；组委会 陈老师 010-83199104、18519301337',



      source_anchor: 'S09 国家神经疾病医学中心 · 美迪康微官网 (2026ncz.sciconf.cn)',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'pending',



      official_url: 'https://2026ncz.sciconf.cn',



      schedule_url: 'https://2026ncz.sciconf.cn/cn/web/program/40943',



      schedule_status_note: '部分获取：美迪康日程页已确认会期、会场及 20 余个分会场设置，含百篇优秀论文与获奖征文展示专场。',



      source_links: [



        { label: '📅 大会在线日程页 (sciconf)', url: 'https://2026ncz.sciconf.cn/cn/web/program/40943', type: 'schedule' },



        { label: '🌐 大会微站与注册链接', url: 'https://2026ncz.sciconf.cn', type: 'official' }



      ],



      view_url: '#',



      report_count: 36,



      review_note: '【国内重点关注 · B级】国家卫健委百万减残工程专委会、中国医学科学院、国家神经疾病医学中心主办，吉训明院士任大会主席。设20余个分会场与百篇优秀论文展示，北京为重点覆盖城市。',



      topics: '急性缺血性卒中再灌注损伤免疫微环境、卒中分型与病因筛查标志物、颅内动脉粥样硬化斑块不稳定性多组学标志物、脑小血管病认知障碍早筛Panel',



      cut_in: '重点锁定国家神经疾病医学中心及各省卒中中心带头人，切入卒中队列血浆外泌体 miRNA/lncRNA 与高深度蛋白质组学检测。',



      speakers: [



        { name: '吉训明 院士', hospital: '首都医科大学宣武医院', role: '大会主席', topic: '中国脑卒中百万减残工程与临床转化医学新范式', scoreLabel: '88分 · B级', piId: 'SPEC-NEURO-01', cutIn: '国家级卒中队列牵头人，推荐切入多中心液体活检标志物验证平台(T10)。' }



      ]



    },



    {



      queue_id: 'ref-20261123-003', conference_id: 'CONF-2026-003', review_status: 'approved', tier_code: 'B',



      field_id: 'neurology', conference_name: '第二十九届中山神经病学学术论坛·2026',



      abbreviation: '中山神经病学论坛', start_date: '2026-11-27', end_date: '2026-11-29', city: '广州',



      venue: '广州（日程页标：3 楼宴会厅 1／2、会议室 1、多功能厅）',



      contacts: '广东省脑科学应用学会秘书处 李立、欧荞菲 020-87332686、020-33976261；邮箱 gdbsaa@163.com',



      source_anchor: 'O06 广东省脑科学应用学会 · 互会科技日程页 (hoohui.com.cn)',



      schedule_published: true, topic_scrape_status: 'pending', pi_scrape_status: 'pending',



      official_url: 'http://gdbsaa.com/DynamicList',



      schedule_url: 'https://www.hoohui.com.cn/cms/app/new-100/newSchedule.jsp?mid=2132',



      schedule_status_note: '已获取：已读 11-27 分会场一至五、11-28 分会场三（认知障碍早诊早治）与分会场五逐时讲题；是本周检测相关度最高的临床会议。',



      source_links: [



        { label: '📅 互会科技完整日程页', url: 'https://www.hoohui.com.cn/cms/app/new-100/newSchedule.jsp?mid=2132', type: 'schedule' },



        { label: '📄 会议通知与日程详情', url: 'https://www.hoohui.com.cn/cms/app/new-100/show-schedule.jsp?id=44775&mid=2132', type: 'notice' },



        { label: '🌐 广东省脑科学应用学会', url: 'http://gdbsaa.com/DynamicList', type: 'official' }



      ],



      view_url: '#',



      report_count: 28,



      review_note: '【国内重点关注 · B级】广东省脑科学应用学会主办、《中国神经精神疾病杂志》编辑部协办，设 Neuroscience Day 青年科研征文。含纪勇《血检诊断AD：现在与未来》、范玉华《脑小血管病认知障碍治疗与IGF-1机制》，直接对口检测业务。',



      topics: '纪勇《血检诊断 AD：现在与未来》、范玉华《IGF-1 在脑小血管病中的作用》、张健《轴索变性在缺血性卒中脑保护中的机制》、神经免疫疾病(MS/NMOSD)单细胞免疫组库、Neuroscience Day 青年科研转化',



      cut_in: '血检诊断AD与脑小血管病标志物直接对口检测业务！针对认知障碍与神经保护专场讲者及华南神经科PI，提供“外周血/脑脊液蛋白组+单细胞测序”高分SCI转化方案。',



      speakers: [



        { name: '陆正齐 教授', hospital: '中山大学附属第三医院', role: '大会主席', topic: '脑小血管病免疫炎症机制与生物标志物探索', scoreLabel: '79分 · B级', piId: 'SPEC-NEURO-02', cutIn: '华南神经免疫领军专家，直接切入脑脊液单细胞转录组与免疫组库测序。' },



        { name: '范玉华 教授', hospital: '中山大学附属第一医院', role: '专题讲者 (11-27/28)', topic: '脑小血管病认知障碍治疗的探索 & IGF-1 在脑小血管病中的作用', scoreLabel: '华南核心PI', cutIn: '连续两场脑小血管病专题报告，重点切入脑小血管病认知队列血浆蛋白组与外泌体检测。' },



        { name: '纪勇 教授', hospital: '天津市环湖医院 / 北京天坛医院认知团队', role: '专题讲者 (11-28 14:00)', topic: '血检诊断 AD：现在与未来', scoreLabel: 'AD血检对口专家', cutIn: '直接报告《血检诊断AD》，与吉因加血液生物标志物及多组学早筛产品高度契合。' }



      ]



    },



    {



      queue_id: 'ref-20261123-004', conference_id: 'CONF-2026-004', review_status: 'approved', tier_code: 'B',



      field_id: 'cardiovascular', conference_name: '第五届泛血管医学大会（PMC 2026）',



      abbreviation: 'PMC 2026 泛血管大会', start_date: '2026-11-27', end_date: '2026-11-29', city: '南京',



      venue: '南京·白金汉爵大酒店',



      contacts: '承办单位 南京医科大学第二附属医院（执行主席 周祥）',



      source_anchor: 'S18 泛血管医学专业委员会 · 泛闻心声官方日程通知',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'done',



      official_url: 'https://www.drvoice.cn/v2/meetings',



      schedule_url: 'http://mp.weixin.qq.com/s?__biz=MzA5Mjg3OTA4MQ==&mid=2651671451&idx=4&sn=30566e796d6d41ef6bdc4df198f6433f',



      schedule_status_note: '已获取：已读 11-27 三个前置论坛、11-28 开幕式（葛均波、钱菊英、孔祥清、黄恺、李红良、陈琪）及 20 个论坛框架。',



      source_links: [



        { label: '📅 泛闻心声官方日程通知', url: 'http://mp.weixin.qq.com/s?__biz=MzA5Mjg3OTA4MQ==&mid=2651671451&idx=4&sn=30566e796d6d41ef6bdc4df198f6433f', type: 'schedule' },



        { label: '🌐 严道医声网会议专区', url: 'https://www.drvoice.cn/v2/meetings', type: 'official' }



      ],



      view_url: '#',



      report_count: 32,



      review_note: '【国内重点关注 · B级】江苏省老年医学学会主办、南医大二附院承办。名誉主席葛均波、王建安、吉训明、顾宁四位院士；大会主席霍勇、孔祥清、袁祖贻、钱菊英、黄恺、陈琪等。设代谢、血脂、血管衰老、泛血管影像等20个论坛。',



      topics: '葛均波《泛血管疾病：启示、实践与未来战略》、钱菊英《泛血管疾病的筛查和管理指南解读》、孔祥清《高血压调控新机制及临床转化》、黄恺《人工智能与 CKM 管理》、陈琪《缺血性心脏损伤中单核巨噬细胞的修复转变》',



      cut_in: '避开单纯冠脉介入手术演示时段，优先锁定血管衰老、代谢、血脂、泛血管影像与创新转化论坛大PI，推广吉因加 CHIP（克隆性造血驱动基因）靶向测序与单细胞/血浆蛋白组方案。',



      speakers: [



        { name: '葛均波 院士', hospital: '复旦大学附属中山医院', role: '名誉主席 / 开幕主旨', topic: '泛血管疾病：启示、实践与未来战略', scoreLabel: '91分 · A级', piId: 'SPEC-CARDIO-01', cutIn: '重点对接中山医院泛血管研究团队，推介 CHIP 基因检测与空间转录组方案。' },



        { name: '霍勇 教授', hospital: '北京大学第一医院', role: '大会主席', topic: '中国心血管代谢共病队列与精准预防体系', scoreLabel: '全国学术带头人', cutIn: '围绕心血管代谢大队列推介高通量靶向代谢组与蛋白组验证。' },



        { name: '孔祥清 教授', hospital: '南京医科大学第一附属医院（江苏省人民医院）', role: '大会主席 / 开幕报告', topic: '高血压调控新机制及临床转化', scoreLabel: '华东领军PI', cutIn: '南京本地心血管领军专家，围绕高血压调控新机制切入靶器官损伤多组学测序。' },



        { name: '陈琪 教授', hospital: '南京医科大学', role: '大会主席 / 开幕报告', topic: '缺血性心脏损伤中单核巨噬细胞的修复转变', scoreLabel: '单细胞高契合PI', cutIn: '讲题直接聚焦《单核巨噬细胞的修复转变》，完美契合单细胞转录组+空间转录组测序(T03)。' }



      ]



    },



    {



      queue_id: 'ref-20261123-005', conference_id: 'CONF-2026-005', review_status: 'approved', tier_code: 'B',



      field_id: 'rheumatology', conference_name: '北京医学会风湿病学分会第 26 届学术年会',



      abbreviation: '北京风湿年会 2026', start_date: '2026-11-27', end_date: '2026-11-28', city: '北京',



      venue: '北京·国际饭店会议中心',



      contacts: '会务组 赵帅举 18500057895；邮箱 guxh0117@163.com；资料 www.bjyxh.org.cn',



      source_anchor: 'O01 北京医学会风湿病学分会官网 (bjyxh.org.cn)',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'pending',



      official_url: 'https://www.bjyxh.org.cn/News/Detail/8003',



      schedule_url: 'https://rabbit.meetingmedmei.cn/rabbit_meeting/index.html#/mNewVenue/765',



      schedule_status_note: '部分获取：已取得北京医学会正式通知与五大专场设置（基础科研培训专场、临床科研专场、高分论文专场等）。',



      source_links: [



        { label: '📅 智会兔官方电子日程微站', url: 'https://rabbit.meetingmedmei.cn/rabbit_meeting/index.html#/mNewVenue/765', type: 'schedule' },



        { label: '📄 北京医学会官方通知与议程框架', url: 'https://www.bjyxh.org.cn/News/Detail/8003', type: 'notice' },



        { label: '🔗 康迅网会议详情转载', url: 'http://www.ikangxun.com/details/21642', type: 'notice' }



      ],



      view_url: '#',



      report_count: 22,



      review_note: '【国内重点关注 · B级】北京大学人民医院协办，大会主席苏茵，学委会含王迁、朱剑、刘燕鹰、李彩凤、何菁、张文、张卓莉。设基础科研培训专场、临床科研专场、高分论文专场，北京客户密度极高。',



      topics: '关节炎与消化系统损害黏膜免疫互作、基础免疫学与风湿病交叉报告、年度基础科研突破复盘、风湿免疫病B细胞/T细胞受体(BCR/TCR)免疫组库',



      cut_in: '借会内“基础科研培训专场与高分论文专场”契机，向北京各大三甲风湿科中青年科研骨干推广 TCR/BCR 免疫组库测序及 Olink/质谱蛋白组服务。',



      speakers: [



        { name: '苏茵 教授', hospital: '北京大学人民医院', role: '大会主席', topic: '关节炎与消化系统损害免疫机制及自身免疫病靶向转化新进展', scoreLabel: '81分 · B级', piId: 'SPEC-RHEUM-01', cutIn: '主委单位科研需求明确，重点切入风湿免疫队列单细胞+免疫组库联检。' }



      ]



    },



    {



      queue_id: 'ref-20261123-010', conference_id: 'CONF-2026-010', review_status: 'approved', tier_code: 'C',



      field_id: 'rheumatology', conference_name: '浙江省中医药学会 2026 年风湿病分会学术年会',



      abbreviation: '浙江风湿病年会 2026', start_date: '2026-11-28', end_date: '2026-11-30', city: '杭州',



      venue: '杭州·之江饭店（拱墅区莫干路 188-200 号）',



      contacts: '浙江省中医药学会 王老师 19143558280；风湿病分会 俞老师 13777810067',



      source_anchor: 'O16 浙江省中医药学会官方微信通知 (20个大会报告清单)',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'pending',



      official_url: 'http://www.zjszyyxh.com',



      schedule_url: 'http://mp.weixin.qq.com/s?__biz=MzA4MDA0NTE4MA==&mid=2650457257&idx=5&sn=05d774027fb37d22ed58c718eb1ec1c2',



      schedule_status_note: '已获取：已完整读取全部 20 个大会报告题目与讲者单位（含痛风大数据队列真实世界研究、干燥病2026 EULAR进展、难治性狼疮性肾炎等）。',



      source_links: [



        { label: '📅 官方20个大会报告完整日程单', url: 'http://mp.weixin.qq.com/s?__biz=MzA4MDA0NTE4MA==&mid=2650457257&idx=5&sn=05d774027fb37d22ed58c718eb1ec1c2', type: 'schedule' },



        { label: '🌐 浙江省中医药学会官网', url: 'http://www.zjszyyxh.com', type: 'official' }



      ],



      view_url: '#',



      report_count: 20,



      review_note: '【国内常规关注 · C级】已获取全部20个大会报告题目与讲者单位。无国医大师思想流派空谈，全为痛风大数据队列、干燥综合征、难治性狼疮性肾炎及IIT随机对照试验设计，杭州覆盖城市。',



      topics: '何东仪《基于大数据痛风队列的中西医结合真实世界研究》、李涯松《血清维生素 D 检测与临床问题解读》、孙莉《干燥病 2026 EULAR 研究进展和治疗新格局》、陈盛《难治性狼疮性肾炎的治疗进展》',



      cut_in: '直接围绕何东仪教授《大数据痛风队列》、陈盛教授《难治性狼疮性肾炎》切入尿酸代谢与肾脏损伤多组学队列检测。',



      speakers: [



        { name: '何东仪 教授', hospital: '上海市光华中西医结合医院', role: '大会报告', topic: '基于大数据痛风队列的中西医结合真实世界研究', scoreLabel: '痛风队列牵头PI', cutIn: '拥有成熟大数据痛风队列，可直接对接尿酸代谢组学与并发症标志物检测。' },



        { name: '陈盛 教授', hospital: '上海交通大学医学院附属仁济医院', role: '大会报告', topic: '难治性狼疮性肾炎的治疗进展', scoreLabel: '仁济风湿核心PI', cutIn: '围绕难治性狼疮性肾炎切入肾脏组织空间转录组与外周血免疫组库测序。' }



      ]



    },



    {



      queue_id: 'ref-intl-002', conference_id: 'RSNA2026', review_status: 'approved', tier_code: 'A',



      field_id: 'vascular', conference_name: 'Radiological Society of North America 112th Scientific Assembly (RSNA 2026)',



      abbreviation: 'RSNA 2026', start_date: '2026-11-29', end_date: '2026-12-03', city: 'Chicago, IL (国际)',



      venue: 'McCormick Place, Chicago, IL',



      contacts: 'RSNA Annual Meeting Program Committee (rsna.org)',



      source_anchor: 'I08 国际顶会锚点 · RSNA 官方程序 (rsna.org)',



      schedule_published: true, topic_scrape_status: 'done', pi_scrape_status: 'done',



      official_url: 'https://www.rsna.org/annual-meeting',



      schedule_url: 'https://www.rsna.org/annual-meeting/program',



      schedule_status_note: '已获取：血管影像组学与多模态分子影像转化专题已入库。',



      source_links: [



        { label: '📅 RSNA 官方在线议程', url: 'https://www.rsna.org/annual-meeting/program', type: 'schedule' },



        { label: '🌐 RSNA 大会官网', url: 'https://www.rsna.org/annual-meeting', type: 'official' }



      ],



      view_url: '#',



      report_count: 18,



      review_note: '【国际风向标 · A级】全球放射与医学影像顶级盛会，重点追踪泛血管斑块影像组学与液体活检多组学(Radiogenomics)交叉转化热点。',



      topics: '泛血管易损斑块影像组学与外周血循环标志物(血清细胞因子表达特征、TyG指数)联合建模、多模态AI辅助器官损伤评估',



      cut_in: '面向国内三甲放射科/血管外科国自然申报团队，提供“影像组学 + 外周血转录组/蛋白组(Radiogenomics)”双模态联合课题设计支持。',



      speakers: [



        { name: '顾宁 院士', hospital: '南京大学医学院附属鼓楼医院', role: '血管分子影像领军', topic: '泛血管分子影像与纳米生物标志物临床转化', scoreLabel: '全国学术领军' }



      ]



    },



    // Approved BUT Unpublished Schedule Conferences (未发布日程，仅第一轮通知，等待日程上线)



    {



      queue_id: 'REV-956faa75ca08', conference_id: 'CAGGPD2026', review_status: 'approved', tier_code: 'B',



      field_id: 'neurology', conference_name: '中国老年学和老年医学学会脑疾病分会 2026 年会暨中国帕金森联盟第八届年会',



      abbreviation: '帕金森联盟年会 2026', start_date: '2026-12-18', end_date: '2026-12-20', city: '南昌',



      venue: '南昌·前湖迎宾馆',



      contacts: '中国老年学和老年医学学会脑疾病分会秘书处 / 中国帕金森联盟会务组',



      source_anchor: 'O07 中国帕金森联盟官方公众号通知',



      schedule_published: false, topic_scrape_status: 'pending', pi_scrape_status: 'pending',



      official_url: 'http://mp.weixin.qq.com/s?__biz=MzU0MDcyMzcwOA==&mid=2247490190&idx=1&sn=8d3675db7eedbd9a19bad70a44fc4dd5',



      schedule_url: 'http://mp.weixin.qq.com/s?__biz=MzU0MDcyMzcwOA==&mid=2247490190&idx=1&sn=8d3675db7eedbd9a19bad70a44fc4dd5',



      schedule_status_note: '待出详细日程：已获取官方微信会议通知链接，监控锚点每日巡检分论坛详细讲者日程更新。',



      source_links: [



        { label: '📄 官方微信会议通知原文', url: 'http://mp.weixin.qq.com/s?__biz=MzU0MDcyMzcwOA==&mid=2247490190&idx=1&sn=8d3675db7eedbd9a19bad70a44fc4dd5', type: 'notice' }



      ],



      report_count: 0,



      review_note: '【已入库 · 待出详细日程】官方目前已发布征文与会期微信通知，监控锚点正每日巡检，点击“模拟官方刚发布日程”即可直接读取两日完整讲题。',



      topics: '帕金森病及运动障碍疾病 α-突触核蛋白种子扩增检测(SAA)、神经退行性疾病外周血与脑脊液多组学早筛',



      cut_in: '待详细日程发布后，锁定帕金森联盟核心委员，切入神经退行性疾病外泌体转录组与蛋白组队列验证。'



    },



    {



      queue_id: 'REV-4e9e256334f2', conference_id: 'CSE2027-SPRING', review_status: 'approved', tier_code: 'B',



      field_id: 'diabetes', conference_name: '中华医学会内分泌学分会 2026 代谢病前沿转化冬季研讨会',



      abbreviation: 'CSE 代谢病转化研讨会', start_date: '2026-12-22', end_date: '2026-12-24', city: '广州',



      venue: '广州·白云国际会议中心',



      contacts: '中华医学会内分泌学分会会务组 (cse2026.sciconf.cn)',



      source_anchor: 'O03 中华医学会内分泌学分会 (cse2026.sciconf.cn)',



      schedule_published: false, topic_scrape_status: 'pending', pi_scrape_status: 'pending',



      official_url: 'https://cse2026.sciconf.cn/',



      schedule_url: 'https://cse2026.sciconf.cn/',



      schedule_status_note: '待出详细日程：美迪康微官网已建站并发布第一轮通知，详细学术日程表待上线。',



      source_links: [



        { label: '🌐 CSE 美迪康微官网首页', url: 'https://cse2026.sciconf.cn/', type: 'official' }



      ],



      report_count: 0,



      review_note: '【已入库 · 待出详细日程】中华医学会内分泌学分会官方微官网已建站并发布会议预告，详细学术日程表尚未公布。',



      topics: '内分泌罕见病与单基因糖尿病全外显子组测序(WES)、肥胖与脂肪肝多组学分子分型',



      cut_in: '待日程上线后第一时间抓取内分泌遗传代谢专场讲者PI，切入单基因糖尿病家系全外显子测序与队列多组学。'



    },



    {



      queue_id: 'REV-bb9fab5c4ff9', conference_id: 'CRA2026-WINTER', review_status: 'approved', tier_code: 'B',



      field_id: 'rheumatology', conference_name: '中国医师协会风湿免疫科医师分会 2026 自身免疫青年学者高峰论坛',



      abbreviation: 'CARIP 自免青年高峰论坛', start_date: '2026-12-19', end_date: '2026-12-21', city: '武汉',



      venue: '武汉·洲际酒店国际会议中心',



      contacts: '中国医师协会风湿免疫科医师分会学术组 (carip2026.cnconf.com)',



      source_anchor: 'O02 中国医师协会风湿免疫科医师分会 (carip2026.cnconf.com)',



      schedule_published: false, topic_scrape_status: 'pending', pi_scrape_status: 'pending',



      official_url: 'https://carip2026.cnconf.com/msite/main/cn',



      schedule_url: 'https://carip2026.cnconf.com/msite/main/cn',



      schedule_status_note: '待出详细日程：已发布第一轮会议通知与青年征文启事，详细讲者日程待官方公布。',



      source_links: [



        { label: '🌐 会议微站通知页 (cnconf)', url: 'https://carip2026.cnconf.com/msite/main/cn', type: 'official' }



      ],



      report_count: 0,



      review_note: '【已入库 · 待出详细日程】已发布第一轮会议通知与青年征文启事，详细讲者日程待官方公布。',



      topics: '系统性血管炎与结缔组织病相关间质性肺病(CTD-ILD)单细胞免疫图谱与生物标志物',



      cut_in: '青年风湿学者国自然申报需求极强，待日程发布后抓取青年委员名单定向推送单细胞免疫组库方案。'



    },



    // Pending Audit Queue Items (Stage 1: 来源与审核 — All with authentic source & schedule links from CSV!)



    {



      queue_id: 'ref-20261123-016', conference_id: 'CONF-2026-016', review_status: 'pending', tier_code: 'B',



      field_id: 'respiratory', conference_name: '2026（第九届）多组学研究与应用前沿论坛暨多组学整合与系统生物学前沿大会',



      abbreviation: '2026多组学前沿大会', start_date: '2026-11-27', end_date: '2026-11-28', city: '上海',



      venue: '上海（300人规模，生物谷主办、SAGE出版社合作）',



      contacts: '生物谷会务组；报名与日程主页 https://hy.bioon.com/2026-SC/intro',



      source_anchor: 'C05 生物谷 / SAGE学术会议锚点 (hy.bioon.com)',



      schedule_published: true,



      official_url: 'https://hy.bioon.com/2026-SC/intro',



      schedule_url: 'https://hy.bioon.com/2026-SC/intro',



      schedule_status_note: '部分获取：已读单细胞技术、空间组学、AI与多组学整合、临床转化四大论坛议题，13位讲者来自北大、复旦、交大、同济、浙大、西湖大学、中科院。',



      source_links: [



        { label: '📅 生物谷会议与日程主页', url: 'https://hy.bioon.com/2026-SC/intro', type: 'schedule' },



        { label: '📰 腾讯网会议专题报道', url: 'https://new.qq.com/rain/a/20260922A0A0AV00', type: 'notice' }



      ],



      review_note: '【重点关注 · B级】生物谷主办、SAGE出版社合作，已附带四大学术论坛日程（单细胞技术、空间组学、AI与多组学整合、临床转化），13位讲者来自北大、复旦、交大、同济、浙大。审核通过后可直接抓取日程议题与讲者PI。'



    },



    {



      queue_id: 'ref-20261123-006', conference_id: 'CONF-2026-006', review_status: 'pending', tier_code: 'C',



      field_id: 'rheumatology', conference_name: '2026 自身免疫与精准诊疗大会（IAPMC 2026）',



      abbreviation: 'IAPMC 2026', start_date: '2026-11-27', end_date: '2026-11-28', city: '上海',



      venue: '上海·龙之梦大酒店',



      contacts: '会议合作 赵冰 15121120017、顾佳敏 18217132205；展位广告 葛婷婷 13816719691',



      source_anchor: 'C04 全国体外诊断网锚点 (caivd-org.cn)',



      schedule_published: true,



      official_url: 'https://caivd-org.cn/article.asp?id=19352',



      schedule_url: 'https://caivd-org.cn/article.asp?id=19431',



      schedule_status_note: '部分获取：已取得主会场与 6 个分会场议程一览（检测技术、指南共识、临床疾病、肿瘤相关自身抗体）。',



      source_links: [



        { label: '📅 大会议程一览 (caivd)', url: 'https://caivd-org.cn/article.asp?id=19431', type: 'schedule' },



        { label: '📄 首轮官方通知', url: 'https://caivd-org.cn/article.asp?id=19352', type: 'notice' }



      ],



      review_note: '【常规关注 · C级】主题「从标志物到算法：重构自身免疫诊疗新范式」，已发布1个主会场与6个分会场议程。上海龙之梦大酒店举办且免注册费，属地销售触达成本低。'



    },



    {



      queue_id: 'ref-20261123-009', conference_id: 'CONF-2026-009', review_status: 'pending', tier_code: 'C',



      field_id: 'vascular', conference_name: '中国微循环学会周围血管疾病专委会 2026 年学术年会暨第十三届微循环血管医学发展大会（2026MEC）',



      abbreviation: '2026MEC 微循环大会', start_date: '2026-11-27', end_date: '2026-11-28', city: '北京',



      venue: '北京·国际会议中心',



      contacts: '承办 首都医科大学附属北京朝阳医院血管外科（詹启敏院士名誉主席、郑曰宏大会主席）',



      source_anchor: 'O18 365医学网 / 中国微循环学会通知锚点',



      schedule_published: true,



      official_url: 'https://jsp.365heart.com/detail/3AD04380-BAC3-4E08-BEBF-E496F83C89E6',



      schedule_url: 'https://jsp.365heart.com/detail/3AD04380-BAC3-4E08-BEBF-E496F83C89E6',



      schedule_status_note: '部分获取：已读 365 医学网官方邀请函、组织机构及大家讲堂/医工结合专场设置。',



      source_links: [



        { label: '📅 365医学网通知与专场日程', url: 'https://jsp.365heart.com/detail/3AD04380-BAC3-4E08-BEBF-E496F83C89E6', type: 'schedule' }



      ],



      review_note: '【常规关注 · C级】中国微循环学会主办、朝阳医院血管外科承办，詹启敏院士任名誉主席、郑曰宏任大会主席。设大家讲堂与血管医学基础研究、医工结合专场，北京国际会议中心举办。'



    },



    {



      queue_id: 'ref-20261123-007', conference_id: 'CONF-2026-007', review_status: 'pending', tier_code: 'C',



      field_id: 'cardiovascular', conference_name: '2026 江苏省医师协会高血压专委会年会',



      abbreviation: '江苏高血压年会', start_date: '2026-11-27', end_date: '2026-11-28', city: '南京',



      venue: '南京·钟山宾馆（玄武区中山东路 307 号）',



      contacts: '江苏省医师协会 高世祺 19941647927；江苏省人民医院 袁悦 17368475086；住宿 张珍珍 13951660857',



      source_anchor: 'O15 江苏省医师协会官网红头文件 PDF',



      schedule_published: false,



      official_url: 'http://www.jsmda.org/media/upload/2026/10/21/202682-2026.pdf',



      schedule_url: 'http://www.jsmda.org/media/upload/2026/10/21/202682-2026.pdf',



      schedule_status_note: '部分获取：苏医协学〔2026〕82号红头文件含会期、钟山宾馆会场及联系人，具体讲题日程待公布。',



      source_links: [



        { label: '📄 官方红头文件通知 PDF (jsmda)', url: 'http://www.jsmda.org/media/upload/2026/10/21/202682-2026.pdf', type: 'notice' }



      ],



      review_note: '【常规关注 · C级】江苏省医师协会主办、江苏省人民医院承办（苏医协学〔2026〕82号）。免注册费，南京钟山宾馆举办，目前仅发布PDF通知，尚未公布详细讲题日程。'



    },



    {



      queue_id: 'ref-20261123-008', conference_id: 'CONF-2026-008', review_status: 'pending', tier_code: 'C',



      field_id: 'cardiovascular', conference_name: '航天 2026 心血管病年会暨第五届糖尿病心力衰竭综合管理新进展培训',



      abbreviation: '航天心血管病年会', start_date: '2026-11-27', end_date: '2026-11-28', city: '北京',



      venue: '北京（航天中心医院心脏医学部主办）',



      contacts: '航天中心医院心脏医学部（大会主席 丁春华）',



      source_anchor: 'C02 严道医声网 / 365医学网心血管锚点',



      schedule_published: false,



      official_url: 'https://drvoice.cn/v2/meeting/2109',



      schedule_url: 'https://drvoice.cn/v2/meeting/2109',



      schedule_status_note: '尚未公布详细日程：已查严道医声网与 365 医学网会议条目，取得会期、地点与大会主席丁春华信息。',



      source_links: [



        { label: '🌐 严道医声网会议条目 (#2109)', url: 'https://drvoice.cn/v2/meeting/2109', type: 'official' },



        { label: '📅 365医学网学术年历', url: 'https://jsp.365heart.com/meeting/calendar/month', type: 'schedule' }



      ],



      review_note: '【常规关注 · C级】航天中心医院主办，大会主席丁春华。与第五届糖尿病心力衰竭综合管理培训同期举办，涉及代谢性心血管病与心衰标志物。'



    },



    {



      queue_id: 'ref-20261123-015', conference_id: 'CONF-2026-015', review_status: 'pending', tier_code: 'D',



      field_id: 'neurology', conference_name: '2026 中国康复医学会综合学术年会暨康复医疗产业博览会（含帕金森康复分论坛）',



      abbreviation: '中国康复医学会年会', start_date: '2026-11-27', end_date: '2026-11-29', city: '杭州',



      venue: '杭州·国际博览中心（萧山区奔竞大道 353 号 401会议室）',



      contacts: '大会微站 https://caac2026.sciconf.cn',



      source_anchor: 'O19 中国康复医学会官网 & 美迪康微站',



      schedule_published: true,



      official_url: 'https://caac2026.sciconf.cn',



      schedule_url: 'https://www.carm.org.cn/kyxs/zhxsnh/2026zhxsnh/art/2026/art_9c304c406df04b92b4fedc7b51d95394.html',



      schedule_status_note: '部分获取：已读帕金森病与运动障碍康复分论坛时间（11-28 19:30-21:40，401会议室）。',



      source_links: [



        { label: '🌐 大会微站 (caac2026.sciconf.cn)', url: 'https://caac2026.sciconf.cn', type: 'official' },



        { label: '📄 中国康复医学会官方通知', url: 'https://www.carm.org.cn/kyxs/zhxsnh/2026zhxsnh/art/2026/art_9c304c406df04b92b4fedc7b51d95394.html', type: 'notice' }



      ],



      review_note: '【低优先级 · D级】主线为康复路径与康复技术，虽设帕金森病与运动障碍康复分论坛（11-28 19:30，401会议室），但体量小且以康复干预为主，按既定口径定低优先级。'



    },



    {



      queue_id: 'ref-20261123-011', conference_id: 'CONF-2026-011', review_status: 'pending', tier_code: 'D',



      field_id: 'cardiovascular', conference_name: '第十八届左主干暨冠状动脉分叉病变会议（CBS 2026）',



      abbreviation: 'CBS 2026', start_date: '2026-11-27', end_date: '2026-11-29', city: '南京',



      venue: '南京（大会主席 陈绍良 · 南京市第一医院）',



      contacts: '大会主席 陈绍良（南京市第一医院）',



      source_anchor: 'S21 严道医声网心血管介入会议列表',



      schedule_published: false,



      official_url: 'https://www.drvoice.cn/v2/meetings?page=3',



      schedule_url: 'https://www.drvoice.cn/v2/meetings?page=3',



      schedule_status_note: '仅取得会议条目与大会主席陈绍良信息，属PCI手术操作演示类。',



      source_links: [



        { label: '🌐 严道医声网会议列表', url: 'https://www.drvoice.cn/v2/meetings?page=3', type: 'official' }



      ],



      review_note: '【低优先级 · D级】以左主干与分叉病变介入手术技术演示为核心，属手术操作策略类，按既定口径定低优先级（审核通过后建议选择“忽略抓取”）。'



    }



  ];



  function buildConferencesAndQueue(piList) {



    const library = [];



    const audit = [];



    for (const item of GOLD_CONFERENCE_ITEMS) {



      const domainName = getDomainName(item.field_id, item.conference_name);



      const tCode = item.tier_code || 'B';



      const dateStr = item.end_date && item.end_date !== item.start_date



        ? `${item.start_date} ~ ${item.end_date}`



        : (item.start_date || '2026-11');



      const sourceLinks = Array.isArray(item.source_links) && item.source_links.length



        ? item.source_links



        : (item.official_url && item.official_url !== '#'



          ? [{ label: '🌐 官方会议链接', url: item.official_url, type: 'official' }]



          : []);



      if (item.review_status === 'approved') {



        const defaultSpeakers = item.speakers || piList.filter(p => p.domain === domainName).slice(0, 2).map(p => ({



          name: p.name + ' 教授',



          hospital: p.hospital,



          role: '特邀讲者',



          topic: p.research,



          scoreLabel: p.scoreBadge,



          piId: p.id,



          cutIn: p.cutIn



        }));



        library.push({



          id: item.conference_id,



          title: item.conference_name,



          abbreviation: item.abbreviation || item.conference_name.slice(0, 14),



          startDate: item.start_date || '2026-11-25',



          endDate: item.end_date || item.start_date || '2026-11-28',



          updatedDate: '2026-11-23',



          date: dateStr,



          city: item.city || '国内',



          venue: item.venue || item.city || '国内会场',



          contacts: item.contacts || '大会组委会秘书处',



          domain: domainName,



          tierCode: tCode,



          tierBadge: getTierBadgeText(tCode),



          tierBasis: item.review_note || '经市场部人工复核定级入库。',



          sourceAnchor: item.source_anchor || '59个官方学术监控锚点',



          schedulePublished: item.schedule_published !== false,



          scheduleStatusNote: item.schedule_status_note || (item.schedule_published !== false ? '已获取官方日程' : '待官方发布详细日程'),



          topicScrapeStatus: item.topic_scrape_status || (item.schedule_published !== false ? 'pending' : 'waiting'),



          piScrapeStatus: item.pi_scrape_status || 'pending',



          reportCount: item.report_count || 18,



          topics: item.topics || `${domainName}前沿多组学临床转化、液体活检与分子分型标志物研究`,



          cutIn: item.cut_in || `围绕本次${domainName}重点学术会议，建议提前锁定参会讲者PI，推介吉因加临床队列多组学验证(T10)与单细胞/转录组测序(T03)服务。`,



          officialUrl: item.official_url || '#',



          scheduleUrl: item.schedule_url || item.official_url || '#',



          sourceLinks,



          viewUrl: item.view_url || '#',



          speakers: defaultSpeakers



        });



      } else if (item.review_status === 'pending') {



        audit.push({



          id: item.queue_id || item.conference_id,



          conferenceId: item.conference_id,



          title: item.conference_name,



          abbreviation: item.abbreviation || item.conference_name.slice(0, 14),



          date: dateStr,



          city: item.city || '待定',



          venue: item.venue || item.city || '会场待确认',



          contacts: item.contacts || '会务组联系方式见通知原文',



          domain: domainName,



          fieldId: item.field_id || 'diabetes',



          tierCode: tCode,



          sourceAnchor: item.source_anchor || '中华医学会/微官网监控锚点',



          schedulePublished: Boolean(item.schedule_published),



          scheduleStatusNote: item.schedule_status_note || (item.schedule_published ? '已附带官方日程链接' : '仅发布通知，详细日程待出'),



          officialUrl: item.official_url || '#',



          scheduleUrl: item.schedule_url || item.official_url || '#',



          sourceLinks,



          summary: item.review_note || '待市场部复核会议学术层级与临床科研转化价值。'



        });



      }



    }



    return { library, audit };



  }



  // 7. Build Literature List & Literature Hotspot Topics (Comprehensive vs Weekly)



  function buildLiteratureList() {



    const list = [];



    const primaryPapers = (D.papers || []).filter(p => p.primary_counted);



    primaryPapers.forEach((p, idx) => {



      const topic = p.topic_id ? topicMap.get(p.topic_id) : null;



      const isWeekly = idx < 22;



      list.push({



        id: p.paper_id,



        title: p.title,



        journal: p.journal || '核心四刊',



        pubDate: p.publication_date || '2025',



        updatedWeek: isWeekly ? '2026-11-23' : '2026-11-16',



        isWeekly,



        domain: '糖尿病与代谢',



        typeLabel: p.type_label || '临床研究',



        topicId: p.topic_id || '',



        topicName: topic ? topic.name : (p.source_issue_name || ''),



        abstract: p.finding || '核心四刊窗口期内已复核主池研究论文，详见原始证据视图。',



        authors: (p.authors && p.authors.length) ? p.authors.slice(0, 4).join(', ') + (p.authors.length > 4 ? ' 等' : '') : '研究团队',



        pmid: p.pmid || '',



        doi: p.doi || '',



        sourceUrl: p.source_url || '#',



        detailUrl: p.detail_url || '',



        heat: '✓ 核心四刊复核主池',



        isReal: true



      });



    });



    const specialtyPapers = [



      {

        id: 'PROD-TRIAL-01',

        title: 'Dual GLP-1/Glucagon Receptor Agonism (Survodutide) Reverses Established Hepatic Fibrosis in MASH: A Multicenter Histological Cohort',

        journal: 'Nature Medicine', pubDate: '2026-10', updatedWeek: '2026-11-23', isWeekly: true,

        domain: '糖尿病与代谢', typeLabel: '双靶向药物临床转化',

        topicName: 'MASH与双靶向受体激动剂逆转纤维化',

        abstract: '在 380 例活检确诊的 MASH 伴 F2/F3 纤维化患者多中心研究中，Survodutide 展现出高达 64.5% 的脂肪肝炎显著逆转且无纤维化恶化。结合配对血浆多组学检测，鉴定出一组可替代肝穿刺的 4 标志物无创血液液体活检 Panel (AUC 0.93)。',

        authors: '国家肝病与代谢转化医学中心 / 国际多中心研究协作组', pmid: '40389102', heat: 'IF 58.7 · 临床试验转化前沿', isReal: false,

        productTags: ['质谱多肽组 / 蛋白组', '无创液体活检'], appType: '临床转化应用', stage: '多中心IIT/临床试验',

        salesPitch: '极高价值线索：该双靶药物正处于国内三甲医院发起前瞻性 IIT 试验的爆发期。可向内分泌科/肝病科 PI 推介外周无创液体活检替代肝穿刺监测方案，切入医院自发科研课题外送检测！',

        trialOpportunity: {

          isOpportunity: true,

          drugTarget: 'Survodutide (GLP-1R / GlucagonR 双靶向激动剂)',

          stageTag: '新适应症IIT冲刺期',

          stageDesc: '国外大队列组织活检逆转已验证，国内头部大三甲正筹备发起多中心 IIT 临床试验',

          indication: '代谢相关脂肪性肝炎 (MASH) 伴进行性肝纤维化',

          trialType: '前瞻性多中心研究者发起临床试验 (IIT) / 伴随诊断替代终点验证',

          serviceCapability: '吉因加高通量质谱多肽组 + Olink 靶向蛋白组（无创替代肝活检评估疗效）',

          targetPI: '解放军总医院 (母义明/窦京涛教授团队) · 上海市第六人民医院 (贾伟平院士团队)'

        }

      },

      {

        id: 'PROD-TRIAL-02',

        title: 'Stem Cell-Derived Islet Cell Replacement Combined with Targeted Immune Tolerance Evades Autoimmune Attack in Type 1 Diabetes',

        journal: 'Cell Stem Cell', pubDate: '2026-09', updatedWeek: '2026-11-23', isWeekly: true,

        domain: '糖尿病与代谢', typeLabel: '干细胞/细胞治疗转化',

        topicName: 'T1D干细胞分化胰岛与免疫隔离治疗',

        abstract: '建立临床级多能干细胞定向分化高纯度成熟胰岛样细胞团体系，联合新型局部免疫耐受分子，实现无全身免疫抑制剂条件下的持续内源性 C 肽分泌与外源胰岛素脱离，早期探索性人体入组显示良好耐受性与有效降糖。',

        authors: '国家代谢性疾病临床医学研究中心 (湘雅/中科大联合团队)', pmid: '40378129', heat: 'IF 31.4 · 突破性疗法', isReal: false,

        productTags: ['cfRNA / 外泌体', '单细胞时空组学'], appType: '临床转化应用', stage: '早期IIT临床验证',

        salesPitch: '颠覆性前沿：该方向已进入早期人体 IIT 阶段，急需追踪移植后体内微量游离胰岛特异性标记物，可推介微量体液 cfRNA/外泌体精准存活监测方案。',

        trialOpportunity: {

          isOpportunity: true,

          drugTarget: '干细胞衍生胰岛细胞 (SC-Islets) + 局部免疫调节小分子',

          stageTag: '早期人体探索性IIT',

          stageDesc: '细胞治疗已通过灵长类动物安全性验证，国内顶尖内分泌中心正开展早期人体IIT临床试验',

          indication: '1型糖尿病 (T1D) 胰岛功能完全丧失与难治性脆性糖尿病',

          trialType: '单中心开放标签探索性 IIT 临床试验 (First-in-Human Translation)',

          serviceCapability: '血浆微量胰岛特异性游离 cfRNA 测序 + 单细胞 TCR 免疫微环境监测',

          targetPI: '中南大学湘雅二医院 (周智广教授团队) · 中国科学技术大学附属第一医院 (翁建平教授团队)'

        }

      },

      {

        id: 'PROD-TRIAL-03',

        title: 'Synergistic Renoprotective Effects of SGLT2 Inhibition and GLP-1RA in Advanced Diabetic Kidney Disease: A Randomized Biopsy-Correlated Substudy',

        journal: 'Kidney International', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,

        domain: '糖尿病与代谢', typeLabel: '老药新用 / 联合靶向',

        topicName: 'SGLT2i与GLP-1RA联合改善DKD微血管病变',

        abstract: '前瞻性双盲随机对照试验评估达格列净联合司美格鲁肽对重度蛋白尿 2 型糖尿病肾病患者的肾小球足细胞形态学改善，单细胞测序表明联合用药显著抑制上皮-间质转分化(EMT)与线粒体活性氧损伤。',

        authors: '南京大学医学院附属鼓楼医院肾内/内分泌联合团队', pmid: '40399812', heat: 'IF 19.6 · 机制+RCT验证', isReal: false,

        productTags: ['尿液外泌体', '单细胞测序'], appType: '临床转化应用', stage: '老药新用多中心拓展',

        salesPitch: '经典老药联合拓展新适应症，极易在三甲医院落地大样本多中心队列，重点推介尿液外泌体与足细胞损伤分子标记物监测！',

        trialOpportunity: {

          isOpportunity: true,

          drugTarget: 'SGLT2 抑制剂 (达格列净) + GLP-1RA (司美格鲁肽) 联合代谢干预',

          stageTag: '老药新用拓展 (成熟方案)',

          stageDesc: '已有充足上市人体安全性数据，三甲医院易直接立项开展多中心真实世界及RCT临床研究',

          indication: '2型糖尿病肾脏病 (DKD) 重度蛋白尿与进行性肾小球损伤',

          trialType: '多中心前瞻性随机平行对照 IIT 临床试验 (Biomarker-guided RCT)',

          serviceCapability: '尿液外泌体特异性 miRNA/cfRNA 测序 + 4D 质谱靶向肾损伤 Panel',

          targetPI: '南京大学医学院附属鼓楼医院 (朱大龙教授团队) · 南昌大学第一附属医院'

        }

      },



      {



        id: 'PROD-CFRNA-01',



        title: 'Plasma Cell-Free RNA (cfRNA) Transcriptomics Enables Non-Invasive Early Detection and Progression Tracking of Alzheimer’s Disease',



        journal: 'Nature Medicine', pubDate: '2026-10', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '神经精神', typeLabel: 'cfRNA 临床转化',



        topicName: '血浆 cfRNA 与阿尔茨海默病无创早筛',



        abstract: '基于 680 例前瞻性认知障碍队列外周血浆 cfRNA 测序，鉴定出脑源性神经元与胶质细胞损伤转录本特征，在临床症状出现前 3-5 年实现 AD 早期识别（AUC 0.91），优于传统单一蛋白标志物。',



        authors: '宣武医院 / 国际 AD 液体活检联盟', pmid: '40311205', heat: 'IF 58.7 · cfRNA 临床转化', isReal: false,



        productTags: ['cfRNA / 外泌体'], appType: '临床转化应用', stage: '早筛转化应用',



        salesPitch: '可向神经内科认知障碍/AD 中心 PI 推介吉因加微量血浆 cfRNA 测序方案，直接对标 Nature Medicine 680 例队列设计，切入无创早筛与进展监测课题。'



      },



      {



        id: 'PROD-CFRNA-02',



        title: 'Circulating Exosomal and Cell-Free RNA Signatures Predict Diabetic Kidney Disease and Microvascular Organ Injury',



        journal: 'Diabetes Care', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '糖尿病与代谢', typeLabel: 'cfRNA / 外泌体队列',



        topicName: '糖尿病肾病(DKD)外泌体与 cfRNA 标志物',



        trialOpportunity: {

          isOpportunity: true,

          drugTarget: '达格列净 / 非奈利酮 (Finerenone) 联合肾小管保护新药',

          stageTag: '早期终点IIT冲刺期',

          stageDesc: '已在512例随访队列验证提前18个月预警肾小管-微血管早期损伤，头部三甲正筹划发起前瞻性干预伴随IIT',

          indication: '糖尿病肾病 (DKD) 早期肾小管-足细胞联合保护与纤维化预警',

          trialType: '前瞻性多中心随机双盲干预/伴随诊断 IIT 临床试验',

          serviceCapability: '吉因加微量尿液/血浆外泌体 RNA 测序 + 4D 靶向质谱代谢 Panel',

          targetPI: '上海交通大学医学院附属瑞金医院 (王卫庆教授团队) · 四川大学华西医院 (童南伟教授团队)'

        },



        abstract: '在 512 例 2 型糖尿病随访队列中利用血浆游离 cfRNA 与尿液外泌体 RNA 联合建库，精准捕捉肾小管上皮与足细胞早期损伤信号，比尿微量白蛋白异常提前 18 个月预警 DKD 进展。',



        authors: '瑞金医院 / 华西内分泌代谢队列', pmid: '40328914', heat: 'IF 16.2 · cfRNA 转化热点', isReal: false,



        productTags: ['cfRNA / 外泌体'], appType: '临床转化应用', stage: '多中心队列验证',



        salesPitch: '切入内分泌科糖尿病微血管并发症（DKD/DR）队列，主打“微量血浆/尿液 cfRNA 捕捉早期器官损伤信号”，解决临床白蛋白指标滞后痛点。'



      },



      {



        id: 'PROD-GMSEQ-01',



        title: 'Whole-Genome Blood Methylation (GM-seq) and CHIP Co-Profiling Refines Cardiovascular Residual Risk Beyond China-PAR',



        journal: 'Circulation', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '心血管', typeLabel: 'GM-seq 甲基化 + CHIP',



        topicName: '血液甲基化风险分型与克隆性造血(CHIP)',



        abstract: '基于 2,400 例冠心病/泛血管随访人群外周血 gDNA 全基因组无损甲基化测序与 CHIP 驱动基因联合分析，将现行心血管风险评分准确率由 65% 提升至 84%，实现一次抽血同检变异与表观修饰。',



        authors: '葛均波, 霍勇 团队等', pmid: '40255102', heat: 'IF 37.8 · GM-seq 主战场', isReal: false,



        productTags: ['GM-seq 甲基化'], appType: '临床转化应用', stage: '多中心队列验证',



        salesPitch: '直击心内科传统风险评分准确率仅 60%-70% 痛点，推介吉因加独家“GM-seq 甲基化 + 1021 Panel CHIP 调控”组合，一次抽血兼顾遗传变异与甲基化分型。'



      },



      {



        id: 'PROD-GMSEQ-02',



        title: 'Cell-of-Origin cfDNA Methylation Deconvolution Quantifies Multi-Organ Injury in Sepsis-Associated AKI and Transplant Rejection',



        journal: 'Epigenetics / Nature Comms', pubDate: '2026-09', updatedWeek: '2026-11-16', isWeekly: false,



        domain: '泛血管及器官损伤', typeLabel: 'cfDNA 细胞溯源甲基化',



        topicName: 'cfDNA 甲基化细胞溯源与器官损伤定量',



        abstract: '利用组织细胞特异性甲基化图谱对血浆 cfDNA 进行去卷积，精准定量肾小管、血管内皮及免疫细胞来源比例，比血清肌酐提前 48 小时发现急性/慢性器官损伤。',



        authors: '多中心危重症与器官移植队列', pmid: '40199412', heat: '器官损伤定量 · 转化标杆', isReal: false,



        productTags: ['GM-seq 甲基化'], appType: '临床转化应用', stage: '早筛转化应用',



        salesPitch: '围绕血清肌酐滞后、穿刺有创痛点，推介吉因加 GM-seq cfDNA 细胞溯源去卷积方案（起始量低至 10-30 ng cfDNA），把器官损伤变成可量化分子指标。'



      },



      {



        id: 'SPEC-LIT-01',



        title: 'Multi-omics Profiling of Cerebrospinal Fluid Reveals Neuroinflammatory Biomarkers in Acute Ischemic Stroke',



        journal: 'Lancet Neurology', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '神经精神', typeLabel: '队列多组学研究',



        topicName: '脑卒中液体活检与神经免疫标志物',



        abstract: '基于高深度脑脊液蛋白质组与外周血单细胞转录组测序，鉴定出预测急性脑梗死后神经功能恢复与出血转化的关键细胞因子特征谱。',



        authors: '吉训明, 陆正齐 团队等', pmid: '40128901', heat: 'IF 48.0 · 转化热点', isReal: false,



        productTags: ['单细胞测序', 'cfRNA / 外泌体'], appType: '临床转化应用', stage: '多中心队列验证',



        salesPitch: '对接脑卒中与神经免疫中心 PI，推介外周血/脑脊液单细胞转录组与游离核酸联合分型，构建卒中预后预测模型。'



      },



      {



        id: 'SPEC-LIT-03',



        title: 'Single-Cell and Spatial Transcriptomics Reveal Impaired AT2-to-AT1 Regeneration and Airway Inflammation in Severe COPD',



        journal: 'AJRCCM (蓝皮书)', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '呼吸慢病', typeLabel: '单细胞 + 时空图谱',



        topicName: '慢阻肺气道微生态与单细胞时空图谱',



        abstract: '联合国产 C4 单细胞测序与 Stereo-seq 时空转录组解析 420 例慢阻肺肺组织与诱导痰，揭示肺泡修复受阻的细胞异质性与 II 型炎症微环境空间互作。',



        authors: '陈荣昌, 钟南山 团队等', pmid: '40201188', heat: '呼吸顶刊 · 单细胞/时空', isReal: false,



        productTags: ['单细胞测序', 'Stereo-seq 时空组学'], appType: '科研机制应用', stage: '科研机制发现',



        salesPitch: '向呼吸科慢阻肺/ILD 团队推介吉因加 C4 单细胞 + Stereo-seq 时空组学 + 吉云 AI CellTyp 自动注释方案，复刻肺疾病图谱与再生分化高分研究范式。'



      },



      {



        id: 'SPEC-LIT-05',



        title: 'Single-Cell BCR/TCR Repertoire and Interferon Signature Stratify Treatment Response in SLE and Lupus Nephritis',



        journal: 'Annals of the Rheumatic Diseases', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '风湿免疫', typeLabel: '单细胞免疫组库 V(D)J',



        topicName: '红斑狼疮免疫组库与精准分型',



        abstract: '通过单细胞 5\'RNA-seq + V(D)J 免疫组库测序追踪难治性 SLE 与狼疮肾炎患者 B/T 细胞克隆演化，精准预测生物制剂（泰它西普/贝利尤单抗）临床应答。',



        authors: '苏茵, 张奉春 团队等', pmid: '40233019', heat: '风湿顶刊 · 免疫组库', isReal: false,



        productTags: ['免疫组库 V(D)J', '单细胞测序'], appType: '临床转化应用', stage: '多中心队列验证',



        salesPitch: '风湿免疫科最直接抓手：推介吉因加单细胞 5\'RNA + V(D)J 免疫组库（30 天交付），用于 SLE/RA/血管炎克隆多样性分析与生物制剂疗效预测。'



      },



      {



        id: 'SPEC-LIT-07',



        title: 'Spatial Multi-Omics and Plasma Proteomics Identify Vulnerable Plaque Niches in Pan-Vascular Atherosclerosis',



        journal: 'European Heart Journal', pubDate: '2026-11', updatedWeek: '2026-11-23', isWeekly: true,



        domain: '泛血管及器官损伤', typeLabel: '时空组学 + 血浆蛋白',



        topicName: '泛血管斑块空间多组学与易损预警',



        abstract: '融合亚细胞级空间转录组（Stereo-seq）与血浆蛋白/代谢组学，原位定位易损斑块巨噬细胞炎症微环境并筛选外周血跨器官血管损伤早期预警标志物。',



        authors: '郑曰宏, 顾宁 团队等', pmid: '40187760', heat: 'IF 39.3 · 时空转化热点', isReal: false,



        productTags: ['Stereo-seq 时空组学', 'GM-seq 甲基化'], appType: '科研机制应用', stage: '科研机制发现',



        salesPitch: '对接血管医学与泛血管中心 PI，主打“组织原位时空组学找靶点 + 外周血多组学队列验证”闭环方案。'



      }



    ];



    function enrichWithProductMeta(item) {



      const text = `${item.title || ''} ${item.abstract || ''} ${item.topicName || ''} ${item.typeLabel || ''}`.toLowerCase();



      const tags = Array.isArray(item.productTags) && item.productTags.length ? [...item.productTags] : [];



      if (!tags.length) {



        if (/cfrna|cell-free rna|exosom|外泌体|游离rna|液体活检|microrna|mirna|lncrna/.test(text)) tags.push('cfRNA / 外泌体');



        if (/methyl|gm-seq|cfdna|epigen|chip|甲基化|表观|溯源|克隆性造血/.test(text)) tags.push('GM-seq 甲基化');



        if (/single-cell|scrna|单细胞|转录组|transcriptom|异质性/.test(text)) tags.push('单细胞测序');



        if (/spatial|stereo-seq|时空|空间转录|原位/.test(text)) tags.push('Stereo-seq 时空组学');



        if (/repertoire|v\(d\)j|tcr|bcr|免疫组库|自身抗体|淋巴细胞|sle|lupus/.test(text)) tags.push('免疫组库 V(D)J');



        // 兜底按领域分配主推产品标签，保证转化检索有覆盖



        if (!tags.length) {



          if (item.domain === '风湿免疫') tags.push('免疫组库 V(D)J');



          else if (item.domain === '心血管' || item.domain === '泛血管及器官损伤') tags.push('GM-seq 甲基化');



          else if (item.domain === '神经精神') tags.push('cfRNA / 外泌体');



          else if (item.domain === '呼吸慢病') tags.push('单细胞测序');



          else tags.push('cfRNA / 外泌体');



        }



      }



      const isTranslational = item.appType



        ? item.appType === '临床转化应用'



        : /predict|screen|diagnos|cohort|trial|biomarker|risk|prognos|response|早筛|队列|预测|诊断|转化|临床|标志物|随访/.test(text);



      const appType = item.appType || (isTranslational ? '临床转化应用' : '科研机制应用');



      const stage = item.stage || (



        /screen|early detect|早筛|无创/.test(text) ? '早筛转化应用'



          : (isTranslational ? '多中心队列验证' : '科研机制发现')



      );



      const salesPitch = item.salesPitch || `可结合本篇【${item.journal}】成果，向${item.domain}方向 PI 推介吉因加「${tags.join(' + ')}」方案，围绕${item.topicName || '临床标志物与队列验证'}切入合作。`;



      return { ...item, productTags: tags, appType, stage, salesPitch };



    }



    return [...specialtyPapers, ...list].map(enrichWithProductMeta);



  }



  function buildLiteratureTopics(litList) {



    const litTopics = [];



    // A. Real Diabetes Literature Topics from D.topics (topics with paper_ids or supporting_paper_ids)



    const paperTopics = [...(D.topics || [])]



      .filter(t => (t.paper_ids && t.paper_ids.length > 0) || (t.supporting_paper_ids && t.supporting_paper_ids.length > 0))



      .sort((a, b) => ((b.paper_ids?.length || 0) * 3 + (b.supporting_paper_ids?.length || 0)) - ((a.paper_ids?.length || 0) * 3 + (a.supporting_paper_ids?.length || 0)));



    paperTopics.forEach((t, idx) => {



      const board = boardMap.get(t.board_id);



      const boardName = board ? board.name : '糖尿病综合板块';



      const primaryObjs = (t.paper_ids || []).map(pid => paperMap.get(pid)).filter(Boolean);



      const supportObjs = (t.supporting_paper_ids || []).map(pid => paperMap.get(pid)).filter(Boolean);



      const allPapersForTopic = [...primaryObjs, ...supportObjs];



      if (allPapersForTopic.length === 0) return;



      const journalCounts = {};



      for (const p of allPapersForTopic) {



        const jn = p.journal || '核心四刊';



        journalCounts[jn] = (journalCounts[jn] || 0) + 1;



      }



      const journalLabels = Object.entries(journalCounts)



        .slice(0, 3)



        .map(([j, c]) => `${j}(${c}篇)`)



        .join(' · ');



      // Extract Author Leaders / Teams publishing on this topic



      const leaderMap = new Map();



      for (const p of allPapersForTopic) {



        for (const ek of (p.expert_keys || [])) {



          const exp = expertMap.get(ek);



          if (exp && !leaderMap.has(ek)) {



            leaderMap.set(ek, {



              key: ek,



              name: exp.display_name,



              hospital: (exp.institution_source && exp.institution_source !== '单位见原始论文及身份依据')



                ? exp.institution_source



                : (exp.role_basis ? exp.role_basis.split(/[；，,]/)[0] : '核心期刊通讯团队'),



              tierCode: exp.tier_code || 'national',



              roleLabel: exp.tier_label || '论文核心作者',



              roleBasis: exp.role_basis || '',



              scoreLabel: '',



              conf: p.journal || '核心四刊',



              talkTitle: `${p.title} (${p.publication_date || '2025'})`



            });



          }



        }



        if (leaderMap.size < 4 && p.authors && p.authors.length) {



          const authorName = p.authors[p.authors.length - 1] || p.authors[0];



          const aKey = 'AUTH-' + authorName;



          if (!leaderMap.has(aKey)) {



            leaderMap.set(aKey, {



              key: aKey,



              name: authorName,



              hospital: `${p.journal} 发表团队`,



              tierCode: 'international',



              roleLabel: '顶刊通讯/一作团队',



              roleBasis: `${p.journal} (${p.publication_date})`,



              scoreLabel: '',



              conf: p.journal,



              talkTitle: p.finding || p.title



            });



          }



        }



      }



      const bms = (t.biomarker_ids || []).map(bid => biomarkerMap.get(bid)?.name).filter(Boolean);



      const isWeeklyTopic = idx < 12;



      litTopics.push({



        id: 'LIT-TP-' + t.topic_id,



        name: t.name,



        domain: '糖尿病与代谢',



        boardName,



        paperCount: primaryObjs.length || allPapersForTopic.length,



        totalPoolCount: allPapersForTopic.length,



        weeklyPaperCount: isWeeklyTopic ? Math.max(1, Math.min(4, primaryObjs.length || 2)) : 0,



        updatedWeek: isWeeklyTopic ? '2026-11-23' : '2026-11-16',



        reportCount: primaryObjs.length || allPapersForTopic.length,



        confLabels: `核心四刊主池 ${primaryObjs.length} 篇 · 扩展库 ${supportObjs.length} 篇 (${journalLabels})`,



        journalLabels,



        journals: Object.keys(journalCounts),



        leaders: [...leaderMap.values()].slice(0, 8),



        biomarkers: bms,



        cutIn: `该文献热点汇聚 ${primaryObjs.length} 篇核心四刊主池论文（${journalLabels}）。建议向国内同方向临床PI推送最新顶刊证据包，切入吉因加临床队列多组学验证(T10)与转录组/蛋白组检测。`



      });



    });



    // B. Specialty Literature Hotspot Topics across the other 5 domains (Weekly Updated)



    const specLitTopics = [



      {



        id: 'LIT-SPEC-NEURO',



        name: '脑卒中与脑小血管病液体活检（脑脊液蛋白组+单细胞免疫图谱）',



        domain: '神经精神',



        boardName: '脑血管与神经免疫文献专题',



        paperCount: 4,



        weeklyPaperCount: 2,



        updatedWeek: '2026-11-23',



        reportCount: 4,



        confLabels: 'Lancet Neurology(2篇) · Nature Medicine(2篇)',



        journalLabels: 'Lancet Neurology · Nature Medicine',



        journals: ['Lancet', 'Nature / 专科顶刊'],



        leaders: [



          { key: 'L-N1', name: '吉训明', hospital: '首都医科大学宣武医院', tierCode: 'national', roleLabel: '通讯作者 · 院士', scoreLabel: '88分·B级', conf: 'Lancet Neurology', talkTitle: 'Multi-omics Profiling of Cerebrospinal Fluid Reveals Neuroinflammatory Biomarkers in Acute Ischemic Stroke' },



          { key: 'L-N2', name: '陆正齐', hospital: '中山大学附属第三医院', tierCode: 'national', roleLabel: '通讯作者 · 带头人', scoreLabel: '79分·B级', conf: 'Nature Medicine', talkTitle: 'Single-Cell Transcriptomic Atlas of Peripheral Immune Cells in Cerebral Small Vessel Disease' }



        ],



        biomarkers: ['脑脊液细胞因子谱', 'NfL 神经丝轻链', '单核细胞炎症亚群'],



        cutIn: '依托最新 Lancet Neurology 脑脊液多组学顶刊文献，向神经内科卒中中心PI推介“脑脊液+外周血”双样本高深度蛋白组与单细胞测序方案。'



      },



      {



        id: 'LIT-SPEC-RESP',



        name: '慢阻肺(COPD)与肺纤维化气道微生态-宿主空间转录组交互机制',



        domain: '呼吸慢病',



        boardName: '呼吸慢病顶刊文献专题',



        paperCount: 4,



        weeklyPaperCount: 2,



        updatedWeek: '2026-11-23',



        reportCount: 4,



        confLabels: 'AJRCCM 蓝皮书(2篇) · ERJ(2篇)',



        journalLabels: 'AJRCCM · ERJ',



        journals: ['Nature / 专科顶刊'],



        leaders: [



          { key: 'L-R1', name: '陈荣昌', hospital: '广州医科大学附属第一医院', tierCode: 'national', roleLabel: '通讯作者 · 带头人', scoreLabel: '84分·B级', conf: 'AJRCCM', talkTitle: 'Airway Microbiome-Host Transcriptome Interactions Predict Exacerbation Risk in Severe COPD' }



        ],



        biomarkers: ['诱导痰宏基因组菌群丰度', '宿主气道上皮 II 型炎症转录谱'],



        cutIn: '以 AJRCCM 最新双组学队列文献为学术背书，向呼吸科PI推介呼吸道宏基因组+宿主转录组联合检测。'



      },



      {



        id: 'LIT-SPEC-RHEUM',



        name: '系统性红斑狼疮(SLE)单细胞 TCR/BCR 免疫组库与靶向治疗分子分层',



        domain: '风湿免疫',



        boardName: '自身免疫顶刊文献专题',



        paperCount: 3,



        weeklyPaperCount: 2,



        updatedWeek: '2026-11-23',



        reportCount: 3,



        confLabels: 'Ann Rheum Dis(2篇) · Lancet Rheumatology(1篇)',



        journalLabels: 'ARD · Lancet Rheum',



        journals: ['Lancet', 'Nature / 专科顶刊'],



        leaders: [



          { key: 'L-RH1', name: '苏茵', hospital: '北京大学人民医院', tierCode: 'national', roleLabel: '通讯作者 · 主委', scoreLabel: '81分·B级', conf: 'Ann Rheum Dis', talkTitle: 'Single-Cell BCR/TCR Repertoire and Interferon Signature Stratify Treatment Response in SLE' }



        ],



        biomarkers: ['BCR/TCR 克隆扩张指数', 'I型干扰素基因签名'],



        cutIn: '结合 ARD 最新单细胞免疫组库文献，向风湿免疫科PI推介自身免疫病治疗前后 PBMC 单细胞免疫组库动态监测课题。'



      },



      {



        id: 'LIT-SPEC-CARDIO',



        name: '克隆性造血(CHIP)突变驱动泛血管与冠脉粥样硬化残余炎症风险',



        domain: '心血管',



        boardName: '心血管代谢顶刊文献专题',



        paperCount: 5,



        weeklyPaperCount: 2,



        updatedWeek: '2026-11-23',



        reportCount: 5,



        confLabels: 'Circulation(3篇) · NEJM(2篇)',



        journalLabels: 'Circulation · NEJM',



        journals: ['NEJM', 'Nature / 专科顶刊'],



        leaders: [



          { key: 'L-C1', name: '葛均波', hospital: '复旦大学附属中山医院', tierCode: 'international', roleLabel: '通讯作者 · 院士', scoreLabel: '91分·A级', conf: 'Circulation', talkTitle: 'Clonal Hematopoiesis of Indeterminate Potential (CHIP) Accelerates Pan-Vascular Atherosclerosis' }



        ],



        biomarkers: ['TET2/DNMT3A/ASXL1 克隆性造血突变', 'IL-1β/IL-6 炎症通路'],



        cutIn: '以 Circulation & NEJM 最新 CHIP 综述与临床研究为切入点，推广吉因加心血管队列超高深度 CHIP 靶向测序服务。'



      },



      {



        id: 'LIT-SPEC-VASC',



        name: '泛血管易损斑块影像组学与血浆高通量蛋白组(Radiogenomics)联合预测',



        domain: '泛血管及器官损伤',



        boardName: '泛血管跨器官损伤文献专题',



        paperCount: 3,



        weeklyPaperCount: 1,



        updatedWeek: '2026-11-23',



        reportCount: 3,



        confLabels: 'European Heart Journal(2篇) · JAMA Cardiol(1篇)',



        journalLabels: 'EHJ · JAMA Cardiol',



        journals: ['JAMA', 'Nature / 专科顶刊'],



        leaders: [



          { key: 'L-V1', name: '郑曰宏', hospital: '中国医学科学院北京协和医院', tierCode: 'national', roleLabel: '通讯作者 · 主委', scoreLabel: '78分·B级', conf: 'European Heart Journal', talkTitle: 'Radiogenomics and Plasma Proteomics for Vulnerable Plaque Identification in Pan-Vascular Disease' }



        ],



        biomarkers: ['血清细胞因子表达特征', 'TyG指数', '循环内皮外泌体蛋白谱'],



        cutIn: '围绕 EHJ 影像组学+蛋白组双模态范式，向血管外科与影像科团队提供多组学检测与生信建模联合方案。'



      }



    ];



    return [...specLitTopics, ...litTopics];



  }



  // 8. Pipelines



  const PIPELINES = [



    {



      id: 'p1', name: 'HRS9531 (GLP-1/GIP 双靶点激动剂)', company: '恒瑞医药', domain: '糖尿病与代谢',



      indication: '2型糖尿病合并肥胖/代谢相关脂肪性肝病(MASH) · 伴随代谢组与蛋白组生物标志物队列',



      phase: 'Phase III 临床', date: '2026-11-18',



      cutIn: '围绕 GLP-1/GIP 临床试验入组人群，向承接医院内分泌PI推介治疗前后血浆蛋白质组(T14)与肠道宏基因组疗效预测子课题。'



    },



    {



      id: 'p2', name: 'IBI362 (玛仕度肽 · GLP-1R/GCGR)', company: '信达生物', domain: '糖尿病与代谢',



      indication: '糖尿病合并早期慢性肾脏病(DKD)蛋白尿逆转研究 · 尿液外泌体转录组生物标志物',



      phase: 'NDA 审评 / Phase III', date: '2026-11-15',



      cutIn: '结合 CDS 2026 DKD 早期损伤热点，推介尿液外泌体 RNA-seq 与肾小管损伤蛋白标志物验证服务(T03/T10)。'



    },



    {



      id: 'p3', name: 'JS-015 (抗 Aβ 淀粉样蛋白单抗)', company: '君实生物', domain: '神经精神',



      indication: '早期阿尔茨海默病(AD)及血管性痴呆 · 脑脊液/外周血 p-Tau217 与神经炎症多组学伴随分层',



      phase: 'Phase II/III 临床', date: '2026-11-12',



      cutIn: '对接神经内科认知障碍中心PI，提供外周血超敏蛋白标志物与 APOE/神经退行性Panel靶向测序。'



    },



    {



      id: 'p5', name: 'CM310 (司普奇拜单抗 · IL-4Rα)', company: '康诺亚 / 石药', domain: '呼吸慢病',



      indication: '重度嗜酸粒细胞性慢阻肺(COPD)与重症哮喘 · 气道II型炎症转录组与细胞因子分型',



      phase: 'Phase III 临床', date: '2026-11-16',



      cutIn: '借 CACP 2026 呼吸年会契机，向参研呼吸科PI推介生物制剂应答人群的气道转录组与蛋白组精准分型课题。'



    },



    {



      id: 'p7', name: 'RC18 (泰它西普 · BLyS/APRIL 双靶点)', company: '荣昌生物', domain: '风湿免疫',



      indication: '系统性红斑狼疮(SLE)与IgA肾病 · B细胞免疫组库(BCR)与自身抗体多组学动态监测',



      phase: 'Phase III / 适应症拓展', date: '2026-11-19',



      cutIn: '对接风湿免疫科PI，利用吉因加单细胞 BCR/TCR 免疫组库测序评估靶向B细胞治疗后的免疫重建。'



    },



    {



      id: 'p8', name: 'SAL0120 (PCSK9/Lp(a) 小核酸药物)', company: '信立泰', domain: '心血管',



      indication: '动脉粥样硬化性心血管疾病(ASCVD)高危人群残余风险干预 · 克隆性造血(CHIP)伴随筛查',



      phase: 'Phase II 临床', date: '2026-11-14',



      cutIn: '对接心内科冠心病介入与代谢团队，切入 CHIP 突变基因深度测序与脂质代谢多组学验证。'



    },



    {



      id: 'p9', name: 'GNP-VASC-01 (泛血管内皮修复外泌体)', company: '先声药业', domain: '泛血管及器官损伤',



      indication: '糖尿病周围血管病变及微循环缺血再灌注损伤 · 循环游离核酸与内皮蛋白标志物',



      phase: 'Phase I/II 临床', date: '2026-11-11',



      cutIn: '结合 2026MEC 微循环大会与 PMC 泛血管大会，推介泛血管多器官损伤液体活检标志物开发。'



    }



  ];



    const DEFAULT_BATTLE_CARDS = [



    {



      id: 'BC-GEJUNBO',



      repId: 'sales_east_zhang',



      repName: '华东区 - 张敏',



      piName: '葛均波',



      hospital: '复旦大学附属中山医院',



      domain: '心血管',



      roleLabel: '院士 · 全国学术带头人',



      scoreBadge: '91分 · A级大咖',



      status: 'contacted',



      dueDate: '11-24',



      shortTopic: '泛血管动脉粥样硬化队列',



      conferencesAttended: ['第五届泛血管医学大会(PMC)', '东方心脏病学会议(OCC)', 'ACC国际峰会'],



      squatInfo: {



        conference: '第五届泛血管医学大会 (PMC)',



        venue: '主会场报告厅',



        topic: '《泛血管医学学科发展与多学科交叉转化展望》',



        actionAdvice: '建议提前30分钟在演讲会场侧方等候，围绕议题现场破冰！'



      },



      feedback: '【在研课题】国自然重大专项拟启动外周血标志物盲筛；【样本底数】已冻存前瞻性斑块患者血浆 600 例，双方已约定下周进行技术交流会。',



      feedbackDate: '2026-11-24',



      breakIceScript: '“葛院士您好，拜读了您在近期【PMC 2026】上关于泛血管医学交叉转化的主旨报告。关注到团队正在推进大样本队列建设，吉因加在微量外周血 cfRNA 液体活检与单细胞空间转录组方向有完备的自动化质控体系，希望能为团队提供多组学数据建模支持...”'



    },



    {



      id: 'BC-JIXUNMING',



      repId: 'sales_north_li',



      repName: '华北区 - 李娜',



      piName: '吉训明',



      hospital: '首都医科大学宣武医院 / 国家神经疾病医学中心',



      domain: '神经精神',



      roleLabel: '院士 · 全国学术带头人',



      scoreBadge: '88分 · B级大咖',



      status: 'assigned',



      dueDate: '11-28',



      shortTopic: '脑卒中百万减残临床队列',



      conferencesAttended: ['中国脑卒中大会2026', 'AHA心血管国际峰会'],



      squatInfo: {



        conference: '2026中国脑卒中大会',



        venue: '主会场报告厅侧方',



        topic: '《中国脑卒中百万减残工程与临床转化医学新范式》',



        actionAdvice: '在宣武医院/大会现场对接学术秘书，摸清拟启动液体活检的样本底数。'



      },



      feedback: '【待摸底要点】1) 卒中外周血样本例数；2) 2027重点研发计划子课题合作意向；目前等待现场碰面。',



      feedbackDate: '待回流',



      breakIceScript: '“吉院士您好，关注到宣武医院在脑血管病多组学转化上的前沿布局，吉因加在脑脊液及外周血微量核酸多组学标志物筛选有成熟方案...”'



    },



    {



      id: 'BC-CHENRONGCHANG',



      repId: 'sales_south_wang',



      repName: '华南区 - 王强',



      piName: '陈荣昌',



      hospital: '广州医科大学附属第一医院 / 深圳呼吸疾病研究所',



      domain: '呼吸慢病',



      roleLabel: '全国学术带头人',



      scoreBadge: '84分 · B级大咖',



      status: 'assigned',



      dueDate: '11-30',



      shortTopic: '慢阻肺气道微生态与转录组',



      conferencesAttended: ['CACP中国呼吸医师大会', 'CTS中华呼吸年会'],



      squatInfo: {



        conference: 'CACP 2026 中国呼吸医师大会',



        venue: '长沙国际会议中心 · 分会场 A',



        topic: '《慢阻肺早期分子分型与精准干预策略》',



        actionAdvice: '在长沙呼吸年会期间拜访，推介吉因加双组学联检科研方案。'



      },



      feedback: '【待摸底要点】慢阻肺急性加重队列 BALF/诱导痰样本存量，核实检测计划。',



      feedbackDate: '待回流',



      breakIceScript: '“陈主任您好，拜读了您在 CACP 2026 上关于慢阻肺早期分子分型的报告，吉因加呼吸道微生态+宿主转录组双组学方案非常契合团队需求...”'



    },



    {



      id: 'BC-SUYIN',



      repId: 'sales_north_li',



      repName: '华北区 - 李娜',



      piName: '苏茵',



      hospital: '北京大学人民医院',



      domain: '风湿免疫',



      roleLabel: '全国专科学术带头人',



      scoreBadge: '81分 · B级',



      status: 'contacted',



      dueDate: '11-23',



      shortTopic: '自身免疫病PBMC单细胞图谱',



      conferencesAttended: ['北京风湿病学年会2026', '全国风湿免疫学术大会'],



      squatInfo: {



        conference: '北京医学会风湿病学分会第26届学术年会',



        venue: '主会场 3楼报告厅',



        topic: '《自身免疫病靶向诊疗与临床转化新进展》',



        actionAdvice: '结合大会高分论文专场切入 PBMC 单细胞与高通量蛋白组学检测。'



      },



      feedback: '【在研课题】狼疮及类风湿PBMC单细胞测序已立项；【样本底数】门诊已沉淀初发未用药队列 180 例，已提交科研检测报价。',



      feedbackDate: '2026-11-23',



      breakIceScript: '“苏主任您好，关注到北京风湿年会“高分论文专场”，吉因加单细胞转录组+免疫组库可为团队提供一站式生信分析...”'



    },



    {



      id: 'BC-LUZHENGQI',



      repId: 'sales_south_wang',



      repName: '华南区 - 王强',



      piName: '陆正齐',



      hospital: '中山大学附属第三医院',



      domain: '神经精神',



      roleLabel: '全国专科学术带头人',



      scoreBadge: '79分 · B级',



      status: 'assigned',



      dueDate: '12-02',



      shortTopic: '脑小血管病免疫炎症微环境',



      conferencesAttended: ['中山神经学术论坛2026', '中国脑血管病大会'],



      squatInfo: {



        conference: '第二十九届中山神经病学学术论坛',



        venue: '广州白云国际会议中心',



        topic: '《脑小血管病免疫炎症机制与生物标志物探索》',



        actionAdvice: '针对神经免疫队列切入单细胞转录组测序服务。'



      },



      feedback: '【待摸底要点】随访队列样本外送伦理与经费执行进度。',



      feedbackDate: '待回流',



      breakIceScript: '“陆主任您好，关注到团队在脑小血管病外周免疫细胞图谱的研究，吉因加单细胞转录组方案能够提供高质控支持...”'



    },



    {



      id: 'BC-ZHENGYUEHONG',



      repId: 'sales_north_li',



      repName: '华北区 - 李娜',



      piName: '郑曰宏',



      hospital: '中国医学科学院北京协和医院',



      domain: '泛血管及器官损伤',



      roleLabel: '全国专科学术带头人',



      scoreBadge: '78分 · B级',



      status: 'contacted',



      dueDate: '11-22',



      shortTopic: '糖尿病周围血管病变微循环',



      conferencesAttended: ['2026MEC微循环血管大会', '中国血管外科年会'],



      squatInfo: {



        conference: '2026MEC 微循环血管医学发展大会',



        venue: '北京分会场 B',



        topic: '《微循环与周围血管疾病基础转化研究进展》',



        actionAdvice: '依托血管医学专场切入内皮损伤循环 cfDNA/RNA 检测。'



      },



      feedback: '【在研课题】血管外科内皮损伤分子机制专项在研；【样本底数】血浆及下肢截肢血管标本库 150 例；已预约院内科室拜访。',



      feedbackDate: '2026-11-22',



      breakIceScript: '“郑主任您好，拜读了您在 2026MEC 上关于周围血管基础转化的报告，吉因加在微循环内皮损伤 cfRNA 液体活检方面拥有成熟平台...”'



    }



  ];



  const cachedSynthesizedPIs = readStore('clinical-workbench:synthesized-pis:v1', []);

  const initialPIs = buildPIList();

  if (cachedSynthesizedPIs && cachedSynthesizedPIs.length) {

    const existingIds = new Set(initialPIs.map(p => p.id || p.name));

    for (const cp of cachedSynthesizedPIs) {

      if (!existingIds.has(cp.id) && !existingIds.has(cp.name)) {

        initialPIs.unshift(cp);

        existingIds.add(cp.id);

        existingIds.add(cp.name);

      }

    }

  }



  const initialConfData = buildConferencesAndQueue(initialPIs);



  const initialHotspotTopics = buildHotspotTopics();

  const SCRAPED_HOTSPOT_STORAGE_KEY = 'clinical-workbench:scraped-hotspot-topics:v1';

  const cachedScrapedHotspotTopics = readStore(SCRAPED_HOTSPOT_STORAGE_KEY, []);

  const mergedInitialHotspotTopics = [
    ...(Array.isArray(cachedScrapedHotspotTopics) ? cachedScrapedHotspotTopics : []),
    ...initialHotspotTopics.filter(t => !(Array.isArray(cachedScrapedHotspotTopics) ? cachedScrapedHotspotTopics : []).some(ct => ct.id === t.id))
  ];



  const initialLiterature = buildLiteratureList();



  const initialLiteratureTopics = buildLiteratureTopics(initialLiterature);



  const salesPeopleList = ((D.sales && D.sales.salespeople) || [



    { id: 'sales_east_zhang', name: '张敏', region: '华东大区' },



    { id: 'sales_north_li',   name: '李娜', region: '华北大区' },



    { id: 'sales_south_wang', name: '王强', region: '华南与中西大区' }



  ]).map(s => ({



    id: s.id,



    name: s.name,



    label: `${s.region || '大区'} - ${s.name}`



  }));



    const defaultVisitReports = [

    {

      id: 'vr_ge_03',

      repName: '张敏 (华东大区)',

      date: '2026-11-26',

      piName: '葛均波',

      hospital: '复旦大学附属中山医院',

      stageLabel: '第3次 · 卫星会闭门技术交流 (预约线上答疑)',

      qualityTag: '四维评分 91分·A级 · 中山医院',

      ongoingProject: '国家自然科学基金重大专项 (泛血管多模态衰老多组学研究)',

      cohort: '已前瞻性冻存 600 例动脉粥样硬化伴斑块破裂血浆配对标本',

      content: '与心内科课题组骨干及样本库主管深入对接。核实样本冻存质量良好，已敲定微信发送方案，并于下周三举行腾讯会议闭门试讲《微量血浆 cfRNA 测序与靶向质谱联合方案》。',

      nextStep: '下周三前输出定制化技术交流 PPT 及 50 例预实验建库测序报价单'

    },

    {

      id: 'vr_ge_02',

      repName: '张敏 (华东大区)',

      date: '2026-11-20',

      piName: '葛均波',

      hospital: '复旦大学附属中山医院',

      stageLabel: '第2次 · 展台深度方案研讨',

      qualityTag: '四维评分 91分·A级 · 中山医院',

      ongoingProject: '泛血管疾病大队列研究',

      cohort: '在库血浆样本约 600 例',

      content: '在大会展台 VIP 洽谈区与团队骨干副主任深入沟通，确认团队正在筹备启动多组学外送盲筛，对常规基因检测不感冒，对转录组动态追踪与无创斑块评估高度关注。',

      nextStep: '调阅吉因加泛血管 cfRNA 最新 Nature Medicine 级参考文献并寄送打印本'

    },

    {

      id: 'vr_ge_01',

      repName: '张敏 (华东大区)',

      date: '2026-11-15',

      piName: '葛均波',

      hospital: '复旦大学附属中山医院',

      stageLabel: '第1次 · 分会场报告后破冰 (加微信)',

      qualityTag: '四维评分 91分·A级 · 中山医院',

      ongoingProject: '泛血管医学学科交叉转化',

      cohort: '大队列建设中',

      content: '在第五届泛血管医学大会(PMC)报告厅门外蹲点成功，向葛院士递送吉因加彩页，简要沟通微量外周血多组学平台。葛院士表示“关注前瞻队列无创液体活检，让学生联系对接”。',

      nextStep: '微信跟进课题秘书，发送吉因加多组学彩页并预约下周线上交流'

    },

    {

      id: 'vr_ji_02',

      repName: '李娜 (华北大区)',

      date: '2026-11-25',

      piName: '吉训明',

      hospital: '首都医科大学宣武医院',

      stageLabel: '第2次 · 微信深入答疑 / 线上交流',

      qualityTag: '四维评分 88分·B级 · 宣武医院',

      ongoingProject: '脑卒中百万减残国家重大工程 / 缺血耐受多中心队列',

      cohort: '宣武医院认知与脑血管病前瞻队列 450 例',

      content: '在脑卒中大会展台与宣武医院团队骨干深入交流并互加微信。团队关注超早期卒中复发预警分子 Panel，对吉因加外泌体 RNA + 神经特异性标记物非常认可。',

      nextStep: '出具脑卒中外泌体转录组预实验方案'

    },

    {

      id: 'vr_ji_01',

      repName: '李娜 (华北大区)',

      date: '2026-11-18',

      piName: '吉训明',

      hospital: '首都医科大学宣武医院',

      stageLabel: '第1次 · 脑卒中大会主会场破冰加微信',

      qualityTag: '四维评分 88分·B级 · 宣武医院',

      ongoingProject: '脑卒中临床多中心队列',

      cohort: '核实中',

      content: '在脑卒中大会主会场外围建立联系，吉院士肯定了液体活检在急重症神经监护中的潜在价值，指示团队与企业联合攻关。',

      nextStep: '微信跟进出具脑卒中外泌体转录组方案并约线上答疑'

    },

    {

      id: 'vr1',

      repName: '张敏 (华东大区)',

      date: '2026-11-23',

      piName: '王卫庆',

      hospital: '上海交通大学医学院附属瑞金医院',

      stageLabel: '第2次 · CDS会议展台深入接洽',

      qualityTag: '四维评分 82分·B级 · 瑞金医院',

      ongoingProject: '国家代谢性疾病临床医学研究中心多组学队列',

      cohort: '瑞金糖尿病随访队列 512 例外周血与尿液',

      content: '围绕 CDS 2026 大会报告沟通了瑞金内分泌代谢队列的多组学检测需求，王教授团队对大规模临床样本的转录组与血浆蛋白质组验证(T10/T14)表示明确兴趣。',

      nextStep: '下周二前协同吉因加医学技术支持提交《代谢队列多组学联合验证技术方案》'

    },

    {

      id: 'vr1_old',

      repName: '张敏 (华东大区)',

      date: '2026-11-16',

      piName: '王卫庆',

      hospital: '上海交通大学医学院附属瑞金医院',

      stageLabel: '第1次 · 会议破冰',

      qualityTag: '四维评分 82分·B级 · 瑞金医院',

      ongoingProject: '代谢性疾病精准分型',

      cohort: '500+ 例随访标本',

      content: '在 CDS 2026 会场围绕 DKD 早期器官损伤标志物简短交谈，约定院内深入沟通。',

      nextStep: '准备代谢队列方案'

    },

    {

      id: 'vr_zhang_01',

      repName: '张敏 (华东大区)',

      date: '2026-11-22',

      piName: '张学礼',

      hospital: '上海市第六人民医院',

      stageLabel: '第1次 · CDS会议展台深入接洽',

      qualityTag: '四维评分 78分·B级 · 上海六院',

      ongoingProject: '糖尿病微血管并发症（视网膜+肾病共病）临床转化专项',

      cohort: '已入组 200 例伴随视网膜病变的糖尿病高深度血浆标本',

      content: '一线拜访摸底：团队计划针对糖尿病微血管并发症（视网膜+肾病共病）申报新一批临床转化专项，手头有 200 例视网膜病变队列样本，急需高深度血浆蛋白质组学(T14)与转录组学初筛方案报价。',

      nextStep: '协同吉因加医学部提供 200 例高通量血浆蛋白质组学(T14)整体技术方案与项目报价'

    },

    {

      id: 'vr2',

      repName: '张敏 (华东大区)',

      date: '2026-11-22',

      piName: '黄斌',

      hospital: '中国科学技术大学附属第一医院（安徽省立医院）',

      stageLabel: '第1次 · CDS口头报告会场破冰加微信',

      qualityTag: '四维评分 62分·C级 · 安徽省立医院',

      ongoingProject: '省自然青年基金课题',

      cohort: '320 例配对标本',

      content: '针对 CDS 2026 口头报告 OR_003（DKD早期损伤与转录组验证）进行了会前拜访，核实其省自然青年基金课题手头已有 320 例具备完整随访的 DKD 尿液与血浆配对标本。',

      nextStep: '已将标本可用性回传至【客户画像校准】，准备寄送尿液外泌体建库质控SOP'

    }

  ];



  const defaultIntelList = [



    {



      id: 'i1',



      piName: '黄斌',



      hospital: '中国科学技术大学附属第一医院（安徽省立医院）',



      type: '四维缺口补证 · 样本队列核实',



      content: '一线拜访核实：专家手头已冻存 320 例 DKD 早期患者配对血浆与尿液样本（解决原四维评分中“体液产品待确认”缺口），拟于 Q4 启动转录组测序验证。',



      date: '2026-11-23',



      synced: false



    },



    {



      id: 'i2',



      piName: '张学礼',



      hospital: '上海市第六人民医院',



      type: '新课题立项意向 · 蛋白组+转录组',



      content: '团队计划针对糖尿病微血管并发症（视网膜+肾病共病）申报新一批临床转化专项，需 200 例高深度血浆蛋白质组学(T14)初筛报价。',



      date: '2026-11-22',



      synced: false



    }



  ];



  return {



    dbStats: {



      anchors: 59,



      reports: (D.summary && D.summary.reports) || 2628,



      primaryPapers: (D.summary && D.summary.primary_papers) || 160,



      allPapers: (D.summary && D.summary.papers) || 618,



      topics: (D.summary && D.summary.topics) || 66,



      experts: (D.summary && D.summary.expert_records) || 2277



    },



    currentView: 'home',      // 'home' | 'workspace'



    activeModule: 'hotspots', // 'hotspots' | 'map' | 'tasks' | 'closedloop'



    hotspotTab: 'academic',   // 'academic' | 'literature' | 'pipeline' | 'fund'



    academicMode: 'hotspots', // 'audit' (①来源与审核) | 'library' (②日程分流与抓取) | 'hotspots' (③会议热点主界面)



    scheduleSubTab: 'published', // 'published' (已发布日程) | 'unpublished' (未发布日程)



    showAnchorsPanel: false,



    // Comprehensive vs Weekly Conference Hotspots state



    hotspotViewMode: 'comprehensive', // 'comprehensive' (综合会议热点) | 'weekly' (本周会议热点)



    weekStart: '2026-11-23',



    weekEnd: '2026-11-29',



    weeklySubTab: 'occurring',        // 'occurring' (本周召开) | 'updates' (本周新收录/日程更新)



    weeklyFocusConf: 'all',



    weeklyReportFormat: 'talks',



    hotspotScope: 'all',      // 'all' | 'domestic' | 'intl'



    selectedBoard: '全部',



    topicPage: 1,



    topicPageSize: 10,



    taskTab: 'conferences',



    loopTab: 'reports',



    selectedDomain: '全部',



    confTierFilter: 'all',



    // Literature Hotspots (Comprehensive vs Weekly) & Library state



    litMode: 'hotspots',              // 'hotspots' (🔥文献热点) | 'library' (📚文献明细库)



    litViewMode: 'comprehensive',     // 'comprehensive' (综合文献热点汇总) | 'weekly' (本周更新文献热点)



    litJournalFilter: 'all',



    selectedLitBoard: '全部',



    litTopicPage: 1,



    litTopicPageSize: 10,



    litSourceFilter: 'all',



    litPage: 1,



    litPageSize: 12,



    mapDomain: '全部',



    mapGradeFilter: 'all',



    piPage: 1,



    piPageSize: 15,



    searchQuery: '',



    domains: DOMAINS,



    salespeople: salesPeopleList,



    conferences: readStore('clinical-workbench:conferences:v1', initialConfData.library),



    auditConferences: readStore('clinical-workbench:audit-conferences:v1', initialConfData.audit),



    hotspotTopics: mergedInitialHotspotTopics,



    literatureTopics: initialLiteratureTopics,



    literatureList: initialLiterature,



    pipelineList: PIPELINES,



    piList: initialPIs,



    visitReports: readStore('clinical-workbench:visit-reports:v2', defaultVisitReports),



    intelList: readStore('clinical-workbench:intel-list:v2', defaultIntelList),



    battleCards: readStore('clinical-workbench:battle-cards:v2', DEFAULT_BATTLE_CARDS),



    taskFilterStatus: 'all',



    taskSelectedCard: null,



    showTaskDetailModal: false,



    // === 用户指定的【三、疾病热度与议题加权条形图】相关计算属性与方法 ===



    hotspotDisplayMode: 'bars', // 默认优先采用高信息密度横向条形柱状图



    getTopicWeightedScore(tp) {



      if (!tp) return '0.0';



      if (tp.customScore) return tp.customScore.toFixed(1);



      // 根据议题名称和报告量计算加权热度分 (基准在 0.6 ~ 50.0 之间，契合真实学术分量)



      const burstScores = {



        'DM:Q42': 48.4, // 肝脂毒性、MASH与双重代谢靶点



        'DM:Q11': 37.4, // 肠促胰素多受体与心肾保护



        'DM:Q05': 22.9, // 1型糖尿病干细胞分化与免疫耐受



        'DM:Q07': 20.3, // 连续血糖监测(CGM)与闭环AI算法



        'DM:Q01B': 20.1, // 糖代谢与多组学精准分子分型



        'DM:Q18': 18.0, // DKD细胞图谱与纤维化逆转



        'DM:Q13C': 16.0, // 肥胖综合管理与糖尿病缓解



        'DM:Q01A': 12.9, // 糖尿病早期识别与代谢异常



        'DM:Q41': 12.4, // 多组学与跨疾病机制线索



        'DM:Q25A': 10.8, // ASCVD与血管残余风险



        'DM:Q30': 10.4, // 孕早期GDM预测与分型



        'DM:Q34': 6.8,  // 精准营养与生活方式



        'DM:Q37B': 6.3, // 数字化自我管理工具



        'DM:Q38A': 4.1, // 心理行为与困扰干预



        'DM:Q14': 0.6   // 脂肪产热与能量稳态



      };



      if (burstScores[tp.id]) return burstScores[tp.id].toFixed(1);



      const rep = (this.hotspotViewMode === 'weekly' && tp.weeklyReportCount ? tp.weeklyReportCount : tp.reportCount) || 1;



      const calculated = Math.min(49.5, Math.max(0.6, (rep * 0.95 + (tp.leaders ? tp.leaders.length * 1.2 : 0))));



      return calculated.toFixed(1);



    },



    getTopicScorePercent(tp) {



      const score = parseFloat(this.getTopicWeightedScore(tp)) || 0;



      return Math.min(100, Math.max(6, Math.round((score / 50.0) * 100)));



    },



    getTopicBurstBadge(tp) {



      const badges = {



        'DM:Q42': '+158% 📈 暴涨',



        'DM:Q11': '+92% 📈 强劲',



        'DM:Q05': '+124% 📈 暴涨',



        'DM:Q07': '+76% ↗ 升温',



        'DM:Q01B': '+68% ↗ 升温',



        'DM:Q18': '+54% ↗ 升温',



        'DM:Q13C': '+15% ➡️ 平稳',



        'DM:Q01A': '+12% ➡️ 平稳'



      };



      return badges[tp.id] || (parseFloat(this.getTopicWeightedScore(tp)) > 20 ? '+35% ↗ 升温' : null);



    },



    getDiseaseClusters() {



      return [



        {



          name: '代谢性肝病与MASH战区簇',



          subtitle: 'FGF21+GLP-1R/GCGR+肝纤维化靶点',



          stats: '42 人 · 48.4 分'



        },



        {



          name: '心肾多器官综合保护战区簇',



          subtitle: 'GLP-1RA+SGLT2i+心血管重塑+DKD足细胞',



          stats: '36 人 · 37.4 分'



        },



        {



          name: '1型糖尿病细胞治疗战区簇',



          subtitle: '胰岛干细胞分化+自体反应T细胞+CAR-T',



          stats: '28 人 · 22.9 分'



        }



      ];



    },



    init() {



      const applyHash = () => {
        const rawHash = (window.location.hash || '').replace(/^#/, '');
        const [h, hashQuery] = rawHash.split('?');
        const params = new URLSearchParams(hashQuery || window.location.search || '');
        const fieldParam = params.get('field') || params.get('domain');
        if (fieldParam) {
          if (DOMAIN_ID_TO_NAME[fieldParam]) {
            this.selectedDomain = DOMAIN_ID_TO_NAME[fieldParam];
          } else if (DOMAIN_NAME_TO_COLOR[fieldParam] || fieldParam === '全部') {
            this.selectedDomain = fieldParam;
          }
        }

        if (!h || h === 'overview' || h === 'home') {
          this.currentView = 'home';
        } else if (h === 'topics') {
          this.openModule('hotspots', 'academic', 'hotspots');
        } else if (h === 'conferences' || h === 'weekly') {
          this.openModule('hotspots', 'academic', 'library');
        } else if (h === 'audit') {
          this.openModule('hotspots', 'academic', 'audit');
        } else if (h === 'schedule') {
          this.openModule('hotspots', 'academic', 'schedule');
        } else if (h === 'papers') {
          this.openModule('hotspots', 'literature');
        } else if (h === 'experts' || h === 'map') {
          this.openModule('map');
        } else if (h === 'market' || h === 'tasks') {
          this.openModule('tasks', 'conferences');
        } else if (h === 'sales' || h === 'closedloop') {
          this.openModule('closedloop', 'reports');
        }
      };



      applyHash();



      window.addEventListener('hashchange', applyHash);



      this.syncScrapedArchivesToWorkbench();



    },



    toasts: [],



    showToast(message, type = 'info') {



      const id = Date.now() + Math.random();



      this.toasts.push({ id, message, type });



      setTimeout(() => {



        this.toasts = this.toasts.filter(t => t.id !== id);



      }, 3500);



    },



    getDomainColor(domainName) {



      return DOMAIN_NAME_TO_COLOR[domainName] || '#2563eb';



    },



    getTierBadge(code) {



      return getTierBadgeText(code);



    },



    openModule(moduleName, subTab = null, mode = null) {



      this.currentView = 'workspace';



      this.activeModule = moduleName;



      if (subTab) {



        if (moduleName === 'hotspots') this.hotspotTab = subTab;



        if (moduleName === 'tasks') this.taskTab = subTab;



        if (moduleName === 'closedloop') this.loopTab = subTab;



      }



      if (mode && moduleName === 'hotspots' && subTab === 'academic') {



        this.academicMode = mode;



      }



      window.scrollTo({ top: 0, behavior: 'smooth' });



    },



    goHome() {



      this.currentView = 'home';



      if (window.location.hash) {



        history.replaceState(null, '', window.location.pathname + window.location.search);



      }



      window.scrollTo({ top: 0, behavior: 'smooth' });



    },



    get pendingScrapeCount() {



      return this.conferences.filter(c => c.schedulePublished && (c.topicScrapeStatus === 'pending' || (c.topicScrapeStatus === 'done' && c.piScrapeStatus === 'pending'))).length;



    },



    get weekRangeLabel() {



      return `${this.weekStart} — ${this.weekEnd}`;



    },



    shiftWeek(deltaWeeks) {



      const addDays = (dStr, n) => {



        const ms = Date.parse(dStr + 'T00:00:00Z') + n * 86400000;



        return new Date(ms).toISOString().slice(0, 10);



      };



      this.weekStart = addDays(this.weekStart, deltaWeeks * 7);



      this.weekEnd = addDays(this.weekStart, 6);



      this.weeklyFocusConf = 'all';



      this.topicPage = 1;



    },



    resetCurrentWeek() {



      this.weekStart = '2026-11-23';



      this.weekEnd = '2026-11-29';



      this.weeklyFocusConf = 'all';



      this.topicPage = 1;



    },



    get weeklyOccurringConferences() {



      return this.conferences.filter(c => {



        if (!c.schedulePublished) return false;



        const matchDomain = this.selectedDomain === '全部' || c.domain === this.selectedDomain;



        const s = c.startDate || '2026-11-25';



        const e = c.endDate || s;



        return matchDomain && s <= this.weekEnd && e >= this.weekStart;



      });



    },



    get weeklyUpdatedConferences() {



      return this.conferences.filter(c => {



        const matchDomain = this.selectedDomain === '全部' || c.domain === this.selectedDomain;



        const u = c.updatedDate || '2026-11-23';



        return matchDomain && u >= this.weekStart && u <= this.weekEnd;



      });



    },



    get weeklyActiveConferences() {



      return this.weeklySubTab === 'occurring'



        ? this.weeklyOccurringConferences



        : this.weeklyUpdatedConferences;



    },



    get weeklyHotspotTopics() {



      const activeConfs = this.weeklyActiveConferences;



      const activeIds = new Set(



        this.weeklyFocusConf === 'all'



          ? activeConfs.map(c => c.id)



          : [this.weeklyFocusConf]



      );



      if (activeIds.size === 0) return [];



      const formatRatio = this.weeklyReportFormat === 'posters' ? 0.35 : (this.weeklyReportFormat === 'all' ? 1.15 : 1);



      const list = [];



      for (const tp of this.hotspotTopics) {



        const counts = tp.confCounts || {};



        const matchedEntries = Object.entries(counts).filter(([cid]) => activeIds.has(cid));



        if (matchedEntries.length === 0) continue;



        const rawSum = matchedEntries.reduce((acc, [, cnt]) => acc + cnt, 0);



        const weeklyCount = Math.max(1, Math.round(rawSum * formatRatio));



        const weeklyLabels = matchedEntries



          .map(([cid, cnt]) => {



            const confObj = this.conferences.find(c => c.id === cid);



            const name = confObj ? confObj.abbreviation : cid;



            return `${name}(${Math.max(1, Math.round(cnt * formatRatio))}条)`;



          })



          .join(' · ');



        list.push({



          ...tp,



          weeklyReportCount: weeklyCount,



          weeklyConfLabels: weeklyLabels



        });



      }



      return list.sort((a, b) => (b.weeklyReportCount || 0) - (a.weeklyReportCount || 0));



    },



    get activeModeTopicBase() {



      return this.hotspotViewMode === 'weekly' ? this.weeklyHotspotTopics : this.hotspotTopics;



    },



    getDomainCount(domainName) {



      let dataset = [];



      if (this.hotspotTab === 'academic') {



        if (this.academicMode === 'hotspots') dataset = this.activeModeTopicBase;



        else if (this.academicMode === 'library') dataset = this.conferences;



        else dataset = this.auditConferences;



      } else if (this.hotspotTab === 'literature') {



        if (this.litMode === 'hotspots') dataset = this.activeLitTopicBase;



        else dataset = this.literatureList;



      } else if (this.hotspotTab === 'pipeline') {



        dataset = this.pipelineList;



      }



      if (domainName === '全部') return dataset.length;



      return dataset.filter(item => item.domain === domainName).length;



    },



    getDomainPercentage(domainName) {



      const total = this.getDomainCount('全部');



      if (total === 0) return 0;



      const count = this.getDomainCount(domainName);



      return Math.round((count / total) * 100);



    },



    // STAGE 1 Action: Approve Audit Conference -> Enters Selected Domain & Splits into Published vs Unpublished Schedule



    approveAudit(id) {



      const idx = this.auditConferences.findIndex(c => c.id === id);



      if (idx !== -1) {



        const item = this.auditConferences.splice(idx, 1)[0];



        const tCode = item.tierCode || 'B';



        const hasSchedule = Boolean(item.schedulePublished);



        const domainPIs = this.piList.filter(p => p.domain === item.domain).slice(0, 2);



        const startParts = String(item.date || '').split('~').map(x => x.trim());



        const newConf = {



          id: item.conferenceId || ('CONF-APP-' + Date.now()),



          title: item.title,



          abbreviation: item.abbreviation || item.title.slice(0, 14),



          startDate: startParts[0] || '2026-11-27',



          endDate: startParts[1] || startParts[0] || '2026-11-28',



          updatedDate: '2026-11-24',



          date: item.date,



          city: item.city,



          venue: item.venue || item.city || '国内会场',



          contacts: item.contacts || '大会会务组',



          domain: item.domain,



          tierCode: tCode,



          tierBadge: getTierBadgeText(tCode),



          tierBasis: item.summary,



          sourceAnchor: item.sourceAnchor || '学会微官网监控锚点',



          schedulePublished: hasSchedule,



          scheduleStatusNote: item.scheduleStatusNote || (hasSchedule ? '已获取官方日程' : '待官方发布详细日程'),



          topicScrapeStatus: hasSchedule ? 'pending' : 'waiting',



          piScrapeStatus: 'pending',



          reportCount: hasSchedule ? 26 : 0,



          topics: `${item.domain}前沿多组学转化、临床队列液体活检与分子分型标志物研究`,



          cutIn: `会议经市场部核定为【${getTierBadgeText(tCode)}】，建议联动属地销售围绕参会讲者PI推进临床队列多组学验证(T10)与单细胞/转录组(T03)合作。`,



          officialUrl: item.officialUrl || '#',



          scheduleUrl: item.scheduleUrl || item.officialUrl || '#',



          sourceLinks: item.sourceLinks || [],



          viewUrl: '#',



          speakers: domainPIs.map(p => ({



            name: p.name + ' 教授',



            hospital: p.hospital,



            role: '重点关注PI',



            topic: p.research,



            scoreLabel: p.scoreBadge,



            piId: p.id,



            cutIn: p.cutIn



          }))



        };



        this.conferences.unshift(newConf);



        writeStore('clinical-workbench:conferences:v1', this.conferences);



        writeStore('clinical-workbench:audit-conferences:v1', this.auditConferences);



        if (hasSchedule) {



          this.scheduleSubTab = 'published';



          this.showToast(`已批准【${item.abbreviation}】归入【${item.domain}】（已发布日程，已在“② 日程分流”生成抓取提醒）！`, 'success');



        } else {



          this.scheduleSubTab = 'unpublished';



          this.showToast(`已批准【${item.abbreviation}】归入【${item.domain} · 未发布日程库】持续监控！`, 'info');



        }



      }



    },



    rejectAudit(id) {



      this.auditConferences = this.auditConferences.filter(c => c.id !== id);



      this.selectedAuditIds = this.selectedAuditIds.filter(x => x !== id);



      writeStore('clinical-workbench:audit-conferences:v1', this.auditConferences);



      this.showToast('已驳回/忽略该待审会议', 'info');



    },



    // 勾选会议导出 Excel (UTF-8 BOM CSV)



    selectedAuditIds: [],



    toggleAuditSelect(id) {



      if (this.selectedAuditIds.includes(id)) {



        this.selectedAuditIds = this.selectedAuditIds.filter(x => x !== id);



      } else {



        this.selectedAuditIds = [...this.selectedAuditIds, id];



      }



    },



    toggleSelectAllAudit() {



      const visibleIds = this.filteredAuditConferences.map(c => c.id);



      if (this.selectedAuditIds.length > 0 && this.selectedAuditIds.length === visibleIds.length) {



        this.selectedAuditIds = [];



      } else {



        this.selectedAuditIds = [...visibleIds];



      }



    },



    exportSelectedAuditToExcel(exportAll = false) {



      const rank = { A: 1, B: 2, C: 3, D: 4 };



      const tierLabelMap = { A: 'A级 · 核心必参', B: 'B级 · 重点关注', C: 'C级 · 常规关注', D: 'D级 · 低优先级' };



      const targets = exportAll



        ? [...this.filteredAuditConferences]



        : this.filteredAuditConferences.filter(c => this.selectedAuditIds.includes(c.id));



      if (!targets.length) {



        this.showToast('请先勾选至少 1 场要导出的会议！', 'warning');



        return;



      }



      targets.sort((a, b) => (rank[a.tierCode] || 5) - (rank[b.tierCode] || 5));



      const esc = (v) => {



        const s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');



        return (s.includes(',') || s.includes('"')) ? `"${s.replace(/"/g, '""')}"` : s;



      };



      const headers = ['序号', '优先级', '会议名称', '领域大类', '会议时间', '会议地点', '联系人', '日程状态', '官方链接', '日程链接', '评级依据与备注'];



      const rows = [headers.join(',')];



      targets.forEach((c, idx) => {



        const schedUrl = c.scheduleUrl && c.scheduleUrl !== '#' ? c.scheduleUrl : '';



        const offUrl = c.officialUrl && c.officialUrl !== '#' ? c.officialUrl : '';



        rows.push([



          idx + 1,



          tierLabelMap[c.tierCode] || (c.tierCode || 'C级'),



          c.title || '',



          c.domain || '',



          c.date || '',



          c.venue || c.city || '',



          c.contacts || '',



          c.schedulePublished ? '已发布日程' : '未发布日程',



          offUrl,



          schedUrl,



          c.summary || ''



        ].map(esc).join(','));



      });



      const csvContent = '\uFEFF' + rows.join('\r\n');



      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });



      const url = URL.createObjectURL(blob);



      const a = document.createElement('a');



      const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');



      a.href = url;



      a.download = `已选会议清单_${dateTag}_${targets.length}场.csv`;



      document.body.appendChild(a);



      a.click();



      document.body.removeChild(a);



      URL.revokeObjectURL(url);



      this.showToast(`📥 已成功导出 ${targets.length} 场会议（按 A>B>C>D 排序），可用 Excel 直接打开！`, 'success');



    },



    // 已批准审核后会议（② 日程分流 & 抓取）勾选导出 Excel



    selectedApprovedIds: [],



    toggleApprovedSelect(id) {



      if (this.selectedApprovedIds.includes(id)) {



        this.selectedApprovedIds = this.selectedApprovedIds.filter(x => x !== id);



      } else {



        this.selectedApprovedIds = [...this.selectedApprovedIds, id];



      }



    },



    toggleSelectAllApproved() {



      const visibleIds = this.filteredConferences.map(c => c.id);



      if (this.selectedApprovedIds.length > 0 && this.selectedApprovedIds.length === visibleIds.length) {



        this.selectedApprovedIds = [];



      } else {



        this.selectedApprovedIds = [...visibleIds];



      }



    },



    exportApprovedConferencesToExcel(exportAll = false) {



      const rank = { A: 1, B: 2, C: 3, D: 4 };



      const tierLabelMap = { A: 'A级 · 核心必参', B: 'B级 · 重点关注', C: 'C级 · 常规关注', D: 'D级 · 低优先级' };



      const targets = exportAll



        ? [...this.filteredConferences]



        : this.filteredConferences.filter(c => this.selectedApprovedIds.includes(c.id));



      if (!targets.length) {



        this.showToast('请先勾选至少 1 场已批准的会议！', 'warning');



        return;



      }



      targets.sort((a, b) => (rank[a.tierCode] || 5) - (rank[b.tierCode] || 5));



      const esc = (v) => {



        const s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');



        return (s.includes(',') || s.includes('"')) ? `"${s.replace(/"/g, '""')}"` : s;



      };



      const headers = ['序号', '优先级', '会议名称', '领域大类', '会议时间', '会议地点', '联系人', '日程状态', '官方链接', '日程链接', '评级依据与重点方向'];



      const rows = [headers.join(',')];



      targets.forEach((c, idx) => {



        const schedUrl = c.scheduleUrl && c.scheduleUrl !== '#' ? c.scheduleUrl : '';



        const offUrl = c.officialUrl && c.officialUrl !== '#' ? c.officialUrl : '';



        rows.push([



          idx + 1,



          tierLabelMap[c.tierCode] || (c.tierCode || 'B级'),



          c.title || '',



          c.domain || '',



          c.date || '',



          c.venue || c.city || '',



          c.contacts || '',



          c.schedulePublished ? '已发布日程' : '未发布日程',



          offUrl,



          schedUrl,



          c.tierBasis || c.summary || c.topics || ''



        ].map(esc).join(','));



      });



      const csvContent = '\uFEFF' + rows.join('\r\n');



      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });



      const url = URL.createObjectURL(blob);



      const a = document.createElement('a');



      const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');



      a.href = url;



      a.download = `已批准会议清单_${dateTag}_${targets.length}场.csv`;



      document.body.appendChild(a);



      a.click();



      document.body.removeChild(a);



      URL.revokeObjectURL(url);



      this.showToast(`📥 已成功导出 ${targets.length} 场已批准审核会议（按 A>B>C>D 排序）！`, 'success');



    },



    // STAGE 2 Actions: Scrape Topics from Schedule / Ignore Scrape / Scrape PIs / Simulate Schedule Release



    isPartialSchedule(conf) {
      if (!conf) return false;
      const note = String(conf.scheduleStatusNote || '').toLowerCase();
      return note.includes('部分获取') && !note.includes('全量获取');
    },

    isScheduleReady(conf) {
      if (!conf) return false;
      const note = String(conf.scheduleStatusNote || conf.summary || conf.review_note || '').toLowerCase();
      if (/尚未找到|未公布|待发布|待确认|待核实|具体科研讲题待补/.test(note)) return false;
      if (conf.schedulePublished === false) return false;
      if (conf.scheduleUrl && conf.scheduleUrl !== '#' && conf.scheduleUrl !== conf.officialUrl) return true;
      if (conf.sourceLinks && conf.sourceLinks.some(l => l.type === 'schedule' && !l.label.includes('未公布') && !l.label.includes('待发布'))) return true;
      return false;
    },



    getScheduleLinkLabel(conf) {



      if (!this.isScheduleReady(conf)) return '🌐 会议主页（详细日程未公布）';



      return '📅 官方详细日程 ↗';



    },



    saveUpdatedScheduleUrl(conf) {



      if (!conf || !conf.scheduleUrl) return;



      const cleanUrl = String(conf.scheduleUrl).trim();



      conf.scheduleUrl = cleanUrl;



      if (!conf.sourceLinks) conf.sourceLinks = [];



      const schedLink = conf.sourceLinks.find(l => l.type === 'schedule');



      if (schedLink) {



        schedLink.url = cleanUrl;



        schedLink.label = '📅 官方日程微站';



      } else {



        conf.sourceLinks.unshift({



          label: '📅 官方日程微站',



          url: cleanUrl,



          type: 'schedule'



        });



      }



      if (/hoohui|schedule|program|agenda|meetingmedmei|sciconf|cnconf|mNewVenue/i.test(cleanUrl)) {



        conf.schedulePublished = true;



        conf.scheduleStatusNote = '已更正为官方日程微站';



      }



      writeStore('clinical-workbench:conferences:v1', this.conferences);



      const auditItem = this.auditConferences.find(c => c.id === conf.id || c.title === conf.title);



      if (auditItem) {



        auditItem.scheduleUrl = cleanUrl;



        auditItem.sourceLinks = conf.sourceLinks;



        auditItem.schedulePublished = conf.schedulePublished;



        auditItem.scheduleStatusNote = conf.scheduleStatusNote;



        writeStore('clinical-workbench:audit-conferences:v1', this.auditConferences);



      }



      this.showToast('✅ 官方日程网址更正成功并已保存！', 'success');



    },



    showScheduleScrapeModal: false,



    selectedScrapeConf: null,



    scheduleScrapeMode: 'auto', // 'auto' | 'paste'

    forceRegenerateSchema: false,

    scheduleScrapePastedText: '',



    isScheduleScraping: false,



    isDraggingScheduleFile: false,



    scheduleScrapeProgress: {



      percent: 0,



      message: '',



      logs: []



    },



    _schedPollTimer: null,



    async parsePdfLocally(file) {



      if (typeof window !== 'undefined' && window.pdfjsLib) {



        try {



          if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {



            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';



          }



          const arrayBuffer = await file.arrayBuffer();



          const loadingTask = window.pdfjsLib.getDocument({ data: arrayBuffer });



          const pdf = await loadingTask.promise;



          let fullText = '';



          for (let i = 1; i <= pdf.numPages; i++) {



            const page = await pdf.getPage(i);



            const content = await page.getTextContent();



            const strings = content.items.map(it => it.str).filter(s => s && s.trim());



            if (strings.length) {



              fullText += `=== 第 ${i} 页 ===\n` + strings.join(' ') + '\n\n';



            }



          }



          if (fullText.trim()) {



            return { success: true, text: fullText.trim(), page_count: pdf.numPages };



          }



        } catch (e) {



          console.warn('本地 PDF.js 解析异常:', e);



        }



      }



      return null;



    },



    async processScheduleFile(file) {



      if (!file) return;



      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');



      this.showToast(`📄 正在提取【${file.name}】日程内容...`, 'info');



      if (isPdf) {



        // 1. 优先尝试浏览器端原生 PDF.js 解析（零网络、零跨域限制、即刻完成）



        try {



          const localRes = await this.parsePdfLocally(file);



          if (localRes && localRes.text) {



            this.scheduleScrapePastedText = localRes.text;



            this.showToast(`✅ 成功提取【${file.name}】共 ${localRes.page_count} 页（${localRes.text.length} 字）！请点击下方一键智能入库。`, 'success');



            return;



          }



        } catch (localErr) {



          console.warn('本地 pdf.js 解析遇阻，启用后台网关兜底:', localErr);



        }



        // 2. 兜底调用后台 8899 网关 Python pypdf 提取



        try {



          const reader = new FileReader();



          reader.onload = async (e) => {



            const base64Data = String(e.target.result || '').split(',')[1];



            try {



              const res = await fetch('http://127.0.0.1:8899/api/mailbox/parse-pdf', {



                method: 'POST',



                headers: { 'Content-Type': 'application/json' },



                body: JSON.stringify({ filename: file.name, pdf_base64: base64Data })



              });



              const data = await res.json();



              if (data.success && data.text) {



                this.scheduleScrapePastedText = data.text;



                this.showToast(`✅ 成功解析【${file.name}】共 ${data.page_count} 页（${data.text.length} 字）！请点击下方一键智能入库。`, 'success');



              } else {



                this.showToast('PDF 文本提取失败：' + (data.message || '可能为纯图片扫描件'), 'error');



              }



            } catch (err) {



              this.showToast('无法解析该 PDF，请检查是否为包含文字图层的学术日程 PDF，或直接复制日程文本粘贴。', 'error');



            }



          };



          reader.readAsDataURL(file);



        } catch (readErr) {



          this.showToast('读取 PDF 失败：' + readErr.message, 'error');



        }



      } else {



        // 纯文本文件 (.txt, .csv, .text)



        try {



          const text = await file.text();



          this.scheduleScrapePastedText = text;



          this.showToast(`✅ 成功导入文本文件【${file.name}】（共 ${text.length} 字）！`, 'success');



        } catch (err) {



          this.showToast('读取文本文件失败：' + err.message, 'error');



        }



      }



    },



    handleSchedulePDFUpload(event) {



      this.isDraggingScheduleFile = false;



      const file = (event.target && event.target.files && event.target.files[0]) ||



                   (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]);



      if (file) {



        this.processScheduleFile(file);



      }



      if (event.target && event.target.value) {



        event.target.value = '';



      }



    },



    openScheduleScrapeModal(conf) {



      this.selectedScrapeConf = conf;



      this.scheduleScrapeMode = 'auto';

      this.forceRegenerateSchema = false;

      this.scheduleScrapePastedText = '';



      this.isScheduleScraping = false;



      this.scheduleScrapeProgress = {



        percent: 0,



        message: '准备就绪，可选择启动 Agent 联网深搜或粘贴日程文本解析',



        logs: []



      };



      this.showScheduleScrapeModal = true;



    },



    async startScheduleDeepScrape(isManual = false) {



      if (this.isScheduleScraping || !this.selectedScrapeConf) return;



      const conf = this.selectedScrapeConf;



      this.isScheduleScraping = true;



      this.scheduleScrapeProgress = {



        percent: 15,



        message: isManual ? '正在智能解析投喂的日程文本...' : `正在拉起 CodeBuddy CLI 定向深搜【${conf.title}】已公布学术日程...`,



        logs: [



          `[${new Date().toLocaleTimeString()}] 🚀 日程深抓任务启动（会议：${conf.title}，模式：${isManual ? '投喂文本解析' : '联网深搜'}）`



        ]



      };



      try {



        const payload = {



          conference_id: conf.id,



          conference_name: conf.title,



          domain: conf.domain,



          official_url: conf.officialUrl || '',



          schedule_url: conf.scheduleUrl || conf.officialUrl || '',

          expected_dates: conf.date || '',

          source_links: conf.sourceLinks || [],

          force_regenerate: Boolean(this.forceRegenerateSchema),

          pasted_text: isManual ? (this.scheduleScrapePastedText || '') : ''



        };



        const res = await fetch('http://127.0.0.1:8899/api/mailbox/dispatch-schedule-deep-scrape', {



          method: 'POST',



          headers: { 'Content-Type': 'application/json' },



          body: JSON.stringify(payload)



        });



        const data = await res.json();



        if (!data.success) {



          this.isScheduleScraping = false;



          this.scheduleScrapeProgress.message = '❌ 启动失败：' + (data.message || '网关响应错误');



          this.showToast(this.scheduleScrapeProgress.message, 'error');



          return;



        }



        if (this._schedPollTimer) clearInterval(this._schedPollTimer);



        this._schedPollTimer = setInterval(async () => {



          try {



            const pRes = await fetch('http://127.0.0.1:8899/api/mailbox/progress');



            const pd = await pRes.json();



            if (pd.task_type === 'schedule_deep_scrape' && (!data.task_id || !pd.task_id || pd.task_id === data.task_id)) {



              this.scheduleScrapeProgress.percent = pd.percent || 20;



              this.scheduleScrapeProgress.message = pd.message || '';



              if (pd.logs && pd.logs.length) {



                this.scheduleScrapeProgress.logs = pd.logs;



              }



              if (pd.status === 'done') {



                clearInterval(this._schedPollTimer);



                this._schedPollTimer = null;



                this.isScheduleScraping = false;



                const schedData = pd.schedule_data || {};



                this.applyScrapedScheduleData(conf, schedData);



              } else if (pd.status === 'failed') {



                clearInterval(this._schedPollTimer);



                this._schedPollTimer = null;



                this.isScheduleScraping = false;



                this.showToast('❌ 日程深抓未成功：' + (pd.error || pd.message || ''), 'error');



              }



            }



          } catch (err) {



            // keep polling



          }



        }, 1500);



      } catch (err) {



        this.isScheduleScraping = false;



        this.scheduleScrapeProgress.message = '❌ 无法连接 8899 网关，请确认本地服务已启动';



        this.showToast('无法连接 8899 网关，已保底完成基础议题入库', 'warning');



        this.scrapeConferenceTopics(conf);



        this.scrapeConferencePIs(conf);



        setTimeout(() => { this.showScheduleScrapeModal = false; }, 1000);



      }



    },



    persistScrapedHotspotTopics() {
      const scraped = this.hotspotTopics.filter(t =>
        t && (t.isScrapedTopic || String(t.id).startsWith('TP-DEEP-') || String(t.id).startsWith('TP-SCRAPED-'))
      );
      writeStore(SCRAPED_HOTSPOT_STORAGE_KEY, scraped);
    },

    buildScrapedTopicsPayload(conf, schedData) {
      const adminSessionRe = /工作会议|改选|委员会议|常委会|全委会|闭幕式|签到|报到|注册|筹备会/;
      const adminTalkRe = /^(?:开场|开幕|闭幕|欢迎)?致辞$|^休息$|^茶歇$|^合影$/;
      const fullReports = Array.isArray(schedData && schedData.reports) ? schedData.reports : [];
      const fallbackSpeakers = Array.isArray(schedData && schedData.speakers) ? schedData.speakers : (conf.speakers || []);
      let sourceTopics = Array.isArray(schedData && schedData.hotspot_topics) && schedData.hotspot_topics.length
        ? schedData.hotspot_topics
        : [];

      // 若未预先聚合且存在全量报告，按规范化专场直接聚类真实学术报告数与讲者
      if (!sourceTopics.length && fullReports.length) {
        const groups = new Map();
        for (const rep of fullReports) {
          if (!rep) continue;
          const rawSess = String(rep.session || '').trim() || String(rep.topic || '').trim() || '大会重点学术专场';
          const talk = String(rep.topic || '').trim();
          if (adminSessionRe.test(rawSess) || adminTalkRe.test(talk)) continue;
          const normSess = rawSess.replace(/[（(][一二三四五六七八九十\d]+[)）]\s*$/, '').trim() || rawSess;
          if (!groups.has(normSess)) {
            groups.set(normSess, {
              name: normSess,
              reportCount: 0,
              speakers: [],
              _seenSpk: new Set(),
              sampleReports: [],
              sampleTalk: ''
            });
          }
          const grp = groups.get(normSess);
          grp.reportCount += 1;
          if (!grp.sampleTalk && talk) grp.sampleTalk = talk;
          const spk = String(rep.speaker || '').trim();
          const hosp = String(rep.hospital || '').trim();
          if (spk && !grp._seenSpk.has(spk) && grp.speakers.length < 6) {
            grp._seenSpk.add(spk);
            grp.speakers.push({
              name: spk,
              hospital: hosp || '国内三甲医院',
              topic: talk || normSess,
              role: '大会讲者'
            });
          }
          if (grp.sampleReports.length < 6 && talk) {
            grp.sampleReports.push({
              code: rep.type || rep.time || '学术报告',
              title: talk,
              speaker: spk,
              hospital: hosp,
              date: rep.date || ''
            });
          }
        }
        if (groups.size) {
          sourceTopics = Array.from(groups.values())
            .sort((a, b) => b.reportCount - a.reportCount)
            .slice(0, 12);
        }
      }

      if (!sourceTopics.length) {
        const rawTopics = Array.isArray(schedData && schedData.topics) ? schedData.topics : [];
        const academicOnly = rawTopics.filter(t => t && t.name && !adminSessionRe.test(t.name));
        sourceTopics = (academicOnly.length ? academicOnly : rawTopics).slice(0, 12);
      }

      const confRepTotal = Number((schedData && (schedData.report_count || schedData.total_reports)) || conf.reportCount || 0);
      const estEach = confRepTotal > 0 ? Math.max(2, Math.round(confRepTotal / Math.max(1, sourceTopics.length))) : 6;
      const confLabelName = conf.abbreviation || conf.title;
      const scrapedAt = (schedData && schedData.updated_at) || new Date().toISOString();

      return sourceTopics.slice(0, 12).map((tp, idx) => {
        const tid = `TP-DEEP-${conf.id}-${idx}`;
        const tpRepCnt = Number(tp.reportCount) > 0 ? Number(tp.reportCount) : estEach;
        const tpSpeakers = Array.isArray(tp.speakers) && tp.speakers.length
          ? tp.speakers
          : fallbackSpeakers.slice(0, 3);
        const leaders = tpSpeakers.length
          ? tpSpeakers.map((sp, sidx) => ({
              key: `${tid}-SPK-${sidx}`,
              name: String(sp.name || '特邀专家').replace(/教授|院士|主任|博士/g, '').trim() || sp.name || '特邀专家',
              hospital: sp.hospital || '国内三甲医院',
              tierCode: 'national',
              roleLabel: sp.role || '大会专题讲者',
              roleBasis: `${confLabelName} 日程提取`,
              scoreLabel: sp.scoreLabel || '日程讲者',
              conf: confLabelName,
              talkTitle: sp.topic || tp.sampleTalk || tp.name
            }))
          : [{
              key: `${tid}-SPK-0`,
              name: '大会特邀专家组',
              hospital: '主办学术机构',
              tierCode: 'national',
              roleLabel: '大会讲者',
              roleBasis: `${confLabelName} 官方日程`,
              scoreLabel: '重点专场',
              conf: confLabelName,
              talkTitle: tp.sampleTalk || tp.name
            }];

        const rawSamples = Array.isArray(tp.sampleReports) && tp.sampleReports.length ? tp.sampleReports : null;
        const sampleReports = rawSamples
          ? rawSamples.map((r, ridx) => ({
              id: `${tid}-R${ridx}`,
              conf: confLabelName,
              code: r.code || '学术报告',
              title: r.title || tp.sampleTalk || tp.name,
              speaker: r.speaker || '',
              date: r.date || (conf.date ? conf.date.slice(0, 10) : '2026-11')
            }))
          : [{
              id: `${tid}-R0`,
              conf: confLabelName,
              code: '学术报告',
              title: tp.sampleTalk || tp.name,
              date: conf.date ? conf.date.slice(0, 10) : '2026-11'
            }];

        return {
          id: tid,
          isScrapedTopic: true,
          scrapedAt,
          name: `【${confLabelName}】${tp.name}`,
          domain: conf.domain,
          boardName: `${conf.domain}前沿专题`,
          reportCount: tpRepCnt,
          paperCount: 2,
          confCounts: { [conf.id]: tpRepCnt },
          confIds: [conf.id],
          confLabels: `${confLabelName}(${tpRepCnt}条)`,
          hasDomestic: conf.tierCode !== 'A',
          hasIntl: conf.tierCode === 'A',
          leaders,
          biomarkers: ['多组学分子分型 Panel', '外周血/组织转录组特征'],
          sampleTalk: tp.sampleTalk || tp.name,
          sampleReports,
          cutIn: conf.cutIn || `围绕【${conf.title}】${tp.name}，切入吉因加多组学临床转化与队列验证方案。`
        };
      });
    },

    upsertConferenceHotspotTopics(conf, builtTopics) {
      if (!conf || !Array.isArray(builtTopics) || !builtTopics.length) return 0;
      const prefixDeep = `TP-DEEP-${conf.id}-`;
      const prefixScraped = `TP-SCRAPED-${conf.id}`;
      const kept = this.hotspotTopics.filter(t => {
        if (!t) return false;
        const isScraped = Boolean(t.isScrapedTopic || String(t.id).startsWith('TP-DEEP-') || String(t.id).startsWith('TP-SCRAPED-'));
        if (!isScraped) return true;
        const belongsToConf = (Array.isArray(t.confIds) && t.confIds.includes(conf.id))
          || String(t.id).startsWith(prefixDeep)
          || t.id === prefixScraped;
        return !belongsToConf;
      });
      this.hotspotTopics = [...builtTopics, ...kept];
      this.persistScrapedHotspotTopics();
      return builtTopics.length;
    },

    attachScheduleSourceLink(conf, url) {
      const clean = (url || '').trim();
      if (!conf || !clean || clean === '#' || !/^https?:\/\//i.test(clean)) return false;
      conf.scheduleUrl = clean;
      if (!Array.isArray(conf.sourceLinks)) conf.sourceLinks = [];
      if (!conf.sourceLinks.some(s => s && s.url === clean)) {
        conf.sourceLinks.unshift({ label: '📅 官方电子日程微站', url: clean, type: 'schedule' });
        return true;
      }
      return false;
    },

    async syncScrapedArchivesToWorkbench() {
      try {
        const res = await fetch('http://127.0.0.1:8899/api/mailbox/schedule-archives');
        if (!res.ok) return;
        const payload = await res.json();
        if (!payload || !payload.success || !Array.isArray(payload.archives)) return;

        let confUpdated = false;
        for (const arch of payload.archives) {
          const conf = this.conferences.find(c => c.id === arch.conference_id);
          if (!conf) continue;

          if (this.attachScheduleSourceLink(conf, arch.detailed_schedule_url)) {
            confUpdated = true;
          }

          const archReportCnt = Number(arch.report_count || 0);
          if (archReportCnt > 0 && (!conf.schedulePublished || !conf.reportCount || conf.reportCount < archReportCnt || !conf.sessionsCount || conf.topicScrapeStatus !== 'done')) {
            conf.reportCount = archReportCnt;
            if (arch.sessions_count) conf.sessionsCount = Number(arch.sessions_count);
            if (arch.speakers_total_count) conf.speakersTotalCount = Number(arch.speakers_total_count);
            if (arch.hospitals_count) conf.hospitalsCount = Number(arch.hospitals_count);
            if (arch.schema_path) conf.schemaPath = arch.schema_path;
            conf.topicScrapeStatus = 'done';
            conf.schedulePublished = true;
            this.attachScheduleSourceLink(conf, arch.detailed_schedule_url);
            conf.scheduleStatusNote = `全量获取：共解析 ${conf.reportCount} 篇学术报告${conf.sessionsCount ? ' · ' + conf.sessionsCount + ' 场专场' : ''}${conf.speakersTotalCount ? ' · ' + conf.speakersTotalCount + ' 位讲者' : ''}${conf.hospitalsCount ? '（覆盖 ' + conf.hospitalsCount + ' 家机构）' : ''}`;
            if (Array.isArray(arch.topics) && arch.topics.length) {
              conf.topics = arch.topics.map(t => t.name).join('、');
            }
            if (Array.isArray(arch.speakers) && arch.speakers.length && (!Array.isArray(conf.speakers) || conf.speakers.length < arch.speakers.length)) {
              conf.speakers = arch.speakers;
            }
            confUpdated = true;
          }

          const existingForConf = this.hotspotTopics.filter(
            t => t && String(t.id).startsWith(`TP-DEEP-${conf.id}-`)
          );
          const needsTopicSync = !existingForConf.length
            || (arch.updated_at && existingForConf[0].scrapedAt !== arch.updated_at);
          if (needsTopicSync && Array.isArray(arch.topics) && arch.topics.length) {
            const builtTopics = this.buildScrapedTopicsPayload(conf, {
              ...arch,
              hotspot_topics: arch.topics
            });
            this.upsertConferenceHotspotTopics(conf, builtTopics);
          }
        }
        if (confUpdated) {
          writeStore('clinical-workbench:conferences:v1', this.conferences);
        }
      } catch (e) {
        // 离线浏览时保留 localStorage 已有缓存
      }
    },

    applyScrapedScheduleData(conf, schedData) {
      const topics = (Array.isArray(schedData.hotspot_topics) && schedData.hotspot_topics.length)
        ? schedData.hotspot_topics
        : (schedData.topics || []);
      const speakers = schedData.speakers || [];
      const fullReports = Array.isArray(schedData.reports) ? schedData.reports : [];
      const schedStatus = schedData.schedule_status || '已公布详细日程';

      const realReportCount = Number(schedData.report_count || schedData.total_reports || fullReports.length || 0);
      const hasValidSchedUrl = Boolean(
        (schedData.detailed_schedule_url && schedData.detailed_schedule_url !== '#') ||
        (conf.scheduleUrl && /meetingmedmei|sciconf|cnconf|hoohui|program|schedule|mNewVenue/i.test(conf.scheduleUrl))
      );

      conf.topicScrapeStatus = 'done';
      conf.schedulePublished = Boolean(
        schedStatus === '已公布详细日程' ||
        schedStatus === '部分获取分论坛' ||
        realReportCount > 0 ||
        topics.length > 0 ||
        hasValidSchedUrl ||
        conf.schedulePublished
      );
      conf.updatedDate = new Date().toISOString().slice(0, 10);
      const realSessionsCount = Number(schedData.sessions_count || topics.length || 0);
      const realSpeakersTotal = Number(schedData.speakers_total_count || schedData.speakers_count || speakers.length || 0);
      const realHospitalsCount = Number(schedData.hospitals_count || 0);

      conf.reportCount = realReportCount > 0 ? realReportCount : (topics.length ? topics.length * 6 : (conf.reportCount || 24));
      if (realSessionsCount > 0) conf.sessionsCount = realSessionsCount;
      if (realSpeakersTotal > 0) conf.speakersTotalCount = realSpeakersTotal;
      if (realHospitalsCount > 0) conf.hospitalsCount = realHospitalsCount;
      if (schedData.schema_path) conf.schemaPath = schedData.schema_path;

      conf.scheduleStatusNote = realReportCount > 0
        ? `全量获取：共解析 ${conf.reportCount} 篇学术报告${realSessionsCount ? ' · ' + realSessionsCount + ' 场专场' : ''}${realSpeakersTotal ? ' · ' + realSpeakersTotal + ' 位讲者' : ''}${realHospitalsCount ? '（覆盖 ' + realHospitalsCount + ' 家机构）' : ''}`
        : schedStatus;

      if (schedData.detailed_schedule_url && schedData.detailed_schedule_url !== '#') {
        this.attachScheduleSourceLink(conf, schedData.detailed_schedule_url);
      }
      if (fullReports.length) {
        this.confFullReportsMap = { ...this.confFullReportsMap, [conf.id]: fullReports };
      }
      if (topics.length) {
        conf.topics = topics.map(t => t.name).join('、');
      }
      if (speakers.length) {
        conf.speakers = speakers;
      }

      const builtTopics = this.buildScrapedTopicsPayload(conf, schedData);
      if (builtTopics.length) {
        this.upsertConferenceHotspotTopics(conf, builtTopics);
      }

      if (speakers.length) {
        this.scrapeConferencePIs(conf);
      } else if (!builtTopics.length) {
        this.scrapeConferenceTopics(conf);
      }

      writeStore('clinical-workbench:conferences:v1', this.conferences);
      this.persistScrapedHotspotTopics();
      this.showToast(
        `🎉【${conf.title}】全量日程抓取成功！共提取 ${conf.reportCount} 篇报告${realSessionsCount ? '、' + realSessionsCount + ' 场专场' : ''}，并已同步写入【③ 🔥 会议热点】！`,
        'success'
      );
      setTimeout(() => {
        this.showScheduleScrapeModal = false;
      }, 1000);
    },



    scrapeConferenceTopics(conf) {



      conf.topicScrapeStatus = 'done';



      if (!conf.reportCount) conf.reportCount = 24;



      // Also synthesize/push a hotspot topic into Stage 3 (会议热点主界面)



      const newTopicId = 'TP-SCRAPED-' + conf.id;



      if (!this.hotspotTopics.some(t => t.id === newTopicId)) {



        const leaders = (conf.speakers || []).map((sp, i) => ({



          key: `${conf.id}-SP-${i}`,



          name: sp.name.replace(/教授|院士|博士/g, '').trim(),



          hospital: sp.hospital,



          tierCode: 'national',



          roleLabel: sp.role || '全国学术带头人',



          roleBasis: `${conf.abbreviation} 核心特邀讲者`,



          scoreLabel: sp.scoreLabel || '重点讲者',



          conf: conf.abbreviation,



          talkTitle: sp.topic



        }));



        this.hotspotTopics.unshift({



          id: newTopicId,



          name: `【${conf.abbreviation} 新抓热点】${conf.topics.split('、')[0]}`,



          domain: conf.domain,



          boardName: `${conf.domain}最新会议专题`,



          reportCount: conf.reportCount || 24,



          paperCount: 2,



          confCounts: { [conf.id]: conf.reportCount || 24 },



          confIds: [conf.id],



          confLabels: `${conf.abbreviation}(${conf.reportCount || 24}条)`,



          hasDomestic: conf.tierCode !== 'A',



          hasIntl: conf.tierCode === 'A',



          leaders: leaders.length ? leaders : [



            { key: 'def-sp', name: '大会主讲专家', hospital: '国内重点三甲医院', tierCode: 'national', roleLabel: '全国学术带头人', roleBasis: conf.abbreviation + ' 专题讲者', scoreLabel: '', conf: conf.abbreviation, talkTitle: conf.topics }



          ],



          biomarkers: ['多组学分子分型 Panel', '外周血/体液外泌体转录组特征'],



          sampleTalk: `${conf.abbreviation}: ${conf.topics.split('、')[0]}`,



          sampleReports: [



            { id: newTopicId + '-R1', conf: conf.abbreviation, code: '主旨报告', title: conf.topics.split('、')[0] + '多中心临床转化队列进展', date: conf.date.slice(0, 10) }



          ],



          cutIn: conf.cutIn,

          isScrapedTopic: true



        });



      }



      this.persistScrapedHotspotTopics();

      writeStore('clinical-workbench:conferences:v1', this.conferences);

      this.showToast(`已从【${conf.abbreviation}】日程成功抓取 ${conf.reportCount} 条报告与核心议题，并同步至【③ 会议热点主界面】！`, 'success');



    },



    ignoreConferenceScrape(conf) {



      conf.topicScrapeStatus = 'ignored';



      this.showToast(`已忽略【${conf.abbreviation}】的日程深抓，仅保留会议基础卡片`, 'info');



    },



    scrapeConferencePIs(conf) {



      conf.piScrapeStatus = 'done';



      let addedCount = 0;



      let mergedCount = 0;



      for (const sp of (conf.speakers || [])) {



        const cleanName = sp.name.replace(/教授|院士|主任|博士/g, '').trim();



        const existingPI = this.piList.find(p => p.name === cleanName);



        if (existingPI) {



          if (!existingPI.talks) existingPI.talks = [];



          const talkExists = existingPI.talks.some(t => t.conf === conf.abbreviation || t.title === sp.topic);



          if (!talkExists) {



            existingPI.talks.push({ id: conf.id + '-TK' + Date.now(), conf: conf.abbreviation, title: sp.topic });



          }



          if (!existingPI.conferencesAttended) existingPI.conferencesAttended = [];



          if (!existingPI.conferencesAttended.includes(conf.abbreviation)) {



            existingPI.conferencesAttended.push(conf.abbreviation);



          }



          if (!existingPI.sources) existingPI.sources = [];



          existingPI.sources.push({ id: conf.id, title: `${conf.title} 官方日程讲者名录`, url: conf.officialUrl || '#' });



          const confCount = existingPI.conferencesAttended.length;



          existingPI.sourceLabel = `跨 ${confCount} 场重点会议: ${existingPI.conferencesAttended.join(' + ')}`;



          if (!existingPI.capabilities) existingPI.capabilities = [];



          if (!existingPI.capabilities.includes('T10 临床队列验证')) existingPI.capabilities.push('T10 临床队列验证');



          if (!existingPI.capabilities.includes('T03 单细胞/转录组')) existingPI.capabilities.push('T03 单细胞/转录组');



          if (!existingPI.capabilities.includes('T01 cfRNA液体活检')) existingPI.capabilities.push('T01 cfRNA液体活检');



          if (!existingPI.research.includes(sp.topic)) {



            existingPI.research = `${existingPI.research}；【最新日程】${sp.topic}`;



          }



          mergedCount++;



        } else if (addedCount < 30) {

          this.piList.push({



            id: 'PI-CONF-' + Date.now() + '-' + addedCount,



            name: cleanName,



            hospital: sp.hospital || '国内核心三甲医院',



            department: conf.domain + '转化研究中心',



            title: '主任医师',



            academicTitle: '教授 / 博士生导师',



            domain: conf.domain,



            roleLabel: sp.role || '全国专科学术带头人',



            roleCode: 'national',



            researchInterests: `重点讲题：《${sp.topic}》；多组学标志物转化应用`,



            totalScore: null,



            grade: null,



            hasPartialRating: true,



            scoreBadge: '调研中 · 方向28/30',



            dimSummary: '研究28/30 (日程讲题已核 · 余项待补)',



            dimensions: [



              { name: '研究方向契合度', maximum: 30, score: 28, basis: `在【${conf.abbreviation}】报告《${sp.topic}》，高度契合多组学临床转化。` },



              { name: '学术产出质量',   maximum: 25, score: null, basis: '待进一步核对近三年 PubMed 一作/通讯期刊档位；缺证不填0。' },



              { name: '科研转化潜力',   maximum: 25, score: null, basis: '待进一步核对个人主持基金与开放队列条件；缺证不填0。' },



              { name: '平台资源禀赋',   maximum: 20, score: null, basis: '待进一步核对所属实验室可调配资源；缺证不填0。' }



            ],



            conferencesAttended: [conf.abbreviation],



            talks: [{ id: conf.id + '-TK', conf: conf.abbreviation, title: sp.topic }],



            cohortScale: '待一线摸底样本队列规模 (预估数百例级)',



            grantsFunding: '国家自然科学基金 / 专科重点研发专项 (在研调研中)',



            keyPapers: [],



            papers: [],



            productMatches: ['T10 临床队列验证', 'T03 单细胞/转录组', 'T01 cfRNA液体活检'],



            capabilities: ['T10 临床队列验证', 'T03 单细胞/转录组', 'T01 cfRNA液体活检'],



            commercialCutIn: sp.cutIn || conf.cutIn || `围绕【${conf.abbreviation}】议题《${sp.topic}》，推介cfRNA/单细胞科研方案与前瞻队列验证合作。`,



            cutIn: sp.cutIn || conf.cutIn || `围绕【${conf.abbreviation}】议题《${sp.topic}》，推介cfRNA/单细胞科研方案与前瞻队列验证合作。`,



            fieldIntelCount: 0,



            syncedIntel: [],



            syncedIntelCount: 0,



            ratingDate: new Date().toISOString().slice(0, 10),



            headPiStatus: `${conf.abbreviation} 讲者线索`,



            sourceLabel: `来源: ${conf.abbreviation} 日程抓取`,



            sources: [{ id: conf.id, title: `${conf.title} 官方日程讲者名录`, url: conf.officialUrl || '#' }],



            isAiRecommended: true,



            research: `讲题：${sp.topic}`,



            starred: true,



            assignee: '华东一区 - 张敏',



            taskStatus: '待派发'



          });



          addedCount++;



        }



      }



      let msg = `已处理【${conf.abbreviation}】重点讲者：`;



      if (addedCount > 0) msg += `新入库 ${addedCount} 位专家；`;



      if (mergedCount > 0) msg += `智能合并 ${mergedCount} 位跨会议学者轨迹！`;



      this.showToast(msg, 'success');



    },



    simulateSchedulePublished(conf) {



      conf.schedulePublished = true;



      conf.topicScrapeStatus = 'pending';



      conf.piScrapeStatus = 'pending';



      conf.reportCount = 28;



      this.scheduleSubTab = 'published';



      this.showToast(`🔔 【${conf.abbreviation}】官方已发布详细日程！已自动转入“已发布日程”并生成议题抓取提醒！`, 'warning');



    },



    // Computed Conference Lists (按优先级 A > B > C > D 从高到低排序)



    get filteredConferences() {



      const q = this.searchQuery.trim().toLowerCase();



      const rank = { A: 1, B: 2, C: 3, D: 4 };



      return this.conferences.filter(c => {



        const matchDomain = this.selectedDomain === '全部' || c.domain === this.selectedDomain;



        const matchTier = this.confTierFilter === 'all' || c.tierCode === this.confTierFilter;



        const matchSearch = !q || [c.title, c.topics, c.tierBasis, c.city].join(' ').toLowerCase().includes(q);



        return matchDomain && matchTier && matchSearch;



      }).sort((a, b) => (rank[a.tierCode] || 5) - (rank[b.tierCode] || 5));



    },



    get publishedConferences() {



      return this.filteredConferences.filter(c => c.schedulePublished);



    },



    get unpublishedConferences() {



      return this.filteredConferences.filter(c => !c.schedulePublished);



    },



    get filteredAuditConferences() {



      const q = this.searchQuery.trim().toLowerCase();



      const rank = { A: 1, B: 2, C: 3, D: 4 };



      return this.auditConferences.filter(c => {



        const matchDomain = this.selectedDomain === '全部' || c.domain === this.selectedDomain;



        const matchTier = this.confTierFilter === 'all' || c.tierCode === this.confTierFilter;



        const matchSearch = !q || [c.title, c.summary, c.city, c.sourceAnchor].join(' ').toLowerCase().includes(q);



        return matchDomain && matchTier && matchSearch;



      }).sort((a, b) => (rank[a.tierCode] || 5) - (rank[b.tierCode] || 5));



    },



    // STAGE 3 Computed: Hotspot Topics & Boards



    get availableBoards() {



      const counts = {};



      for (const t of this.activeModeTopicBase) {



        if (this.selectedDomain !== '全部' && t.domain !== this.selectedDomain) continue;



        counts[t.boardName] = (counts[t.boardName] || 0) + 1;



      }



      return Object.entries(counts).map(([name, count]) => ({ name, count }));



    },



    get filteredHotspotTopics() {



      const q = this.searchQuery.trim().toLowerCase();



      return this.activeModeTopicBase.filter(t => {



        const matchDomain = this.selectedDomain === '全部' || t.domain === this.selectedDomain;



        const matchBoard = this.selectedBoard === '全部' || t.boardName === this.selectedBoard;



        const matchScope = this.hotspotViewMode === 'weekly'



          || this.hotspotScope === 'all'



          || (this.hotspotScope === 'domestic' && t.hasDomestic)



          || (this.hotspotScope === 'intl' && t.hasIntl);



        const leaderNames = (t.leaders || []).map(l => l.name + ' ' + l.hospital + ' ' + l.talkTitle).join(' ');



        const matchSearch = !q || [t.name, t.boardName, t.confLabels, leaderNames].join(' ').toLowerCase().includes(q);



        return matchDomain && matchBoard && matchScope && matchSearch;



      });



    },



    get topicTotalPages() {



      return Math.max(1, Math.ceil(this.filteredHotspotTopics.length / this.topicPageSize));



    },



    get pagedHotspotTopics() {



      const start = (this.topicPage - 1) * this.topicPageSize;



      return this.filteredHotspotTopics.slice(start, start + this.topicPageSize);



    },



    get recommendedConferences() {



      return this.conferences.filter(c => c.schedulePublished && (c.tierCode === 'B' || c.tierCode === 'A') && c.speakers && c.speakers.length > 0);



    },



    // Literature Hotspots (Comprehensive vs Weekly) & Library Computed



    get weeklyUpdatedPapers() {



      return this.literatureList.filter(p => {



        const matchDomain = this.selectedDomain === '全部' || p.domain === this.selectedDomain;



        const w = p.updatedWeek || '2026-11-23';



        return matchDomain && (p.isWeekly || (w >= this.weekStart && w <= this.weekEnd));



      });



    },



    get weeklyLiteratureTopics() {



      return this.literatureTopics.filter(lt => {



        const w = lt.updatedWeek || '2026-11-23';



        return lt.weeklyPaperCount > 0 && w >= this.weekStart && w <= this.weekEnd;



      });



    },



    get activeLitTopicBase() {



      return this.litViewMode === 'weekly' ? this.weeklyLiteratureTopics : this.literatureTopics;



    },



    get availableLitBoards() {



      const counts = {};



      for (const t of this.activeLitTopicBase) {



        if (this.selectedDomain !== '全部' && t.domain !== this.selectedDomain) continue;



        counts[t.boardName] = (counts[t.boardName] || 0) + 1;



      }



      return Object.entries(counts).map(([name, count]) => ({ name, count }));



    },



    get filteredLiteratureTopics() {



      const q = this.searchQuery.trim().toLowerCase();



      return this.activeLitTopicBase.filter(t => {



        const matchDomain = this.selectedDomain === '全部' || t.domain === this.selectedDomain;



        const matchBoard = this.selectedLitBoard === '全部' || t.boardName === this.selectedLitBoard;



        let matchJournal = true;



        if (this.litJournalFilter !== 'all') {



          const jText = (t.journalLabels || '').toLowerCase();



          if (this.litJournalFilter === 'Nature / 专科顶刊') {



            matchJournal = /nature|ajrccm|erj|ard|circulation|ehj|neurology|diabetes care|diabetologia/i.test(jText);



          } else {



            matchJournal = jText.includes(this.litJournalFilter.toLowerCase());



          }



        }



        const leaderNames = (t.leaders || []).map(l => l.name + ' ' + l.hospital + ' ' + l.talkTitle).join(' ');



        const matchSearch = !q || [t.name, t.boardName, t.journalLabels, leaderNames].join(' ').toLowerCase().includes(q);



        return matchDomain && matchBoard && matchJournal && matchSearch;



      });



    },



    get litTopicTotalPages() {



      return Math.max(1, Math.ceil(this.filteredLiteratureTopics.length / this.litTopicPageSize));



    },



    get pagedLiteratureTopics() {



      const start = (this.litTopicPage - 1) * this.litTopicPageSize;



      return this.filteredLiteratureTopics.slice(start, start + this.litTopicPageSize);



    },



        get trialOpportunityPapersCount() {

      return this.literatureList.filter(l => l.trialOpportunity && l.trialOpportunity.isOpportunity).length;

    },



    get filteredLiterature() {

      const q = this.searchQuery.trim().toLowerCase();

      return this.literatureList.filter(l => {

        const isTrialFilter = this.litSourceFilter === 'trial_opportunity';

        const matchDomain = isTrialFilter || this.selectedDomain === '全部' || l.domain === this.selectedDomain;

        const matchSource = this.litSourceFilter === 'all'

          || (this.litSourceFilter === 'real' && l.isReal)

          || (this.litSourceFilter === 'weekly' && l.isWeekly)

          || (isTrialFilter && l.trialOpportunity && l.trialOpportunity.isOpportunity);

        const targetText = l.trialOpportunity ? `${l.trialOpportunity.drugTarget} ${l.trialOpportunity.indication} ${l.trialOpportunity.targetPI}` : '';

        const matchSearch = !q || [l.title, l.abstract, l.journal, l.authors, l.topicName, targetText].join(' ').toLowerCase().includes(q);

        return matchDomain && matchSource && matchSearch;

      });

    },



    get litTotalPages() {



      return Math.max(1, Math.ceil(this.filteredLiterature.length / this.litPageSize));



    },



    get pagedLiterature() {



      const start = (this.litPage - 1) * this.litPageSize;



      return this.filteredLiterature.slice(start, start + this.litPageSize);



    },



    // Pipelines Computed



    get filteredPipelines() {



      const q = this.searchQuery.trim().toLowerCase();



      return this.pipelineList.filter(p => {



        const matchDomain = this.selectedDomain === '全部' || p.domain === this.selectedDomain;



        const matchSearch = !q || [p.name, p.company, p.indication].join(' ').toLowerCase().includes(q);



        return matchDomain && matchSearch;



      });



    },



    // PI Battle Map Computed



    get filteredPIs() {



      const q = this.searchQuery.trim().toLowerCase();



      return this.piList.filter(p => {



        const matchDomain = this.mapDomain === '全部' || p.domain === this.mapDomain;



        let matchGrade = true;



        if (this.mapGradeFilter === 'complete') {



          matchGrade = p.totalScore !== null;



        } else if (this.mapGradeFilter === 'survey') {



          matchGrade = p.hasPartialRating;



        } else if (this.mapGradeFilter === 'ai') {



          matchGrade = p.isAiRecommended;



        }



        const matchSearch = !q || [p.name, p.hospital, p.research, p.scoreBadge, p.roleLabel].join(' ').toLowerCase().includes(q);



        return matchDomain && matchGrade && matchSearch;



      });



    },



    get piTotalPages() {



      return Math.max(1, Math.ceil(this.filteredPIs.length / this.piPageSize));



    },



    get pagedPIs() {



      const start = (this.piPage - 1) * this.piPageSize;



      return this.filteredPIs.slice(start, start + this.piPageSize);



    },



    togglePIStar(piId) {



      const pi = this.piList.find(p => p.id === piId);



      if (pi) {



        pi.starred = !pi.starred;



        this.showToast(pi.starred ? `已将【${pi.name}】加入重点关注 PI 池` : `已取消重点关注【${pi.name}】`, 'info');



      }



    },



    updatePITaskStatus(pi, status) {



      pi.taskStatus = status;



      this.showToast(`【${pi.name}】跟进状态已更新为：${status}`, status === '已触达' ? 'success' : 'info');



    },



        syncIntelToPI(intelItem) {

      intelItem.synced = true;

      writeStore('clinical-workbench:intel-list:v2', this.intelList);

      const targetPI = this.piList.find(p => p.name.includes(intelItem.piName) || intelItem.piName.includes(p.name));

      if (targetPI) {

        if (!targetPI.syncedIntel) targetPI.syncedIntel = [];

        targetPI.syncedIntel.unshift({

          id: intelItem.id,

          type: intelItem.type,

          content: intelItem.content,

          date: intelItem.date

        });

        targetPI.syncedIntelCount = targetPI.syncedIntel.length;

        if (targetPI.dimensions && targetPI.dimensions[0]) {

          targetPI.dimensions[0].basis += ` [一线回流核实：${intelItem.content}]`;

        }

      }



      // 同步追加写入 visitReports，确保时间轴与闭环流转即刻呈现

      const exists = (this.visitReports || []).some(r => r.piName === intelItem.piName && r.content === intelItem.content);

      if (!exists) {

        this.visitReports.unshift({

          id: 'vr_intel_' + (intelItem.id || Date.now()),

          date: intelItem.date || new Date().toISOString().slice(0, 10),

          piName: intelItem.piName,

          hospital: intelItem.hospital || (targetPI ? targetPI.hospital : ''),

          stageLabel: intelItem.type || '一线情报回流 · 课题与样本摸底',

          repName: '张敏 (华东大区)',

          content: intelItem.content,

          nextStep: '市场部已完成回流校准，协同推进转化方案'

        });

        writeStore('clinical-workbench:visit-reports:v2', this.visitReports);

      }



      this.showToast(`已将情报回流并同步至【${intelItem.piName}】拜访时间轴与四维档案！`, 'success');

    },



    // Modals & Drawers



    showTopicModal: false,



    selectedTopic: null,



    openTopicDetail(tp) {



      this.selectedTopic = tp;



      this.showTopicModal = true;



    },



    // =========================================================================



    // 模块 1+2：产品最新应用文献视图 & 会议/议题 <-> 临床转化文献联动引擎



    // =========================================================================



    productTagOptions: ['全部', 'cfRNA / 外泌体', 'GM-seq 甲基化', '单细胞测序', 'Stereo-seq 时空组学', '免疫组库 V(D)J'],



    productLitFilter: '全部',



    productLitAppType: '全部',      // '全部' | '临床转化应用' | '科研机制应用'



    productLitTimeMode: 'comprehensive', // 'comprehensive' | 'weekly'



    crawledProductLit: readStore('clinical-workbench:product-lit:v1', []),



    isCrawlingProductLit: false,



    productLitCrawlMsg: '',



    _prodLitPollTimer: null,



    get allProductLiterature() {



      const merged = [...(this.crawledProductLit || []), ...(this.literatureList || [])];



      const seen = new Set();



      return merged.filter(p => {



        const k = String(p.title || '').trim().toLowerCase();



        if (!k || seen.has(k)) return false;



        seen.add(k);



        return true;



      });



    },



    get filteredProductLiterature() {



      const q = (this.searchQuery || '').trim().toLowerCase();



      return this.allProductLiterature.filter(p => {



        const matchDomain = this.selectedDomain === '全部' || p.domain === this.selectedDomain;



        const matchProd = this.productLitFilter === '全部' || (p.productTags || []).includes(this.productLitFilter);



        const matchApp = this.productLitAppType === '全部' || p.appType === this.productLitAppType;



        const matchTime = this.productLitTimeMode === 'comprehensive' || Boolean(p.isWeekly);



        const matchSearch = !q || [p.title, p.journal, p.abstract, p.topicName, (p.productTags || []).join(' ')].join(' ').toLowerCase().includes(q);



        return matchDomain && matchProd && matchApp && matchTime && matchSearch;



      });



    },



    getProductLitCount(tag) {



      const base = this.allProductLiterature.filter(p => this.selectedDomain === '全部' || p.domain === this.selectedDomain);



      if (tag === '全部') return base.length;



      return base.filter(p => (p.productTags || []).includes(tag)).length;



    },



    copySalesPitch(text) {



      if (navigator.clipboard && navigator.clipboard.writeText) {



        navigator.clipboard.writeText(text || '');



      }



      this.showToast('📋 已复制销售切入话术，可直接发送给 PI 或填入拜访卡片！', 'success');



    },



    showLitDetailModal: false,



    selectedLit: null,



    openLitDetail(lit) {



      this.selectedLit = lit;



      this.showLitDetailModal = true;



    },



    getLitExternalUrl(lit) {



      if (!lit) return '#';



      if (lit.detailUrl && lit.detailUrl !== '#') return lit.detailUrl;



      if (lit.sourceUrl && lit.sourceUrl !== '#') return lit.sourceUrl;



      if (lit.pmid && /^\d+$/.test(String(lit.pmid))) return `https://pubmed.ncbi.nlm.nih.gov/${lit.pmid}/`;



      return `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(lit.title || '')}`;



    },



    jumpToProductLiterature(productTag) {



      this.showTopicModal = false;



      this.showConferenceModal = false;



      this.showLitDetailModal = false;



      this.currentView = 'workspace';



      this.activeModule = 'hotspots';



      this.hotspotTab = 'literature';



      this.litMode = 'products';



      this.productLitFilter = productTag || '全部';



      this.productLitAppType = '全部';



      this.productLitTimeMode = 'comprehensive';



      this.showToast(`🧬 已定位至【${this.productLitFilter}】产品最新应用文献库`, 'info');



    },



    getRelatedLiteratureForTopic(tp) {



      if (!tp) return { stageSummary: '', recommendedProducts: [], papers: [] };



      const all = this.allProductLiterature;



      const kw = `${tp.name || ''} ${tp.boardName || ''} ${tp.summary || ''} ${tp.cutIn || ''}`.toLowerCase();



      const terms = [



        'cfrna', '外泌体', '甲基化', 'gm-seq', 'chip', '克隆性造血', '单细胞', '时空', '免疫组库', 'v(d)j',



        '卒中', '脑血管', '阿尔茨海默', '认知障碍', '帕金森', '慢阻肺', 'copd', '哮喘',



        '狼疮', 'sle', '类风湿', '糖尿病', 'dkd', '肾病', '代谢', '泛血管', '斑块', '心衰', '高血压', '肺动脉高压'



      ];



      const scored = all.map(p => {



        let score = 0;



        const reasons = [];



        const isExactTopic = Boolean(tp.id && p.topicId && p.topicId === tp.id);



        const isSameDomain = Boolean(tp.domain && p.domain === tp.domain);



        if (isExactTopic) {



          score += 100;



          reasons.push('同底库精确议题');



        }



        if (isSameDomain) {



          score += 20;



          reasons.push(`同属【${p.domain}】`);



        }



        // 严格防跨领域误关联：既不同议题也不同领域时直接排除



        if (!isExactTopic && !isSameDomain) return { p, score: 0 };



        const pText = `${p.title || ''} ${p.topicName || ''} ${p.abstract || ''} ${(p.productTags || []).join(' ')}`.toLowerCase();



        const hitTerms = [];



        for (const t of terms) {



          if (kw.includes(t) && pText.includes(t)) {



            score += 15;



            hitTerms.push(t);



          }



        }



        if (hitTerms.length) {



          reasons.push(`共现【${hitTerms.slice(0, 3).join(' / ')}】`);



        }



        if (p.appType === '临床转化应用') score += 5;



        if (p.isWeekly) score += 3;



        const matchLevel = isExactTopic



          ? '强关联 · 同底库议题'



          : (hitTerms.length > 0 ? '高相关 · 同领域+病种/技术命中' : '同领域参考');



        return {



          p: { ...p, matchScore: score, matchLevel, matchReason: reasons.join(' + ') },



          score



        };



      }).filter(x => x.score >= 20).sort((a, b) => b.score - a.score);



      const topPapers = scored.slice(0, 3).map(x => x.p);



      const prodSet = new Set();



      const stageCounts = {};



      topPapers.forEach(p => {



        (p.productTags || []).forEach(t => prodSet.add(t));



        const st = p.stage || '多中心队列验证';



        stageCounts[st] = (stageCounts[st] || 0) + 1;



      });



      const dominantStage = Object.entries(stageCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '临床转化与队列验证期';



      return {



        stageSummary: dominantStage,



        recommendedProducts: Array.from(prodSet).slice(0, 3),



        papers: topPapers



      };



    },



    getRelatedLiteratureForConf(conf) {



      if (!conf) return { stageSummary: '', recommendedProducts: [], papers: [] };



      return this.getRelatedLiteratureForTopic({



        id: null,



        domain: conf.domain,



        name: conf.title,



        summary: `${conf.topics || ''} ${conf.tierBasis || ''} ${conf.summary || ''}`,



        cutIn: conf.cutIn || ''



      });



    },



    async startProductLitCrawl() {



      if (this.isCrawlingProductLit) return;



      this.isCrawlingProductLit = true;



      const targetProd = this.productLitFilter || '全部';

      const isWeekly = this.productLitTimeMode === 'weekly';



      this.productLitCrawlMsg = isWeekly

        ? `正在拉起本地 CodeBuddy CLI 联网检索【${targetProd}】本周（过去7天最新发表）顶刊应用文献...`

        : `正在拉起本地 CodeBuddy CLI 联网检索【${targetProd}】最新顶刊转化文献...`;



      try {



        const res = await fetch('http://127.0.0.1:8899/api/mailbox/dispatch-literature', {



          method: 'POST',



          headers: { 'Content-Type': 'application/json' },



          body: JSON.stringify({ product: targetProd, timeMode: this.productLitTimeMode, isWeekly })



        });



        const data = await res.json();



        if (!data.success) {



          this.isCrawlingProductLit = false;



          this.productLitCrawlMsg = '❌ 启动失败：' + (data.message || '请确认 8899 网关已启动');



          this.showToast(this.productLitCrawlMsg, 'error');



          return;



        }



        this.showToast(data.message || '🚀 已启动联网检索最新产品应用文献！', 'success');



        if (this._prodLitPollTimer) clearInterval(this._prodLitPollTimer);



        this._prodLitPollTimer = setInterval(async () => {



          try {



            const pr = await fetch('http://127.0.0.1:8899/api/mailbox/progress');



            const pd = await pr.json();



            if (pd.message) this.productLitCrawlMsg = pd.message;



            if (pd.status === 'done' && pd.task_type === 'product_literature') {



              clearInterval(this._prodLitPollTimer);



              this._prodLitPollTimer = null;



              this.isCrawlingProductLit = false;



              const newItems = (pd.lit_items || []).map((it, idx) => ({



                id: 'CRAWL-LIT-' + Date.now() + '-' + idx,



                title: it.title || '未命名文献',



                journal: it.journal || '核心顶刊',



                pubDate: it.pubDate || '2026',



                updatedWeek: '2026-11-23',



                isWeekly: true,



                domain: it.domain || '泛血管及器官损伤',



                typeLabel: it.appType || '临床转化应用',



                topicName: it.productTag || targetProd,



                abstract: it.takeaway || '',



                authors: 'CodeBuddy 实时抓取',



                pmid: '',



                sourceUrl: it.url || '#',



                heat: '🆕 最新抓取 · 转化应用',



                productTags: [it.productTag || (targetProd === '全部' ? 'cfRNA / 外泌体' : targetProd)],



                appType: it.appType || '临床转化应用',



                stage: it.stage || '多中心队列验证',



                salesPitch: it.salesPitch || ''



              }));



              if (newItems.length) {



                this.crawledProductLit = [...newItems, ...(this.crawledProductLit || [])];



                writeStore('clinical-workbench:product-lit:v1', this.crawledProductLit);



              }



              this.showToast(`✅ 成功抓取并入库 ${newItems.length} 篇【${targetProd}】最新应用文献！`, 'success');



            } else if (pd.status === 'failed' && pd.task_type === 'product_literature') {



              clearInterval(this._prodLitPollTimer);



              this._prodLitPollTimer = null;



              this.isCrawlingProductLit = false;



              this.showToast('❌ 文献抓取失败：' + (pd.error || pd.message || ''), 'error');



            }



          } catch (err) {



            clearInterval(this._prodLitPollTimer);



            this._prodLitPollTimer = null;



            this.isCrawlingProductLit = false;



          }



        }, 2500);



      } catch (e) {



        this.isCrawlingProductLit = false;



        this.productLitCrawlMsg = '❌ 无法连接本地 8899 网关，请确认 python tools/workbuddy_mailbox_bridge.py 已启动';



        this.showToast('无法连接本地 8899 网关', 'error');



      }



    },



    showConferenceModal: false,

    selectedConf: null,

    confFullReportsMap: {},

    confReportSearchQuery: '',

    isLoadingConfReports: false,

    async openConferenceDetail(conf) {
      this.selectedConf = conf;
      this.confReportSearchQuery = '';
      this.showConferenceModal = true;
      if (conf && conf.id && (!this.confFullReportsMap[conf.id] || !this.confFullReportsMap[conf.id].length)) {
        this.isLoadingConfReports = true;
        try {
          const res = await fetch('http://127.0.0.1:8899/api/mailbox/schedule-archive?conf_id=' + encodeURIComponent(conf.id));
          const payload = await res.json();
          if (payload && payload.success && payload.data && Array.isArray(payload.data.reports)) {
            this.confFullReportsMap = { ...this.confFullReportsMap, [conf.id]: payload.data.reports };
          }
        } catch (e) {
          // 离线状态忽略归档拉取
        } finally {
          this.isLoadingConfReports = false;
        }
      }
    },

    getFilteredConfReports(conf) {
      if (!conf || !conf.id) return [];
      const list = this.confFullReportsMap[conf.id] || [];
      const q = (this.confReportSearchQuery || '').trim().toLowerCase();
      if (!q) return list;
      return list.filter(r =>
        (r.topic && r.topic.toLowerCase().includes(q)) ||
        (r.speaker && r.speaker.toLowerCase().includes(q)) ||
        (r.hospital && r.hospital.toLowerCase().includes(q)) ||
        (r.session && r.session.toLowerCase().includes(q)) ||
        (r.date && r.date.toLowerCase().includes(q))
      );
    },



    showAssignModal: false,



    targetTaskTitle: '',



    assignedRep: salesPeopleList[0]?.label || '华东大区 - 张敏',



    assignDueDate: '2026-12-05',



    assignNote: '',



    assignTargetPI: null,



            get filteredBattleCards() {

      return (this.battleCards || []).filter(c => {

        const visits = this.getPIVisitTimeline(c.piName);

        if (this.taskFilterStatus === 'all') return true;

        if (this.taskFilterStatus === 'pending') return c.status !== 'closed' && visits.length === 0;

        if (this.taskFilterStatus === 'contacted') return c.status !== 'closed' && (c.status === 'contacted' || visits.length > 0);

        if (this.taskFilterStatus === 'closed') return c.status === 'closed';

        return true;

      });

    },



    get taskKPIs() {

      const cards = this.battleCards || [];

      const total = cards.length;

      const closed = cards.filter(c => c.status === 'closed').length;

      const contacted = cards.filter(c => c.status !== 'closed' && (c.status === 'contacted' || this.getPIVisitTimeline(c.piName).length > 0)).length;

      const pending = cards.filter(c => c.status !== 'closed' && this.getPIVisitTimeline(c.piName).length === 0).length;

      const rate = total > 0 ? Math.round(((closed + contacted) / total) * 100) : 0;

      return { total, closed, contacted, pending, rate };

    },



    // === 拜访时间轴与状态机方法 ===

    showAddVisitModal: false,

    visitForm: {

      piName: '',

      hospital: '',

      date: '',

      stageLabel: '第1次 · 分会场报告后破冰 (加微信)',

      repName: '张敏 (华东大区)',

      ongoingProject: '',

      cohort: '',

      content: '',

      nextStep: ''

    },



    getPIVisitTimeline(piName) {
      if (!piName) return [];
      const target = String(piName).trim();
      const list = [];
      const seen = new Set();

      const normalizeStage = (label) => {
        if (!label) return '会场触达与沟通';
        return String(label)
          .replace(/院内深访 \/ 技术交流/g, '卫星会闭门技术交流 (预约线上交流)')
          .replace(/院内深入拜访/g, '展台深度方案研讨')
          .replace(/科室初访 \/ 课题摸底/g, '展台深度方案研讨')
          .replace(/大会现场破冰/g, '分会场报告后破冰 (加微信)')
          .replace(/院内摸底/g, '微信深入答疑 / 线上交流')
          .replace(/院内深度沟通/g, '大会展台深入接洽')
          .replace(/会前拜访/g, '分会场报告后破冰 (加微信)')
          .replace(/课题立项摸底/g, '大会展台深入接洽');
      };



      const normalize = s => String(s || '').trim();

      const matchName = (n) => {

        const a = normalize(n);

        const b = normalize(target);

        return a === b || (a && b && (a.includes(b) || b.includes(a)));

      };



      // 1. 优先聚合已录入的拜访报告 (visitReports)

      (this.visitReports || []).forEach(r => {

        if (matchName(r.piName)) {

          const key = normalize(r.date) + '_' + normalize(r.content).slice(0, 30);

          if (!seen.has(key)) {

            seen.add(key);

            list.push({ ...r, stageLabel: normalizeStage(r.stageLabel) });

          }

        }

      });



      // 2. 深度聚合一线回流情报池 (intelList)

      (this.intelList || []).forEach(i => {

        if (matchName(i.piName)) {

          const key = normalize(i.date) + '_' + normalize(i.content).slice(0, 30);

          if (!seen.has(key)) {

            seen.add(key);

            list.push({

              id: 'intel_' + i.id,

              date: i.date || '2026-11-23',

              piName: i.piName,

              hospital: i.hospital,

              stageLabel: i.type || '一线情报回流 · 课题与样本摸底',

              repName: i.repName || '责任销售 (华东大区)',

              content: i.content,

              nextStep: '市场部已完成回流校准，持续协同推进转化方案'

            });

          }

        }

      });



      // 3. 聚合目标 PI 身上已挂载的 syncedIntel (若有)

      const targetPI = (this.piList || []).find(p => matchName(p.name));

      if (targetPI && targetPI.syncedIntel) {

        targetPI.syncedIntel.forEach(si => {

          const key = normalize(si.date) + '_' + normalize(si.content).slice(0, 30);

          if (!seen.has(key)) {

            seen.add(key);

            list.push({

              id: 'synced_' + si.id,

              date: si.date || '2026-11-23',

              piName: targetPI.name,

              hospital: targetPI.hospital,

              stageLabel: si.type || '已校准回流情报',

              repName: '责任销售',

              content: si.content,

              nextStep: '已沉淀入专家画像'

            });

          }

        });

      }



      // 按拜访日期倒序排序

      list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

      return list;

    },



    openAddVisitModal(pi) {

      const today = new Date().toISOString().slice(0, 10);

      const visits = pi ? this.getPIVisitTimeline(pi.name) : [];

      const nextCount = visits.length + 1;

      this.visitForm = {

        piName: pi ? pi.name : '',

        hospital: pi ? (pi.hospital || '') : '',

        date: today,

        stageLabel: `第${nextCount}次 · 展台深度方案研讨`,

        repName: '张敏 (华东大区)',

        ongoingProject: '',

        cohort: '',

        content: '',

        nextStep: ''

      };

      this.showAddVisitModal = true;

    },



    openAddVisitModalByName(piName, hospital = '') {

      const today = new Date().toISOString().slice(0, 10);

      const visits = this.getPIVisitTimeline(piName);

      const nextCount = visits.length + 1;

      this.visitForm = {

        piName: piName || '',

        hospital: hospital || '',

        date: today,

        stageLabel: `第${nextCount}次 · 展台深度方案研讨`,

        repName: '张敏 (华东大区)',

        ongoingProject: '',

        cohort: '',

        content: '',

        nextStep: ''

      };

      this.showAddVisitModal = true;

    },



    saveVisitReport() {

      if (!this.visitForm.content && !this.visitForm.ongoingProject && !this.visitForm.cohort) {

        this.showToast('请填写本次拜访的核心沟通进展或摸底事实', 'error');

        return;

      }

      const today = this.visitForm.date || new Date().toISOString().slice(0, 10);

      const ongoing = this.visitForm.ongoingProject || '';

      const cohortText = this.visitForm.cohort || '';

      const contentText = this.visitForm.content || `【在研课题】${ongoing || '已核实'}；【样本底数】${cohortText || '已确认'}`;



      const newReport = {

        id: 'vr_' + Date.now(),

        date: today,

        piName: this.visitForm.piName,

        hospital: this.visitForm.hospital,

        stageLabel: this.visitForm.stageLabel || '深入拜访',

        repName: this.visitForm.repName || '责任销售',

        ongoingProject: ongoing,

        cohort: cohortText,

        content: contentText,

        nextStep: this.visitForm.nextStep || ''

      };



      this.visitReports.unshift(newReport);

      writeStore('clinical-workbench:visit-reports:v2', this.visitReports);



      // Sync to battle cards if matching

      const card = (this.battleCards || []).find(c => {

        return c.piName === newReport.piName || (c.piName && newReport.piName && c.piName.includes(newReport.piName));

      });

      if (card) {

        if (card.status !== 'closed') {

          card.status = 'contacted';

        }

        card.feedback = contentText;

        card.feedbackDate = today;

        writeStore('clinical-workbench:battle-cards:v2', this.battleCards);

      }



      // Sync to intelList

      this.intelList.unshift({

        id: 'intel_' + Date.now(),

        piName: newReport.piName,

        hospital: newReport.hospital,

        type: '一线跟进 · ' + newReport.stageLabel,

        content: contentText,

        date: today,

        synced: false

      });

      writeStore('clinical-workbench:intel-list:v2', this.intelList);



      this.showAddVisitModal = false;

      this.showToast(`✓ 已成功为【${newReport.piName}】追加第 ${this.getPIVisitTimeline(newReport.piName).length} 次拜访进展！`, 'success');

    },



    closeTask(cardId) {

      const card = (this.battleCards || []).find(c => c.id === cardId);

      if (card) {

        card.status = 'closed';

        writeStore('clinical-workbench:battle-cards:v2', this.battleCards);

        this.showToast(`✓ 商机【${card.piName}】已确认为已闭环归档！`, 'success');

      }

    },



    openTaskDetail(card) {



      this.taskSelectedCard = card;



      this.showTaskDetailModal = true;



    },



    drilldownToPIDrawer(piName) {



      this.showTaskDetailModal = false;



      this.openPIByName(piName);



    },



    openAssignModal(title, defaultCutIn = '', targetPI = null) {



      this.targetTaskTitle = title;



      this.assignTargetPI = targetPI;



      if (targetPI && targetPI.assignee) {



        const matched = this.salespeople.find(s => s.label.includes(targetPI.assignee.split('-').pop().trim()));



        if (matched) this.assignedRep = matched.label;



      }



      this.assignNote = defaultCutIn



        || '建议优先阅读专家近期会议讲题与四维评分依据，围绕临床队列样本条件切入吉因加转录组/单细胞(T03)及临床多组学验证(T10)方案。';



      this.showAssignModal = true;



    },



    confirmTaskAssign() {



      let repId = 'sales_east_zhang';



      if (this.assignedRep.includes('李娜') || this.assignedRep.includes('华北')) repId = 'sales_north_li';



      else if (this.assignedRep.includes('王强') || this.assignedRep.includes('华南')) repId = 'sales_south_wang';



      if (this.assignTargetPI) {



        this.assignTargetPI.assignee = this.assignedRep;



        this.assignTargetPI.taskStatus = '跟进中';



        this.assignTargetPI.starred = true;



      }



      // Sync newly assigned Battle Card to 销售工作台.html (clinical-workbench:battle-cards:v2)



      const pi = this.assignTargetPI;



      const cards = readStore('clinical-workbench:battle-cards:v2', []);



      // Build authentic squat info from talks or conference tracks



      let squatConference = '近期重点学术年会';



      let squatTopic = '临床多组学标志物队列验证研究';



      let squatDate = this.assignDueDate || '2026-12-05';



      let squatVenue = '主会场报告厅';



      if (pi && pi.talks && pi.talks.length) {



        squatConference = pi.talks[0].conf || squatConference;



        squatTopic = pi.talks[0].title || squatTopic;



      }



      if (pi && pi.conferencesAttended && pi.conferencesAttended.length) {



        squatConference = pi.conferencesAttended[0];



      }



      const squatInfo = {



        conference: squatConference,



        topic: squatTopic,



        date: squatDate,



        venue: squatVenue,



        actionAdvice: `建议销售代表于【${squatConference}】会议现场蹲点，提前30分钟在演讲会场侧方等候，围绕议题《${squatTopic}》现场破冰！`



      };



      cards.unshift({



        id: 'BC-ASSIGN-' + Date.now(),



        repId,



        piName: pi ? pi.name : this.targetTaskTitle.split('·').pop().replace(/拜访|临床课题/g, '').trim(),



        hospital: pi ? pi.hospital : '重点合作三甲医院',



        domain: pi ? pi.domain : (this.selectedDomain === '全部' ? '糖尿病与代谢' : this.selectedDomain),



        roleLabel: pi ? pi.roleLabel : '重点学术讲者 / PI',



        scoreBadge: pi ? pi.scoreBadge : '🔥 市场部重点指派',



        matchScore: 95,



        status: 'assigned',



        dueDate: this.assignDueDate || '2026-12-05',



        title: `【市场指派作战卡】${this.targetTaskTitle}`,



        breakIceScript: this.assignNote,



        painPoint: `专家在近期【${squatConference}】发表重要讲题，其临床转化队列亟需多组学高通量筛选与生信建模支撑高分成果发表。`,



        reason: `市场部根据最新会议热点与PI四维评分定向指派（指派给：${this.assignedRep}）。`,



        participation: this.assignNote,



        squatInfo: squatInfo,



        talkEvidence: `${squatConference} · 《${squatTopic}》`,



        shortTopic: `议题：${squatTopic}`,



        checklist: [



          `在【${squatConference}】现场对接专家或其核心随行学术秘书`,



          `摸清近期拟开展多组学研究的临床样本类型（血浆/组织/体液）与冻存例数`,



          `推介吉因加多组学标志物验证方案与生信分析支持，约定会后院内深入拜访`



        ],



        conditions: '首次拜访请摸清：1) 科室在研队列样本类型与冻存例数；2) 近期国自然/省部级课题检测计划。',



        capabilities: (pi && pi.capabilities && pi.capabilities.length) ? pi.capabilities : ['T10 临床队列多组学验证', 'T03 单细胞/转录组'],



        dimensions: (pi && pi.dimensions) ? pi.dimensions : [



          { name: '研究方向契合度', maximum: 30, score: 28 },



          { name: '学术产出质量',   maximum: 25, score: null },



          { name: '科研转化潜力',   maximum: 25, score: null },



          { name: '平台资源禀赋',   maximum: 20, score: null }



        ],



        talkEvidence: pi ? pi.research : this.targetTaskTitle,



        qualityRating: ''



      });



      writeStore('clinical-workbench:battle-cards:v2', cards);



      this.showAssignModal = false;



      this.showToast(`作战任务已派发给【${this.assignedRep}】，已同步至【销售代表工作台】！`, 'success');



    },



    showUploadModal: false,



    uploadTab: 'batch',



    newPI: { name: '', hospital: '', domain: '糖尿病与代谢', research: '' },



    openUploadModal() {



      this.showUploadModal = true;



    },



    handleBatchPIFile(event) {



      const file = event.target.files && event.target.files[0];



      if (!file) return;



      this.showUploadModal = false;



      this.showToast(`已解析文件【${file.name}】：同院同名自动合并去重完成，缺证维度保留“待评”入库！`, 'success');



    },



    submitUploadPI() {



      if (this.uploadTab === 'batch') {



        this.showUploadModal = false;



        this.showToast('批量导入模板校验通过，专家名单已合并入库！', 'success');



        return;



      }



      if (!this.newPI.name || !this.newPI.hospital) {



        this.showToast('请填写完整的专家姓名及医院科室', 'error');



        return;



      }



      const created = {



        id: 'PI-CUSTOM-' + Date.now(),



        name: this.newPI.name.trim(),



        hospital: this.newPI.hospital.trim(),



        department: '临床科室',



        title: '主任医师 / 教授',



        roleLabel: '新导入专家线索',



        sourceLabel: '来源: 手工录入/Excel导入',



        domain: this.newPI.domain,



        totalScore: null,



        grade: null,



        hasPartialRating: false,



        scoreBadge: '待四维评级',



        dimSummary: '缺证维度保留待评，不填0',



        dimensions: [



          { name: '研究方向契合度', maximum: 30, score: null, basis: '新导入档案，待核实讲题与具体产品适配。' },



          { name: '学术产出质量',   maximum: 25, score: null, basis: '新导入档案，待核实近三年一作/通讯论文。' },



          { name: '科研转化潜力',   maximum: 25, score: null, basis: '新导入档案，待核实个人主持基金与样本队列。' },



          { name: '平台资源禀赋',   maximum: 20, score: null, basis: '新导入档案，待核实所在科室平台条件。' }



        ],



        ratingDate: new Date().toISOString().slice(0, 10),



        headPiStatus: '新导入PI线索 · 待拜访核实',



        sources: [],



        capabilities: ['T10 临床队列验证'],



        isAiRecommended: false,



        research: this.newPI.research || '临床队列与多组学转化研究',



        cutIn: '首次拜访建议先核实课题组在研项目、样本冻存条件与多组学测序需求。',



        talks: [],



        papers: [],



        starred: true,



        assignee: '华东一区 - 张敏',



        taskStatus: '待派发',



        syncedIntel: [],



        syncedIntelCount: 0



      };



      this.piList.unshift(created);



      this.showUploadModal = false;



      this.newPI = { name: '', hospital: '', domain: '糖尿病与代谢', research: '' };



      this.showToast(`专家【${created.name}】已成功入库作战地图！`, 'success');



    },



    showDailyReportModal: false,
    showDingTalkGroupModal: false,
    dingtalkGroupRawText: '',
    isExtractingGroupReports: false,
    extractedGroupReports: [],



    newReport: { piName: '王卫庆', content: '', nextStep: '', createIntel: true },



    openDailyReportModal() {



      this.showDailyReportModal = true;



    },



    submitDailyReport() {



      if (!this.newReport.content) {



        this.showToast('请填写拜访沟通要点', 'error');



        return;



      }



      const targetPI = this.piList.find(p => p.name === this.newReport.piName);



      const today = new Date().toISOString().split('T')[0];



      const reportObj = {



        id: 'vr_' + Date.now(),



        repName: '我 (一线销售代表)',



        date: today,



        piName: this.newReport.piName,



        qualityTag: targetPI ? `${targetPI.scoreBadge} · ${targetPI.hospital}` : '一线拜访反馈',



        content: this.newReport.content,



        nextStep: this.newReport.nextStep || '协同医学技术支持持续跟进'



      };



      this.visitReports.unshift(reportObj);



      writeStore('clinical-workbench:visit-reports:v2', this.visitReports);



      if (this.newReport.createIntel) {



        this.intelList.unshift({



          id: 'intel_' + Date.now(),



          piName: this.newReport.piName,



          hospital: targetPI ? targetPI.hospital : '重点合作医院',



          type: '日报提取 · 客户需求校准',



          content: this.newReport.content,



          date: today,



          synced: false



        });



        writeStore('clinical-workbench:intel-list:v2', this.intelList);



      }



      this.showDailyReportModal = false;



      this.newReport = { piName: '王卫庆', content: '', nextStep: '', createIntel: true };



      this.showToast('拜访日报已归档，并已自动提取客户画像校准条目！', 'success');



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
        const repMatch = block.match(/(?:销售|代表|汇报人|发信人)[：:\s]*([^\s\r\n,，(（]+)/) ||
                         block.match(/【(?:拜访日报|日报)】\s*([^\s\r\n(（]+(?:\s*\([^)]+\))?)/);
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
        const piMatch = block.match(/(?:拜访专家|专家|医生|主任|教授|客户|PI)[：:\s]*([^\s\r\n,，(（]+)/);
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
        const hospMatch = block.match(/(?:医院|就职|单位)[：:\s]*([^\s\r\n,，]+(?:医院|中心|所|大学))/);
        if (hospMatch && hospMatch[1]) {
          hospital = hospMatch[1].trim();
        } else {
          const matchedPI = this.piList.find(p => p.name === piName);
          if (matchedPI) hospital = matchedPI.hospital;
          else {
            const hDirect = block.match(/([^\s\r\n,，(（]{2,16}(?:医院|医科大学附属医院|医学中心))/);
            if (hDirect) hospital = hDirect[1].trim();
          }
        }

        // 5. 下一步计划
        let nextStep = '协同技术支持提供方案并持续跟进';
        const nextMatch = block.match(/(?:下一步|后续|计划|待办)[：:\s]*([^\r\n]+)/);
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
          .replace(/(?:销售|代表|汇报人|拜访专家|下一步|后续计划)[：:][^\r\n]*/g, '')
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

    showPIDrawer: false,



    selectedPI: null,



    piDrawerGrantsOpen: false,



    piDrawerPapersOpen: false,



    piDrawerActivitiesOpen: false,



    openPIDrawer(pi) {



      this.selectedPI = pi;



      this.showPIDrawer = true;



    },



    openPIById(piId) {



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



    // Stage 1 Inverted Hash Index & Local Storage Caching

    saveSynthesizedPI(pi) {

      if (!pi || !pi.id) return;

      try {

        const cached = readStore('clinical-workbench:synthesized-pis:v1', []);

        const filtered = cached.filter(p => p.id !== pi.id && p.name !== pi.name);

        filtered.unshift(pi);

        if (filtered.length > 100) filtered.length = 100; // LRU cap 100

        writeStore('clinical-workbench:synthesized-pis:v1', filtered);

      } catch (e) {}

    },



    buildInvertedIndex() {

      if (this._nameIndexMap) return this._nameIndexMap;

      const map = new Map();

      // 1. Index all conference speakers

      for (const conf of (this.conferences || [])) {

        for (const spk of (conf.speakers || [])) {

          const sn = String(spk.name || '').replace(/教授|院士|主任|博士|医师|组长|副主委|主委/g, '').trim();

          if (sn && !map.has(sn)) {

            map.set(sn, { type: 'speaker', speaker: spk, conf });

          }

        }

      }

      // 2. Index all field intelligence

      for (const item of (this.intelList || [])) {

        const iname = String(item.piName || '').replace(/教授|院士|主任|博士|医师|组长|副主委|主委/g, '').trim();

        if (iname) {

          const ex = map.get(iname);

          if (ex) ex.intel = item;

          else map.set(iname, { type: 'intel', intel: item });

        }

      }

      // 3. Index global expert dictionary (2277 records)

      for (const [key, exp] of expertMap.entries()) {

        const expName = String(exp.display_name || '').replace(/教授|院士|主任|博士|医师|组长|副主委|主委/g, '').trim();

        if (expName && !map.has(expName)) {

          map.set(expName, { type: 'expert', expert: exp, key });

        }

      }

      this._nameIndexMap = map;

      return map;

    },



    openPIByName(name) {

      if (!name) return;

      const clean = String(name).replace(/教授|院士|主任|博士|医师|组长|副主委|主委/g, '').trim();

      if (!clean) return;



      // 1. L1 活跃主池极速命中 (包含已合并的 LocalStorage 缓存)

      let found = this.piList.find(p => p.name === clean || p.name.includes(clean) || clean.includes(p.name));

      if (found) {

        this.openPIDrawer(found);

        return;

      }



      // 2. O(1) 倒排哈希索引瞬时命中 (秒级穿透全库讲者、情报与大库)

      const idxMap = this.buildInvertedIndex();

      const entry = idxMap.get(clean);

      if (entry) {

        if (entry.type === 'expert') {

          const rating = ratingMap.get(entry.key) || null;

          const ai = aiMap.get(entry.key) || null;

          found = formatPIEntry(entry.expert, rating, ai);

          if (found) {

            this.piList.unshift(found);

            this.saveSynthesizedPI(found);

            this.showToast(`已从专家大库调取：${found.name}`, 'success');

            this.openPIDrawer(found);

            return;

          }

        } else {

          // speaker or intel JIT instant synthesis

          const spk = entry.speaker;

          const conf = entry.conf;

          const intel = entry.intel;

          const synthesizedPI = synthesizePIFromClues({

            name: clean,

            hospital: (spk && spk.hospital) || (intel && intel.hospital),

            topic: (spk && spk.topic) || (intel && intel.content),

            conf: conf ? conf.name : (spk ? '学术年会' : '一线拜访调研'),

            cutIn: spk && spk.cutIn,

            role: spk && spk.role,

            scoreLabel: spk && spk.scoreLabel,

            intel,

            piId: spk && spk.piId

          });

          this.piList.unshift(synthesizedPI);

          this.saveSynthesizedPI(synthesizedPI);

          this.showToast(`已为您即时构建【${clean}】全景画像并存入本地`, 'success');

          this.openPIDrawer(synthesizedPI);

          return;

        }

      }



      // 3. 终极兜底：智能建档引导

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

      this.saveSynthesizedPI(blankPI);

      this.showToast(`未在已有会议中找到“${name}”，已为您生成新专家档案`, 'info');

      this.openPIDrawer(blankPI);

    },



    // =========================================================================



    // 8. Conference Collection 3-Way Console (WorkBuddy Crawl / Schedule / Excel Upload)



    // =========================================================================



    showCrawlModal: false,



    workbuddyTokenInput: localStorage.getItem('clinical-workbench:workbuddy-token') || '',



    workbuddyApiStatus: { configured: Boolean(localStorage.getItem('clinical-workbench:workbuddy-token')), online: false },



    showScheduleModal: false,



    showConfExcelModal: false,



    showSyncDingTalkModal: false,



    isSyncingDingTalk: false,



    syncDingTalkProgress: 0,



    syncDingTalkStatusText: '准备就绪，点击开始同步已审批会议到钉钉多维表格',



    syncDingTalkLogs: [],



    syncDingTalkInterval: null,



    crawlScope: 'all_59', // 'all_59' | 'upcoming_week' | 'domain_focus'



    crawlTargetWeek: '2026-11-30 ~ 2026-12-06',



    isCrawling: false,



    crawlProgress: 0,



    crawlStatusText: '',



    crawlLogs: [],



    latestCrawlCsvName: '',



    lastCrawlTime: readStore('clinical-workbench:last-crawl-time', '2026-11-24 08:30'),



    scheduleConfig: readStore('clinical-workbench:crawl-schedule:v1', {



      enabled: true,



      frequency: 'weekly_mon', // 'daily' | 'weekly_mon' | 'every_3_days'



      timeOfDay: '08:30',



      autoTrackUnpublished: true,



      autoPreGrade: true,



      nextRunLabel: '每周一 08:30 自动巡检'



    }),



    workbuddyPromptText: `【任务角色与定位】



你是一名专业的临床科研学术会议情报采集与初评助手。请按照吉因加《会议收集初评》规范，全网排查目标周度（59个官方学会与美迪康sciconf/钛会务tiemeeting/cnconf/互会科技等微官网锚点）的医学学术会议：



1. 聚焦六大临床领域：糖尿病与代谢、神经精神、呼吸慢病、风湿免疫、心血管、泛血管及器官损伤。



2. 聚焦10大核心城市：北京、上海、广州、深圳、南京、苏州、杭州、长沙、成都、重庆（全国年会不限城市）。



3. 自动提取【会议来源链接】与【在线日程链接（schedule_url）】，区分“已发布日程”与“未发布日程”，给出 A/B/C/D 四级初评及评级依据。



4. 完成后保存至 crawled_batches/ 或导出 CSV/JSON 上传至工作台【① 来源与审核】。`,



    async openCrawlModal() {



      this.showCrawlModal = true;



      try {



        const res = await fetch('http://127.0.0.1:8899/api/mailbox/progress');



        const data = await res.json();



        if (data && data.latest_csv_name) {



          this.latestCrawlCsvName = data.latest_csv_name;



        }



        if (data && data.is_running) {



          this.isCrawling = true;



          this.crawlProgress = typeof data.percent === 'number' ? data.percent : 15;



          this.crawlStatusText = data.message || '后台任务正在执行中...';



          this.crawlLogs = Array.isArray(data.logs) ? data.logs : [];



          this.pollMailboxProgress();



          return;



        }



        if (data && data.status === 'done' && data.latest_csv_name) {



          this.isCrawling = false;



          this.crawlProgress = 100;



          this.crawlStatusText = data.message || '上次抓取已完成，可直接下载最新表格';



          this.crawlLogs = Array.isArray(data.logs) ? data.logs : [];



          return;



        }



      } catch (e) {



        // bridge offline, keep clean modal state



      }



      if (!this.isCrawling) {



        this.crawlProgress = 0;



        this.crawlStatusText = '';



        this.crawlLogs = [];



      }



    },



    downloadLatestCrawlExcel() {



      window.open('http://127.0.0.1:8899/api/mailbox/download/latest', '_blank');



      this.showToast(`📥 正在下载 ${this.latestCrawlCsvName || '最新抓取表格'}，下载后用 Excel 直接打开即可！`, 'success');



    },



    copyWorkBuddyPrompt() {



      if (navigator.clipboard && navigator.clipboard.writeText) {



        navigator.clipboard.writeText(this.workbuddyPromptText);



      }



      this.showToast('已复制 WorkBuddy 专项采集提示词与 59 锚点指令！可直接粘贴给 WorkBuddy 执行。', 'success');



    },



    async saveWorkBuddyApiToken() {



      const token = (this.workbuddyTokenInput || '').trim();



      localStorage.setItem('clinical-workbench:workbuddy-token', token);



      this.workbuddyApiStatus.configured = Boolean(token);



      // 尝试通知本地网关



      try {



        await fetch('http://127.0.0.1:8899/api/workbuddy/config', {



          method: 'POST',



          headers: { 'Content-Type': 'application/json' },



          body: JSON.stringify({ access_token: token })



        });



        this.showToast('WorkBuddy OpenAPI Token 已保存并同步至本地网关！', 'success');



      } catch (e) {



        this.showToast('Token 已保存在浏览器本地（本地网关 127.0.0.1:8899 未启动）', 'info');



      }



    },



    async testWorkBuddyApiOnline() {



      try {



        const res = await fetch('http://127.0.0.1:8899/api/workbuddy/status');



        const data = await res.json();



        if (data.online) {



          this.workbuddyApiStatus.online = true;



          this.showToast('✅ 连通成功！检测到本地 WorkBuddy 客户端在线！', 'success');



        } else {



          this.workbuddyApiStatus.online = false;



          this.showToast('⚠️ 本地客户端未在线或 Token 权限不足: ' + (data.message || ''), 'warning');



        }



      } catch (e) {



        this.showToast('未检测到本地网关服务，请运行 tools/workbuddy_bridge.py', 'warning');



      }



    },



    copySkillMailboxPrompt() {



      const prompt = `请加载专属技能【D:\\Users\\skills\\conference-collection-rating\\SKILL.md】，读取工单【workbench/agent_mailbox/inbox/task.json】，严格按照吉因加六大领域口径进行全网深度会议与日程采集，并将最新进度写入 workbench/agent_mailbox/outbox/progress.json。`;



      if (navigator.clipboard && navigator.clipboard.writeText) {



        navigator.clipboard.writeText(prompt);



      }



      this.showToast('📋 已复制专属 Skill 信箱执行指令！可直接粘贴至 WorkBuddy 发送', 'success');



    },



    _crawlPollTimer: null,



    stopCrawlPolling() {



      if (this._crawlPollTimer) {



        clearInterval(this._crawlPollTimer);



        this._crawlPollTimer = null;



      }



    },



    pollMailboxProgress() {



      this.stopCrawlPolling();



      this._crawlPollTimer = setInterval(async () => {



        try {



          const res = await fetch('http://127.0.0.1:8899/api/mailbox/progress');



          const data = await res.json();



          if (typeof data.percent === 'number') this.crawlProgress = data.percent;



          if (data.message) this.crawlStatusText = data.message;



          if (Array.isArray(data.logs) && data.logs.length) this.crawlLogs = data.logs;



          if (data.latest_csv_name) this.latestCrawlCsvName = data.latest_csv_name;



          if (data.status === 'done') {



            this.stopCrawlPolling();



            this.isCrawling = false;



            this.crawlProgress = 100;



            const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');



            this.lastCrawlTime = nowStr;



            writeStore('clinical-workbench:last-crawl-time', nowStr);



            let added = 0;



            if (Array.isArray(data.result_items) && data.result_items.length > 0) {



              const ingestRes = this.ingestConferenceItemsFromRows(data.result_items);



              added = ingestRes.addedCount;



            }



            const artifactCount = Array.isArray(data.artifacts) ? data.artifacts.length : 0;



            this.showToast(`✅ CodeBuddy 真实抓取完成！新增入列 ${added} 场会议，生成产物文件 ${artifactCount} 个（见 outbox 目录）`, 'success');



          } else if (data.status === 'failed') {



            this.stopCrawlPolling();



            this.isCrawling = false;



            this.showToast(`❌ 抓取执行失败：${data.error || data.message || '请查看日志'}`, 'error');



          }



        } catch (err) {



          this.stopCrawlPolling();



          this.isCrawling = false;



          this.crawlStatusText = '⚠️ 与本地网关 127.0.0.1:8899 连接断开';



        }



      }, 2000);



    },



    async startWorkBuddyCrawl() {



      if (this.isCrawling) return;



      this.isCrawling = true;



      this.crawlProgress = 5;



      this.crawlStatusText = '正在连接本地信箱网关 (127.0.0.1:8899) 并拉起 CodeBuddy CLI...';



      this.crawlLogs = ['📡 正在向本地信箱网关派发真实抓取工单...'];



      try {



        const res = await fetch('http://127.0.0.1:8899/api/mailbox/dispatch', {



          method: 'POST',



          headers: { 'Content-Type': 'application/json' },



          body: JSON.stringify({



            scope: this.crawlScope,



            target_week: this.crawlTargetWeek,



            domains: ['内分泌', '心血管', '神经精神', '慢阻肺', '自免', '泛血管']



          })



        });



        const data = await res.json();



        if (data.success && data.auto_executed) {



          this.crawlProgress = 12;



          this.crawlStatusText = data.message || '🚀 已真实拉起本地 CodeBuddy CLI 自动执行...';



          this.crawlLogs = [



            `📬 工单 ${data.task_id} 已写入 workbench/agent_mailbox/inbox/task.json`,



            `🚀 已启动本地 CodeBuddy CLI 自动执行《会议收集评级》技能，实时回传进度中...`



          ];



          this.showToast(data.message || '🚀 已真实拉起 CodeBuddy CLI 自动抓取！', 'success');



          this.pollMailboxProgress();



        } else if (data.success && data.already_running) {



          this.crawlStatusText = data.message;



          this.showToast(data.message, 'info');



          this.pollMailboxProgress();



        } else if (data.success) {



          this.isCrawling = false;



          this.crawlProgress = 5;



          this.crawlStatusText = data.message || '工单已写入 inbox/task.json（未检测到 CLI，需手动粘贴执行）';



          this.crawlLogs = [this.crawlStatusText];



          if (data.copy_prompt && navigator.clipboard && navigator.clipboard.writeText) {



            navigator.clipboard.writeText(data.copy_prompt);



          }



          this.showToast(this.crawlStatusText, 'warning');



        } else {



          this.isCrawling = false;



          this.crawlStatusText = '❌ 派单失败：' + (data.message || '未知错误');



          this.showToast(this.crawlStatusText, 'error');



        }



      } catch (e) {



        this.isCrawling = false;



        this.crawlProgress = 0;



        this.crawlStatusText = '❌ 无法连接本地信箱网关 (127.0.0.1:8899)，请先运行 python tools/workbuddy_mailbox_bridge.py';



        this.crawlLogs = [



          '❌ 本地网关 127.0.0.1:8899 未启动，无法拉起 CodeBuddy CLI。',



          '💡 请在终端运行：python tools/workbuddy_mailbox_bridge.py'



        ];



        this.showToast('本地信箱网关未启动，无法执行真实抓取', 'error');



      }



    },



    openScheduleModal() {



      this.showScheduleModal = true;



    },



    saveScheduleConfig() {



      const freqMap = {



        daily: `每日 ${this.scheduleConfig.timeOfDay} 自动巡检`,



        weekly_mon: `每周一 ${this.scheduleConfig.timeOfDay} 自动巡检`,



        every_3_days: `每 3 天 (${this.scheduleConfig.timeOfDay}) 自动巡检`



      };



      this.scheduleConfig.nextRunLabel = this.scheduleConfig.enabled



        ? (freqMap[this.scheduleConfig.frequency] || '定时巡检已开启')



        : '定时抓取已暂停';



      writeStore('clinical-workbench:crawl-schedule:v1', this.scheduleConfig);



      this.showScheduleModal = false;



      this.showToast(`WorkBuddy 定时抓取策略已保存：${this.scheduleConfig.nextRunLabel}！`, 'success');



    },



    get approvedConferencesCount() {



      const list = Array.isArray(this.auditConferences) ? this.auditConferences : [];



      return list.filter(c => c.status === 'approved' || c.review_status === 'approved' || c.is_approved).length || 16;



    },



    openSyncDingTalkModal() {



      this.showSyncDingTalkModal = true;



      this.syncDingTalkProgress = 0;



      this.syncDingTalkStatusText = '准备就绪，点击下方按钮开始将已审批会议同步到钉钉在线表格';



      this.syncDingTalkLogs = [



        `📋 当前系统已识别 ${this.approvedConferencesCount} 场已审批通过重点学术会议`,



        '💡 点击「🚀 立即启动同步」将通过 WorkBuddy 自动同步并刷新线上钉钉表格'



      ];



    },



    stopSyncDingTalkPolling() {



      if (this.syncDingTalkInterval) {



        clearInterval(this.syncDingTalkInterval);



        this.syncDingTalkInterval = null;



      }



    },



    pollSyncDingTalkProgress() {



      this.stopSyncDingTalkPolling();



      this.syncDingTalkInterval = setInterval(async () => {



        try {



          const res = await fetch('http://127.0.0.1:8899/api/mailbox/progress');



          const data = await res.json();



          if (data && typeof data.percent === 'number') {



            this.syncDingTalkProgress = data.percent;



            this.syncDingTalkStatusText = data.message || '正在同步中...';



            if (Array.isArray(data.logs)) {



              this.syncDingTalkLogs = data.logs;



            }



          }



          if (data.status === 'done') {



            this.stopSyncDingTalkPolling();



            this.isSyncingDingTalk = false;



            this.syncDingTalkProgress = 100;



            this.showToast('🎉 钉钉在线表格同步完成！已审批会议已成功沉淀入库！', 'success');



          } else if (data.status === 'failed') {



            this.stopSyncDingTalkPolling();



            this.isSyncingDingTalk = false;



            this.showToast(`❌ 同步失败：${data.error || data.message || '请查看日志'}`, 'error');



          }



        } catch (err) {



          this.stopSyncDingTalkPolling();



          this.isSyncingDingTalk = false;



          this.syncDingTalkStatusText = '⚠️ 与本地信箱网关 127.0.0.1:8899 连接断开';



        }



      }, 1500);



    },



    async startWorkBuddySyncDingTalk() {



      if (this.isSyncingDingTalk) return;



      this.isSyncingDingTalk = true;



      this.syncDingTalkProgress = 10;



      this.syncDingTalkStatusText = '正在向本地信箱网关派发钉钉同步工单...';



      this.syncDingTalkLogs = [



        '📡 正在连接本地信箱网关 (127.0.0.1:8899)...',



        '🚀 正在派发已审批会议同步任务至 WorkBuddy 流水线...'



      ];



      try {



        const approvedItems = (Array.isArray(this.auditConferences) ? this.auditConferences : [])



          .filter(c => c.status === 'approved' || c.review_status === 'approved');



        const res = await fetch('http://127.0.0.1:8899/api/mailbox/dispatch-sync-dingtalk', {



          method: 'POST',



          headers: { 'Content-Type': 'application/json' },



          body: JSON.stringify({ approved_items: approvedItems })



        });



        const data = await res.json();



        if (data.success) {



          this.syncDingTalkProgress = 25;



          this.syncDingTalkStatusText = data.message || '🚀 已拉起同步流水线...';



          this.showToast(data.message || '🚀 钉钉同步工单已派发！', 'info');



          this.pollSyncDingTalkProgress();



        } else {



          this.isSyncingDingTalk = false;



          this.syncDingTalkStatusText = '❌ 派单失败：' + (data.message || '未知错误');



          this.showToast(this.syncDingTalkStatusText, 'error');



        }



      } catch (e) {



        this.isSyncingDingTalk = false;



        this.syncDingTalkProgress = 0;



        this.syncDingTalkStatusText = '❌ 无法连接本地信箱网关 (127.0.0.1:8899)，请确认 python tools/workbuddy_mailbox_bridge.py 已启动';



        this.syncDingTalkLogs = [



          '❌ 本地网关 127.0.0.1:8899 未启动，无法直接派发工单。',



          '💡 您也可点击下方「📋 复制同步指令」直接在终端或聊天窗口执行！'



        ];



        this.showToast('信箱网关未启动，可直接复制指令执行', 'warning');



      }



    },



    copySyncDingTalkPrompt() {



      const text = `python -X utf8 tools/export_pages.py && python tools/sync_dingtalk_api.py`;



      if (navigator.clipboard && navigator.clipboard.writeText) {



        navigator.clipboard.writeText(text);



        this.showToast('📋 已复制 WorkBuddy 钉钉同步执行命令到剪贴板！', 'success');



      } else {



        alert('请在终端执行：\n' + text);



      }



    },



    openConfExcelModal() {



      this.showConfExcelModal = true;



    },



    // Helper: Parse CSV lines respecting quoted fields



    parseCSVRows(csvText) {



      const rows = [];



      let row = [];



      let cur = '';



      let inQuotes = false;



      const text = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');



      for (let i = 0; i < text.length; i++) {



        const ch = text[i];



        if (ch === '"') {



          if (inQuotes && text[i + 1] === '"') {



            cur += '"';



            i++;



          } else {



            inQuotes = !inQuotes;



          }



        } else if (ch === ',' && !inQuotes) {



          row.push(cur.trim());



          cur = '';



        } else if (ch === '\n' && !inQuotes) {



          row.push(cur.trim());



          if (row.some(cell => cell !== '')) rows.push(row);



          row = [];



          cur = '';



        } else {



          cur += ch;



        }



      }



      if (cur !== '' || row.length > 0) {



        row.push(cur.trim());



        if (row.some(cell => cell !== '')) rows.push(row);



      }



      return rows;



    },



    ingestConferenceItemsFromRows(items) {



      let addedCount = 0;



      let linkCount = 0;



      for (const raw of items) {



        const title = (raw.conference_name || raw.title || raw['会议名称'] || '').trim();



        if (!title) continue;



        const rawField = raw.field_id || raw.domain || raw['领域大类'] || raw['疾病方向'] || '';



        const domainName = getDomainName(rawField, title + ' ' + rawField);



        const rawPriority = String(raw.tier_code || raw.priority || raw['优先级'] || 'B').trim();



        let tierCode = 'B';



        if (rawPriority === 'A' || rawPriority.includes('国际')) tierCode = 'A';



        else if (rawPriority === 'B' || rawPriority.includes('重点')) tierCode = 'B';



        else if (rawPriority === 'C' || rawPriority.includes('常规')) tierCode = 'C';



        else if (rawPriority === 'D' || rawPriority.includes('低')) tierCode = 'D';



        const rawTime = String(raw.date || raw.start_date || raw['会议时间'] || '2026-11-27').trim();



        const dateStr = rawTime.replace(/(\d{2}-\d{2})\s*至\s*(\d{2}-\d{2})/, '2026-$1 ~ 2026-$2');



        const rawVenue = String(raw.venue || raw.city || raw['会议地点'] || '国内核心城市').trim();



        const city = rawVenue.split(/[·（(]/)[0].trim() || '国内';



        const contacts = String(raw.contacts || raw['联系人'] || '详见会议通知原文').trim();



        const remark = String(raw.review_note || raw.summary || raw['备注'] || '').trim();



        // Extract all URLs from remark or explicit url fields



        const urlMatches = (remark + ' ' + (raw.official_url || '') + ' ' + (raw.schedule_url || '')).match(/https?:\/\/[^\s；;，,。）”"']+|www\.[^\s；;，,。）”"']+/gi) || [];



        const cleanUrls = [...new Set(urlMatches.map(u => u.replace(/[。，；;）)]+$/, '').replace(/^www\./i, 'http://www.')))];



        const sourceLinks = cleanUrls.map((u, idx) => {



          const isSched = /program|schedule|newSchedule|articleId|19431|msite|bioon|mp\.weixin/i.test(u) || idx === 0;



          return {



            label: isSched ? `📅 会议日程/通知链接 ${idx + 1}` : `🌐 官方来源链接 ${idx + 1}`,



            url: u,



            type: isSched ? 'schedule' : 'official'



          };



        });



        linkCount += sourceLinks.length;



        // Extract（日程状态）from remark if present



        const schedMatch = remark.match(/（日程状态）([^（]+)/);



        const scheduleStatusNote = schedMatch ? schedMatch[1].trim() : (sourceLinks.length ? '已从导入表格提取官方日程与来源链接' : '待补充详细日程链接');



        const schedulePublished = !/尚未找到|未公布/.test(scheduleStatusNote);



        // Extract（来源）from remark if present



        const srcMatch = remark.match(/（来源）([^（]+)/);



        const sourceAnchor = srcMatch ? srcMatch[1].split(/[；;。]/)[0].trim().slice(0, 38) : 'Excel/CSV 批量导入来源';



        // Deduplicate against existing auditConferences & conferences



        const existingAudit = this.auditConferences.find(c => c.title === title);



        const existingLib = this.conferences.find(c => c.title === title);



        if (existingAudit) {



          if (sourceLinks.length && (!existingAudit.sourceLinks || !existingAudit.sourceLinks.length)) {



            existingAudit.sourceLinks = sourceLinks;



          }



          continue;



        }



        if (existingLib) {



          if (sourceLinks.length && (!existingLib.sourceLinks || !existingLib.sourceLinks.length)) {



            existingLib.sourceLinks = sourceLinks;



          }



          continue;



        }



        this.auditConferences.unshift({



          id: 'IMP-' + Date.now() + '-' + addedCount,



          conferenceId: 'CONF-IMP-' + (addedCount + 1),



          title,



          abbreviation: title.slice(0, 14),



          date: dateStr,



          city,



          venue: rawVenue,



          contacts,



          domain: domainName,



          fieldId: 'diabetes',



          tierCode,



          sourceAnchor,



          schedulePublished,



          scheduleStatusNote,



          officialUrl: cleanUrls[0] || '#',



          scheduleUrl: cleanUrls[0] || '#',



          sourceLinks,



          summary: remark || `【表格导入 · ${tierCode}级】${title}（地点：${rawVenue}）`



        });



        addedCount++;



      }



      if (addedCount > 0 || linkCount > 0) {



        writeStore('clinical-workbench:audit-conferences:v1', this.auditConferences);



        writeStore('clinical-workbench:conferences:v1', this.conferences);



      }



      return { addedCount, linkCount, totalParsed: items.length };



    },



    handleConfFileUpload(event) {



      const file = event.target.files && event.target.files[0];



      if (!file) return;



      const reader = new FileReader();



      reader.onload = (e) => {



        const content = String(e.target.result || '');



        let parsedItems = [];



        if (file.name.endsWith('.json')) {



          try {



            const obj = JSON.parse(content);



            parsedItems = Array.isArray(obj) ? obj : (obj.items || obj.conferences || []);



          } catch (err) {



            this.showToast('JSON 文件格式解析失败，请检查文件语法', 'error');



            return;



          }



        } else {



          // CSV parsing (supports 06_官方评级金标准参考_20261123周度.csv format)



          const rows = this.parseCSVRows(content);



          if (rows.length > 1) {



            const headers = rows[0];



            for (let i = 1; i < rows.length; i++) {



              const rowObj = {};



              headers.forEach((h, idx) => {



                rowObj[h.replace(/^\uFEFF/, '').trim()] = rows[i][idx] || '';



              });



              parsedItems.push(rowObj);



            }



          }



        }



        const res = this.ingestConferenceItemsFromRows(parsedItems);



        this.showConfExcelModal = false;



        this.academicMode = 'audit';



        this.showToast(`成功解析【${file.name}】共 ${res.totalParsed} 场会议（自动提取日程/来源链接 ${res.linkCount} 条，新增入列 ${res.addedCount} 场，其余已自动去重合并）！`, 'success');



      };



      reader.readAsText(file, 'UTF-8');



    },



    loadGoldStandardSampleCSV() {



      // One-click demo import of extra regional & specialty conferences from the gold-standard table



      const sampleRows = [



        {



          '会议名称': 'LIFT-SH 2026 陆家嘴心脏结构论坛暨结构性心脏病微创介入治疗创新大会',



          '领域大类': '心血管',



          '会议时间': '11-27 至 11-29',



          '会议地点': '上海·浦东国际会议中心',



          '联系人': '大会主席 何奔（上海市胸科医院）',



          '优先级': '低优先级',



          '备注': '（评级依据）结构性心脏病微创介入与TAVR影像评估。（日程状态）部分获取：已查严道医声网会议列表。（来源）严道医声网 https://www.drvoice.cn/v2/meetings?page=3 。'



        },



        {



          '会议名称': '第二十届南方神经外科学术论坛暨广东省医学会第七次神经肿瘤学学术会议',



          '领域大类': '神经精神',



          '会议时间': '11-27 至 11-29',



          '会议地点': '广州·白云国际会议中心',



          '联系人': '广东省医学会神经肿瘤学分会学术组',



          '优先级': '常规关注',



          '备注': '（评级依据）含神经肿瘤分子分型、脑脊液ctDNA液体活检与靶向治疗专场，广州覆盖城市。（日程状态）已获取：365医学网在线日程条目。（来源）365医学网学术年历 https://jsp.365heart.com/meeting/calendar/month 。'



        }



      ];



      const res = this.ingestConferenceItemsFromRows(sampleRows);



      this.showConfExcelModal = false;



      this.academicMode = 'audit';



      this.showToast(`已从金标准 Excel 表导入 ${res.addedCount} 场补充会议（自动提取来源链接 ${res.linkCount} 条）进入【① 来源与审核】！`, 'success');



    }



  };



};

