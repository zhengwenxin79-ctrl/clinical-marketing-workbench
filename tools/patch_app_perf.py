# -*- coding: utf-8 -*-
import sys
import os

app_js_path = os.path.join(os.path.dirname(__file__), '..', 'workbench', '领域工作台', 'src', 'app.js')

with open(app_js_path, 'r', encoding='utf-8') as f:
    content = f.read()

start_target = "    openPIByName(name) {"
blank_target = "this.openPIDrawer(blankPI);"

if start_target in content and blank_target in content:
    s_idx = content.find(start_target)
    b_idx = content.find(blank_target, s_idx)
    close_idx = content.find("},", b_idx) + 2
    
    new_methods = """    // Stage 1 Inverted Hash Index & Local Storage Caching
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
    },"""
    
    content = content[:s_idx] + new_methods + content[close_idx:]
    with open(app_js_path, 'w', encoding='utf-8') as f:
        f.write(content)
    print("✓ Successfully upgraded app.js with Inverted Hash Index & LocalStorage caching")
else:
    print("Target not found")
