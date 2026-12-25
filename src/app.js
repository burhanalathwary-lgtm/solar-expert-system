import {
  APPLIANCE_CATALOG,
  BRANDS,
  PRESET_SCENARIOS,
  PSH_REGIONS,
  STANDARD_PANEL_WATTS
} from './solarData.js';
import { compareBatteryTechnologies, runExpertSystem, validateAndNormalizeInput } from './inferenceEngine.js';
import {
  QA_CATEGORIES,
  QA_KNOWLEDGE_BASE,
  askExpert,
  getSuggestedQuestions
} from './qaKnowledgeBase.js';

const STORAGE_KEY = 'solar_expert_system_state_v1';

const state = {
  input: structuredClone(PRESET_SCENARIOS.ready_medium.input),
  result: null,
  comparison: null
};

const els = {
  regionSelect: document.getElementById('regionSelect'),
  sunHours: document.getElementById('sunHours'),
  autonomyDays: document.getElementById('autonomyDays'),
  batteryType: document.getElementById('batteryType'),
  panelWatts: document.getElementById('panelWatts'),
  simultaneityFactor: document.getElementById('simultaneityFactor'),
  availableRoofArea: document.getElementById('availableRoofArea'),
  budgetLimitUsd: document.getElementById('budgetLimitUsd'),
  panelBrand: document.getElementById('panelBrand'),
  inverterBrand: document.getElementById('inverterBrand'),
  batteryBrand: document.getElementById('batteryBrand'),
  catalogSelect: document.getElementById('catalogSelect'),
  applianceList: document.getElementById('applianceList'),
  validationErrors: document.getElementById('validationErrors'),
  quickLoadBadge: document.getElementById('quick-load-badge'),
  hdrRulesBadge: document.getElementById('hdr-rules-badge'),
  engineRibbon: document.getElementById('engineRibbon'),
  kpiGrid: document.getElementById('kpiGrid'),
  energyFlowSvg: document.getElementById('energyFlowSvg'),
  warningsContainer: document.getElementById('warningsContainer'),
  recommendationsList: document.getElementById('recommendationsList'),
  costBreakdown: document.getElementById('costBreakdown'),
  rulesStatsBadge: document.getElementById('rulesStatsBadge'),
  ruleSearch: document.getElementById('ruleSearch'),
  ruleCategoryFilter: document.getElementById('ruleCategoryFilter'),
  ruleStatusFilter: document.getElementById('ruleStatusFilter'),
  rulesList: document.getElementById('rulesList'),
  traceList: document.getElementById('traceList'),
  memoryCountBadge: document.getElementById('memoryCountBadge'),
  memoryTableBody: document.getElementById('memoryTableBody'),
  comparisonTableWrap: document.getElementById('comparisonTableWrap'),
  howModal: document.getElementById('howModal'),
  howModalTitle: document.getElementById('howModalTitle'),
  howModalBody: document.getElementById('howModalBody'),
  closeHowModal: document.getElementById('closeHowModal'),
  qaStatsBadge: document.getElementById('qaStatsBadge'),
  askForm: document.getElementById('askForm'),
  askInput: document.getElementById('askInput'),
  btnAskClear: document.getElementById('btnAskClear'),
  askQuickChips: document.getElementById('askQuickChips'),
  askResultArea: document.getElementById('askResultArea'),
  qaBrowseCount: document.getElementById('qaBrowseCount'),
  qaCategoryChips: document.getElementById('qaCategoryChips'),
  qaBrowseList: document.getElementById('qaBrowseList')
};

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtUsd(val) {
  return `$${Number(val || 0).toLocaleString('en-US')}`;
}

function formatFactValue(val) {
  if (Array.isArray(val)) {
    if (val.length === 0) return 'لا يوجد';
    if (typeof val[0] === 'object') return `${val.length} بنود أجهزة`;
    return val.join('، ');
  }
  if (typeof val === 'boolean') return val ? 'نعم' : 'لا';
  if (val === null || val === undefined || val === '') return '—';
  return String(val);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.input));
  } catch {
    // تجاهل قيود التخزين في بعض البيئات المعزولة
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const v = validateAndNormalizeInput(parsed);
    if (v.valid) {
      state.input = { ...state.input, ...parsed };
    }
  } catch {
    // تجاهل
  }
}

function initSelectors() {
  els.regionSelect.innerHTML = PSH_REGIONS.map(
    (r) => `<option value="${r.id}">${escapeHtml(r.label)}</option>`
  ).join('');

  els.panelWatts.innerHTML = STANDARD_PANEL_WATTS.map(
    (w) => `<option value="${w}">${w} واط</option>`
  ).join('');

  for (const [el, kind] of [[els.panelBrand, 'panel'], [els.inverterBrand, 'inverter'], [els.batteryBrand, 'battery']]) {
    el.innerHTML = BRANDS[kind].map((b) => `<option value="${b.id}">${escapeHtml(b.label)}</option>`).join('');
  }

  els.catalogSelect.innerHTML = APPLIANCE_CATALOG.map(
    (a, idx) => `<option value="${idx}">${escapeHtml(a.name)} (${a.watts}W${a.inductive ? ' · حثي' : ''})</option>`
  ).join('');
}

function syncFormFromState() {
  els.regionSelect.value = state.input.regionId || 'custom';
  els.sunHours.value = state.input.sunHours;
  els.autonomyDays.value = state.input.autonomyDays;
  els.batteryType.value = state.input.batteryType;
  els.panelWatts.value = state.input.panelWatts;
  els.simultaneityFactor.value = state.input.simultaneityFactor ?? 0.85;
  els.availableRoofArea.value = state.input.availableRoofArea > 0 ? state.input.availableRoofArea : '';
  els.budgetLimitUsd.value = state.input.budgetLimitUsd > 0 ? state.input.budgetLimitUsd : '';
  els.panelBrand.value = state.input.panelBrand || 'generic';
  els.inverterBrand.value = state.input.inverterBrand || 'generic';
  els.batteryBrand.value = state.input.batteryBrand || 'generic';
  renderAppliances();
}

function renderAppliances() {
  const totalConnected = state.input.appliances.reduce(
    (acc, a) => acc + (Number(a.count) || 0) * (Number(a.watts) || 0),
    0
  );
  els.quickLoadBadge.textContent = `${Math.round(totalConnected)} W`;

  els.applianceList.innerHTML = state.input.appliances.map((a, idx) => {
    const wh = Math.round((Number(a.count) || 0) * (Number(a.watts) || 0) * (Number(a.hours) || 0));
    return `
      <div class="app-item" data-index="${idx}">
        <div class="app-item-top">
          <input type="text" value="${escapeHtml(a.name)}" data-field="name" aria-label="اسم الجهاز" />
          <button type="button" class="btn btn-danger btn-sm" data-action="remove" title="حذف">✕</button>
        </div>
        <div class="app-item-nums">
          <label class="app-mini-field">
            <span>العدد</span>
            <input type="number" min="1" step="1" value="${a.count}" data-field="count" />
          </label>
          <label class="app-mini-field">
            <span>القدرة (W)</span>
            <input type="number" min="1" step="1" value="${a.watts}" data-field="watts" />
          </label>
          <label class="app-mini-field">
            <span>الساعات/يوم</span>
            <input type="number" min="0" max="24" step="0.5" value="${a.hours}" data-field="hours" />
          </label>
        </div>
        <div class="app-item-flags">
          <div>
            <label title="جهاز فيه محرك أو ضاغط، مثل الثلاجة والمضخة والمكيف والمروحة والغسالة. يحتاج دفعة كهرباء قوية لحظة بدء التشغيل."><input type="checkbox" ${a.inductive ? 'checked' : ''} data-field="inductive" /> فيه محرك (حمل حثي، إقلاع ×${a.inductive ? (a.surgeFactor || 3) : 1})</label>
            <label style="margin-right:8px;" title="جهاز إلكتروني دقيق، مثل الحاسوب والتلفاز والراوتر. يحتاج كهرباء نظيفة بموجة جيبية نقية حتى لا يتعطل أو يصدر صوتاً."><input type="checkbox" ${a.sensitive ? 'checked' : ''} data-field="sensitive" /> إلكتروني حساس</label>
          </div>
          <span class="app-wh-badge">${wh} Wh/يوم</span>
        </div>
      </div>
    `;
  }).join('');
}

function readInputFromForm() {
  state.input.sunHours = Number(els.sunHours.value);
  state.input.autonomyDays = Number(els.autonomyDays.value);
  state.input.batteryType = els.batteryType.value;
  state.input.panelWatts = Number(els.panelWatts.value);
  state.input.simultaneityFactor = Number(els.simultaneityFactor.value);
  state.input.availableRoofArea = els.availableRoofArea.value === '' ? 0 : Number(els.availableRoofArea.value);
  state.input.budgetLimitUsd = els.budgetLimitUsd.value === '' ? 0 : Number(els.budgetLimitUsd.value);
  state.input.panelBrand = els.panelBrand.value;
  state.input.inverterBrand = els.inverterBrand.value;
  state.input.batteryBrand = els.batteryBrand.value;
}

function evaluateAndRender() {
  readInputFromForm();
  const validation = validateAndNormalizeInput(state.input);

  if (!validation.valid) {
    els.validationErrors.style.display = 'block';
    els.validationErrors.innerHTML = validation.errors.map((e) => `• ${escapeHtml(e)}`).join('<br/>');
    return;
  }

  els.validationErrors.style.display = 'none';
  saveState();

  const result = runExpertSystem(state.input);
  state.result = result;
  state.comparison = compareBatteryTechnologies(state.input);

  els.hdrRulesBadge.textContent = `${result.meta.totalRules} قاعدة إنتاجية`;
  renderRibbon(result);
  renderKpis(result);
  renderFlowSvg(result);
  renderWarnings(result);
  renderRecommendations(result);
  renderCostBreakdown(result);
  populateCategoryFilter(result);
  renderRules(result);
  renderTrace(result);
  renderWorkingMemory(result);
  renderComparison(state.comparison);
}

function renderRibbon(result) {
  const s = result.summary;
  els.engineRibbon.innerHTML = `
    <span>✅ اكتمل الاستدلال الأمامي حتى <strong>نقطة الثبات</strong></span>
    <span>القواعد المشتعلة: <strong>${result.meta.firedCount} / ${result.meta.totalRules}</strong></span>
    <span>الحقائق في ذاكرة العمل: <strong>${result.workingMemory.length}</strong></span>
    <span>تصنيف المنظومة: <strong>${escapeHtml(s.loadClassLabel)} (${s.systemVoltage}V)</strong></span>
    <span>التحذيرات: <strong>${result.warnings.length}</strong></span>
  `;
}

function renderKpis(result) {
  const s = result.summary;
  const cards = [
    {
      cls: 'amber',
      label: 'الطاقة اليومية المطلوبة',
      value: `${s.dailyEnergyKwh} kWh`,
      sub: `${s.dailyEnergyWh} Wh/يوم (${s.loadClassLabel})`,
      howKey: 'dailyEnergyKwh'
    },
    {
      cls: 'navy',
      label: 'أقصى حمل / حمل الإقلاع',
      value: `${s.peakLoadW} W`,
      sub: `إقلاع مع الأحمال الحثية: ${s.peakSurgeW} W`,
      howKey: 'peakSurgeW'
    },
    {
      cls: 'violet',
      label: 'جهد المنظومة',
      value: `${s.systemVoltage} V DC`,
      sub: `أقصى تيار مستمر: ${s.maxDcCurrentA} A`,
      howKey: 'systemVoltage'
    },
    {
      cls: 'sky',
      label: 'الإنفرتر المقترح',
      value: `${s.inverterSizeW} W`,
      sub: `${s.inverterWaveform}`,
      howKey: 'inverterSizeW'
    },
    {
      cls: 'amber',
      label: 'الألواح الشمسية',
      value: `${s.panelCount} × ${s.panelWatts} W`,
      sub: `الإجمالي: ${s.installedPvW} W | إنتاج: ${s.estimatedGenKwh} kWh/يوم`,
      howKey: 'panelCount'
    },
    {
      cls: 'emerald',
      label: 'مساحة السطح المطلوبة',
      value: `${s.requiredRoofAreaM2} م²`,
      sub: `مساحة الألواح صافية: ${s.rawPanelAreaM2} م² (+20% ممرات)`,
      howKey: 'requiredRoofAreaM2',
      rtl: true
    },
    {
      cls: 'emerald',
      label: 'بنك البطاريات',
      value: `${s.batteryActualKwh} kWh`,
      sub: `${s.batteryActualAh} Ah @ ${s.systemVoltage}V | DoD ${Math.round(s.batteryDod * 100)}%`,
      howKey: 'batteryActualKwh'
    },
    {
      cls: 'sky',
      label: 'منظم الشحن',
      value: `${s.controllerType} ${s.controllerAmps} A`,
      sub: `${s.controllerAdvice}`,
      howKey: 'controllerAmps'
    },
    {
      cls: 'rose',
      label: 'الميزانية التقديرية',
      value: fmtUsd(s.estimatedCostUsd),
      sub: `تقدير 10 سنوات: ${fmtUsd(s.estimated10YrCostUsd)}`,
      howKey: 'estimatedCostUsd'
    }
  ];

  els.kpiGrid.innerHTML = cards.map((c) => `
    <div class="kpi-card ${c.cls}">
      <div class="kpi-label">
        <span>${escapeHtml(c.label)}</span>
        <button type="button" class="why-chip" data-how="${c.howKey}">كيف؟</button>
      </div>
      <div class="kpi-value${c.rtl ? ' rtl' : ''}">${escapeHtml(c.value)}</div>
      <div class="kpi-sub">${escapeHtml(c.sub)}</div>
    </div>
  `).join('');
}

function renderFlowSvg(result) {
  const s = result.summary;
  els.energyFlowSvg.innerHTML = `
    <svg viewBox="0 0 880 150" width="100%" style="max-width:880px; display:block; margin:0 auto;" role="img" aria-label="مخطط تدفق الطاقة الشمسية">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#0284c7" />
        </marker>
      </defs>
      <!-- Arrows (RTL right to left) -->
      <line x1="705" y1="75" x2="645" y2="75" stroke="#0284c7" stroke-width="3" marker-end="url(#arrow)" />
      <line x1="505" y1="75" x2="445" y2="75" stroke="#0284c7" stroke-width="3" marker-end="url(#arrow)" />
      <line x1="305" y1="75" x2="245" y2="75" stroke="#0284c7" stroke-width="3" marker-end="url(#arrow)" />
      <line x1="165" y1="115" x2="165" y2="115" stroke="#10b981" stroke-width="2" />

      <!-- Node 1: Solar Panels -->
      <rect x="708" y="25" width="155" height="100" rx="14" fill="#fffbeb" stroke="#f59e0b" stroke-width="2" />
      <text x="785" y="54" text-anchor="middle" font-size="14" font-weight="800" fill="#92400e">☀️ الألواح الشمسية</text>
      <text x="785" y="79" text-anchor="middle" font-size="15" font-weight="800" fill="#0f172a">${s.panelCount} × ${s.panelWatts} W</text>
      <text x="785" y="102" text-anchor="middle" font-size="12" fill="#475569">${s.installedPvW} W | ${s.requiredRoofAreaM2} م²</text>

      <!-- Node 2: Charge Controller -->
      <rect x="508" y="25" width="134" height="100" rx="14" fill="#f0f9ff" stroke="#0284c7" stroke-width="2" />
      <text x="575" y="54" text-anchor="middle" font-size="13" font-weight="800" fill="#075985">🎛️ منظم الشحن</text>
      <text x="575" y="79" text-anchor="middle" font-size="15" font-weight="800" fill="#0f172a">${escapeHtml(s.controllerType)}</text>
      <text x="575" y="102" text-anchor="middle" font-size="12" fill="#475569">${s.controllerAmps} A @ ${s.systemVoltage}V</text>

      <!-- Node 3: Batteries -->
      <rect x="308" y="25" width="134" height="100" rx="14" fill="#ecfdf5" stroke="#10b981" stroke-width="2" />
      <text x="375" y="54" text-anchor="middle" font-size="13" font-weight="800" fill="#065f46">🔋 البطاريات</text>
      <text x="375" y="79" text-anchor="middle" font-size="15" font-weight="800" fill="#0f172a">${s.batteryActualKwh} kWh</text>
      <text x="375" y="102" text-anchor="middle" font-size="12" fill="#475569">${s.batteryActualAh} Ah | DoD ${Math.round(s.batteryDod * 100)}%</text>

      <!-- Node 4: Inverter + Load -->
      <rect x="20" y="25" width="222" height="100" rx="14" fill="#f5f3ff" stroke="#6d28d9" stroke-width="2" />
      <text x="131" y="54" text-anchor="middle" font-size="14" font-weight="800" fill="#4c1d95">⚡ الإنفرتر ← الأحمال المنزلية</text>
      <text x="131" y="79" text-anchor="middle" font-size="15" font-weight="800" fill="#0f172a">${s.inverterSizeW} W (إقلاع ${s.inverterSurgeRatingW} W)</text>
      <text x="131" y="102" text-anchor="middle" font-size="12" fill="#475569">${s.dailyEnergyKwh} kWh/يوم | ذروة ${s.peakLoadW} W</text>
    </svg>
  `;
}

function renderWarnings(result) {
  if (result.warnings.length === 0) {
    els.warningsContainer.innerHTML = `<div class="alert-item alert-low"><strong>✅ لا توجد تحذيرات حرجة:</strong> التصميم الحالي متوازن مع معلمات المساحة والجهد والميزانية المدخلة.</div>`;
    return;
  }
  els.warningsContainer.innerHTML = result.warnings.map((w) => `
    <div class="alert-item alert-${escapeHtml(w.severity)}">
      <div class="alert-head">
        <span>⚠ ${escapeHtml(w.title)}</span>
        <span class="badge badge-rule">${escapeHtml(w.ruleId)}</span>
      </div>
      <div>${escapeHtml(w.message)}</div>
    </div>
  `).join('');
}

function renderRecommendations(result) {
  if (result.recommendations.length === 0) {
    els.recommendationsList.innerHTML = '<li>لا توجد توصيات إضافية لهذا السيناريو.</li>';
    return;
  }
  els.recommendationsList.innerHTML = result.recommendations.map(
    (r) => `<li><span class="badge badge-rule">${escapeHtml(r.ruleId)}</span> ${escapeHtml(r.text)}</li>`
  ).join('');
}

function renderCostBreakdown(result) {
  const cb = result.summary.costBreakdown;
  const total = Math.max(1, result.summary.estimatedCostUsd);
  const rows = [
    { label: `الألواح (${result.summary.panelBrandLabel || ''})`, val: cb.panels, color: '#f59e0b' },
    { label: `البطاريات (${result.summary.batteryBrandLabel || ''})`, val: cb.batteries, color: '#10b981' },
    { label: `الإنفرتر (${result.summary.inverterBrandLabel || ''})`, val: cb.inverter, color: '#6d28d9' },
    { label: 'منظم الشحن', val: cb.controller, color: '#0284c7' },
    { label: 'القواعد والأسلاك والتركيب (10%)', val: cb.bos, color: '#475569' }
  ];
  els.costBreakdown.innerHTML = `
    <div class="cost-bar-wrap">
      ${rows.map((r) => {
        const pct = Math.round((r.val / total) * 100);
        return `
          <div class="cost-row">
            <strong>${escapeHtml(r.label)}</strong>
            <div class="cost-track"><div class="cost-fill" style="width:${pct}%; background:${r.color};"></div></div>
            <span class="num">${fmtUsd(r.val)} (${pct}%)</span>
          </div>
        `;
      }).join('')}
      <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border); display:flex; justify-content:space-between; font-weight:800;">
        <span>الإجمالي الأولي التقديري</span>
        <span class="num">${fmtUsd(result.summary.estimatedCostUsd)}</span>
      </div>
      <div style="font-size:0.82rem; color:var(--text-soft);">
        تكوين البطاريات المقترح: <strong>${escapeHtml(result.summary.batteryConfigText)}</strong>.
        التكلفة التقديرية خلال 10 سنوات: <strong class="num">${fmtUsd(result.summary.estimated10YrCostUsd)}</strong>.
      </div>
    </div>
  `;
}

function populateCategoryFilter(result) {
  const prev = els.ruleCategoryFilter.value;
  const cats = Array.from(new Set(result.rulesStatus.map((r) => r.category)));
  els.ruleCategoryFilter.innerHTML = `<option value="ALL">كل التصنيفات</option>` + cats.map(
    (c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
  ).join('');
  if (cats.includes(prev)) els.ruleCategoryFilter.value = prev;
}

function renderRules(result) {
  if (!result) return;
  const q = els.ruleSearch.value.trim().toLowerCase();
  const cat = els.ruleCategoryFilter.value;
  const status = els.ruleStatusFilter.value;

  const filtered = result.rulesStatus.filter((r) => {
    if (cat !== 'ALL' && r.category !== cat) return false;
    if (status === 'FIRED' && !r.fired) return false;
    if (status === 'UNFIRED' && r.fired) return false;
    if (q) {
      const hay = `${r.id} ${r.name} ${r.category} ${r.ifText} ${r.thenText} ${r.rationale}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  els.rulesStatsBadge.textContent = `مشتعلة: ${result.meta.firedCount} | غير مشتعلة: ${result.meta.unfiredCount} | المعروض: ${filtered.length}`;

  els.rulesList.innerHTML = filtered.map((r) => `
    <article class="rule-card ${r.fired ? 'fired' : 'unfired'}">
      <div class="rule-head">
        <div>
          <span class="badge badge-rule">${escapeHtml(r.id)}</span>
          <strong style="margin-right:6px;">${escapeHtml(r.name)}</strong>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <span class="badge badge-cat">${escapeHtml(r.category)} · أولوية ${r.priority}</span>
          ${r.fired
            ? `<span class="badge badge-fired">اشتعلت · خطوة #${r.firedStep}</span>`
            : `<span class="badge badge-unfired">لم تشتعل</span>`}
        </div>
      </div>
      <div class="rule-logic">
        <div><span class="kw-if">إذا (IF):</span> ${escapeHtml(r.ifText)}</div>
        <div><span class="kw-then">إذن (THEN):</span> ${escapeHtml(r.thenText)}</div>
      </div>
      <div class="rule-rationale">التعليل الهندسي: ${escapeHtml(r.rationale)}</div>
      ${r.fired && r.explanation ? `<div class="rule-exp">نتيجة التطبيق: ${escapeHtml(r.explanation)}</div>` : ''}
    </article>
  `).join('') || '<p style="color:var(--text-soft);">لا توجد قواعد مطابقة للبحث.</p>';
}

function renderTrace(result) {
  els.traceList.innerHTML = result.trace.map((t) => `
    <div class="trace-item">
      <div class="trace-top">
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="trace-step-num">الخطوة ${t.step}</span>
          <span class="badge badge-rule">${escapeHtml(t.ruleId)}</span>
          <strong>${escapeHtml(t.ruleName)}</strong>
        </div>
        <span class="badge badge-cat">أولوية ${t.priority} | المرشحون في جدول الأعمال: ${t.agendaSize}</span>
      </div>
      <div style="font-size:0.89rem; margin:4px 0;">${escapeHtml(t.explanation)}</div>
      <div style="font-size:0.78rem; color:var(--text-soft);">القواعد الجاهزة وقتها: ${escapeHtml(t.agendaCandidates.join('، '))}</div>
      ${t.addedFacts.length > 0 ? `
        <div class="trace-facts">
          ${t.addedFacts.map((f) => `<span class="fact-pill">${escapeHtml(f.label)}: <strong>${escapeHtml(formatFactValue(f.value))}</strong> ${escapeHtml(f.unit)}</span>`).join('')}
        </div>
      ` : ''}
      ${t.warningsAdded.length > 0 ? `<div style="margin-top:6px; font-size:0.82rem; color:#9f1239;">⚠ تحذيرات أُضيفت: ${escapeHtml(t.warningsAdded.join('، '))}</div>` : ''}
    </div>
  `).join('');
}

function renderWorkingMemory(result) {
  els.memoryCountBadge.textContent = `${result.workingMemory.length} حقيقة`;
  els.memoryTableBody.innerHTML = result.workingMemory.map((f) => `
    <tr>
      <td><code>${escapeHtml(f.key)}</code></td>
      <td>${escapeHtml(f.label)}</td>
      <td class="num"><strong>${escapeHtml(formatFactValue(f.value))}</strong></td>
      <td>${escapeHtml(f.unit || '—')}</td>
      <td><span class="badge badge-cat">${escapeHtml(f.category)}</span></td>
      <td>${f.source === 'إدخال المستخدم' ? 'إدخال المستخدم' : `<span class="badge badge-rule">${escapeHtml(f.source)}</span> (خطوة ${f.step})`}</td>
    </tr>
  `).join('');
}

function renderComparison(cmp) {
  const li = cmp.lithium.summary;
  const la = cmp.lead_acid.summary;
  const rows = [
    ['التقنية', li.batteryLabel, la.batteryLabel],
    ['عمق التفريغ المسموح (DoD)', `${Math.round(li.batteryDod * 100)}%`, `${Math.round(la.batteryDod * 100)}%`],
    ['كفاءة التفريغ', `${Math.round(li.batteryEfficiency * 100)}%`, `${Math.round(la.batteryEfficiency * 100)}%`],
    ['جهد المنظومة', `${li.systemVoltage} V`, `${la.systemVoltage} V`],
    ['السعة الاسمية المطلوبة', `${li.batteryKwhRequired} kWh (${li.batteryAhRequired} Ah)`, `${la.batteryKwhRequired} kWh (${la.batteryAhRequired} Ah)`],
    ['السعة الفعلية لبنك البطاريات', `${li.batteryActualKwh} kWh (${li.batteryActualAh} Ah)`, `${la.batteryActualKwh} kWh (${la.batteryActualAh} Ah)`],
    ['عدد الألواح الشمسية', `${li.panelCount} × ${li.panelWatts} W (${li.installedPvW} W)`, `${la.panelCount} × ${la.panelWatts} W (${la.installedPvW} W)`],
    ['مساحة السطح المطلوبة', `${li.requiredRoofAreaM2} م²`, `${la.requiredRoofAreaM2} م²`],
    ['منظم الشحن', `${li.controllerType} ${li.controllerAmps} A`, `${la.controllerType} ${la.controllerAmps} A`],
    ['التكلفة الأولية التقديرية', fmtUsd(li.estimatedCostUsd), fmtUsd(la.estimatedCostUsd)],
    ['التكلفة التقديرية خلال 10 سنوات', fmtUsd(li.estimated10YrCostUsd), fmtUsd(la.estimated10YrCostUsd)]
  ];

  els.comparisonTableWrap.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>المعيار</th>
          <th>ليثيوم (LiFePO4)</th>
          <th>رصاص حمضي (AGM/Gel)</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(([k, v1, v2]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(v1)}</td><td>${escapeHtml(v2)}</td></tr>`).join('')}
      </tbody>
    </table>
  `;
}

function openHowModal(key) {
  if (!state.result) return;
  const info = state.result.howMap[key];
  if (!info) return;
  els.howModalTitle.textContent = `كيف وصل النظام إلى: ${info.label}؟`;
  els.howModalBody.innerHTML = `
    <p style="font-size:1.05rem; margin:6px 0 12px;">
      النتيجة: <strong>${escapeHtml(formatFactValue(info.value))} ${escapeHtml(info.unit)}</strong>
    </p>
    <div class="rule-logic">
      <div><strong>القاعدة المسؤولة:</strong> <span class="badge badge-rule">${escapeHtml(info.derivedByRule)}</span> ${escapeHtml(info.ruleName)} (الخطوة #${info.step})</div>
      <div style="margin-top:6px;"><span class="kw-if">الشرط (IF):</span> ${escapeHtml(info.ifText)}</div>
    </div>
    <p style="font-size:0.92rem;"><strong>الشرح الفعلي:</strong> ${escapeHtml(info.explanation)}</p>
    <p style="font-size:0.86rem; color:var(--text-soft);"><strong>التبرير الهندسي:</strong> ${escapeHtml(info.rationale)}</p>
  `;
  els.howModal.classList.add('open');
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildMarkdownSummary(result) {
  const s = result.summary;
  const lines = [
    '# ملخص تصميم منظومة الطاقة الشمسية المنزلية',
    '',
    `- **الطاقة اليومية:** ${s.dailyEnergyKwh} kWh/يوم (${s.dailyEnergyWh} Wh)`,
    `- **أقصى حمل متزامن:** ${s.peakLoadW} W`,
    `- **حمل الإقلاع الأقصى:** ${s.peakSurgeW} W`,
    `- **جهد المنظومة:** ${s.systemVoltage} V DC`,
    `- **الإنفرتر المقترح:** ${s.inverterSizeW} W (${s.inverterWaveform})`,
    `- **الألواح الشمسية:** ${s.panelCount} × ${s.panelWatts} W = ${s.installedPvW} W`,
    `- **مساحة السطح المطلوبة:** ${s.requiredRoofAreaM2} م²`,
    `- **البطاريات:** ${s.batteryActualKwh} kWh (${s.batteryActualAh} Ah @ ${s.systemVoltage}V) — ${s.batteryLabel} (DoD ${Math.round(s.batteryDod * 100)}%)`,
    `- **تكوين الربط:** ${s.batteryConfigText}`,
    `- **منظم الشحن:** ${s.controllerType} ${s.controllerAmps} A`,
    `- **الميزانية التقديرية:** $${s.estimatedCostUsd} (تقدير 10 سنوات: $${s.estimated10YrCostUsd})`,
    '',
    `## القواعد التي اشتعلت (${result.meta.firedCount}/${result.meta.totalRules})`,
    ...result.trace.map((t) => `${t.step}. **${t.ruleId}** (${t.ruleName}): ${t.explanation}`),
    '',
    '## التحذيرات',
    ...(result.warnings.length > 0
      ? result.warnings.map((w) => `- [${w.ruleId}] **${w.title}**: ${w.message}`)
      : ['- لا توجد تحذيرات حرجة.'])
  ];
  return lines.join('\n');
}

function bindEvents() {
  // Region selector updates PSH
  els.regionSelect.addEventListener('change', () => {
    const region = PSH_REGIONS.find((r) => r.id === els.regionSelect.value);
    state.input.regionId = els.regionSelect.value;
    if (region && region.psh !== null) {
      els.sunHours.value = region.psh;
    }
    evaluateAndRender();
  });

  // Live updates on system parameters
  ['sunHours', 'autonomyDays', 'batteryType', 'panelWatts', 'simultaneityFactor', 'availableRoofArea', 'budgetLimitUsd', 'panelBrand', 'inverterBrand', 'batteryBrand'].forEach((id) => {
    els[id].addEventListener('change', evaluateAndRender);
    els[id].addEventListener('input', () => {
      if (id === 'sunHours') els.regionSelect.value = 'custom';
    });
  });

  document.getElementById('btn-run-engine').addEventListener('click', evaluateAndRender);

  document.getElementById('btn-add-catalog').addEventListener('click', () => {
    const idx = Number(els.catalogSelect.value);
    const item = APPLIANCE_CATALOG[idx];
    if (!item) return;
    state.input.appliances.push(structuredClone(item));
    renderAppliances();
    evaluateAndRender();
  });

  document.getElementById('btn-add-custom').addEventListener('click', () => {
    state.input.appliances.push({
      name: 'جهاز جديد',
      count: 1,
      watts: 100,
      hours: 3,
      inductive: false,
      surgeFactor: 1.0,
      sensitive: false
    });
    renderAppliances();
    evaluateAndRender();
  });

  // Appliance delegation
  els.applianceList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action="remove"]');
    if (!btn) return;
    const item = btn.closest('.app-item');
    const idx = Number(item.dataset.index);
    state.input.appliances.splice(idx, 1);
    renderAppliances();
    evaluateAndRender();
  });

  els.applianceList.addEventListener('input', (e) => {
    const item = e.target.closest('.app-item');
    if (!item) return;
    const idx = Number(item.dataset.index);
    const field = e.target.dataset.field;
    if (!field) return;
    if (field === 'inductive') {
      state.input.appliances[idx].inductive = e.target.checked;
      state.input.appliances[idx].surgeFactor = e.target.checked ? 3.0 : 1.0;
    } else if (field === 'sensitive') {
      state.input.appliances[idx].sensitive = e.target.checked;
    } else if (field === 'name') {
      state.input.appliances[idx].name = e.target.value;
    } else {
      state.input.appliances[idx][field] = Number(e.target.value);
    }
    const badge = item.querySelector('.app-wh-badge');
    const a = state.input.appliances[idx];
    badge.textContent = `${Math.round((Number(a.count) || 0) * (Number(a.watts) || 0) * (Number(a.hours) || 0))} Wh/يوم`;
    const totalConnected = state.input.appliances.reduce(
      (acc, ap) => acc + (Number(ap.count) || 0) * (Number(ap.watts) || 0),
      0
    );
    els.quickLoadBadge.textContent = `${Math.round(totalConnected)} W`;
  });

  els.applianceList.addEventListener('change', (e) => {
    if (e.target.dataset.field === 'inductive') renderAppliances();
    evaluateAndRender();
  });

  // Presets
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESET_SCENARIOS[btn.dataset.preset];
      if (!preset) return;
      state.input = structuredClone(preset.input);
      syncFormFromState();
      evaluateAndRender();
    });
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // Rules filtering
  els.ruleSearch.addEventListener('input', () => renderRules(state.result));
  els.ruleCategoryFilter.addEventListener('change', () => renderRules(state.result));
  els.ruleStatusFilter.addEventListener('change', () => renderRules(state.result));

  // How modal
  els.kpiGrid.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-how]');
    if (!chip) return;
    openHowModal(chip.dataset.how);
  });
  els.closeHowModal.addEventListener('click', () => els.howModal.classList.remove('open'));
  document.getElementById('btn-glossary')?.addEventListener('click', () => {
    els.howModalTitle.textContent = 'شرح المصطلحات بلغة بسيطة';
    els.howModalBody.innerHTML = `
      <ul class="rec-list">
        <li><strong>فيه محرك (حمل حثي):</strong> ثلاجة/مضخة/مكيف/مروحة/غسالة؛ يحتاج دفعة قوية لحظة بدء التشغيل فيكبر الإنفرتر قليلاً.</li>
        <li><strong>إلكتروني حساس:</strong> حاسوب/تلفاز/راوتر؛ يحتاج موجة جيبية نقية.</li>
        <li><strong>ساعات الشمس الفعالة:</strong> ساعات الشمس القوية المنتجة، لا كل ساعات النهار.</li>
        <li><strong>أيام الاحتياط:</strong> كم يوماً تكفيك البطارية إذا غابت الشمس.</li>
        <li><strong>DoD:</strong> نسبة البطارية التي يمكن استخدامها بأمان (ليثيوم 80%، رصاص 50%).</li>
        <li><strong>معامل التزامن:</strong> نسبة أجهزتك التي تعمل في اللحظة نفسها؛ 0.85 اختيار معتاد.</li>
        <li><strong>الواط W:</strong> قدرة الجهاز لحظة تشغيله. <strong>kWh:</strong> كمية الكهرباء عبر الوقت.</li>
        <li><strong>الإنفرتر:</strong> يحوّل كهرباء البطارية إلى 220 فولت منزلية. <strong>MPPT:</strong> منظم شحن يستخرج أكبر طاقة من الألواح.</li>
        <li><strong>جهد 12/24/48V:</strong> كلما كبر حمل المنزل احتجنا جهداً أعلى لتقليل التيار وحرارة الأسلاك.</li>
      </ul>`;
    els.howModal.classList.add('open');
  });
  els.howModal.addEventListener('click', (e) => {
    if (e.target === els.howModal) els.howModal.classList.remove('open');
  });

  // Exports
  document.getElementById('btn-export-json').addEventListener('click', () => {
    if (!state.result) return;
    downloadFile('solar-expert-design.json', JSON.stringify(state.result, null, 2), 'application/json;charset=utf-8');
  });
  document.getElementById('btn-export-md').addEventListener('click', () => {
    if (!state.result) return;
    downloadFile('solar-expert-summary.md', buildMarkdownSummary(state.result), 'text/markdown;charset=utf-8');
  });
}

// ── قسم «اسأل الخبير» (Q&A Knowledge Base) ─────────────────────────────────
let activeQaCategory = 'ALL';

function renderQaBrowser(category = 'ALL') {
  activeQaCategory = category;
  const items = category === 'ALL'
    ? QA_KNOWLEDGE_BASE
    : QA_KNOWLEDGE_BASE.filter((q) => q.category === category);

  els.qaBrowseCount.textContent = `${items.length} / ${QA_KNOWLEDGE_BASE.length} سؤال`;
  els.qaCategoryChips.innerHTML = [
    `<button type="button" class="qa-chip ${category === 'ALL' ? 'active' : ''}" data-qa-cat="ALL">الكل (${QA_KNOWLEDGE_BASE.length})</button>`,
    ...QA_CATEGORIES.map((c) => {
      const cnt = QA_KNOWLEDGE_BASE.filter((q) => q.category === c).length;
      return `<button type="button" class="qa-chip ${category === c ? 'active' : ''}" data-qa-cat="${escapeHtml(c)}">${escapeHtml(c)} (${cnt})</button>`;
    })
  ].join('');

  els.qaBrowseList.innerHTML = items.map((q) => `
    <details class="qa-kb-item">
      <summary>
        <span>${escapeHtml(q.question)}</span>
        <span style="display:inline-flex; gap:6px;">
          <span class="badge badge-cat">${escapeHtml(q.category)}</span>
          <span class="badge badge-rule">${escapeHtml(q.id)}</span>
        </span>
      </summary>
      <p>${escapeHtml(q.answer)}</p>
      ${q.tip ? `<div class="qa-tip">💡 نصيحة عملية: ${escapeHtml(q.tip)}</div>` : ''}
    </details>
  `).join('');
}

function renderAskResult(res) {
  if (!res) {
    els.askResultArea.innerHTML = '';
    return;
  }

  const relatedHtml = (res.relatedQuestions && res.relatedQuestions.length > 0)
    ? `
      <div style="margin-top:10px;">
        <strong style="font-size:0.86rem; color:var(--text-muted);">أسئلة قريبة مقترحة:</strong>
        <div class="qa-related-list">
          ${res.relatedQuestions.map((r) => `
            <button type="button" class="qa-chip" data-ask-q="${escapeHtml(r.question)}">
              ${escapeHtml(r.question)}
            </button>
          `).join('')}
        </div>
      </div>
    `
    : '';

  if (!res.answered) {
    els.askResultArea.innerHTML = `
      <div class="qa-refusal-card" role="status">
        <div class="qa-answer-head">
          <strong>🤔 خارج نطاق قاعدة المعرفة (لا توجد إجابة موثوقة)</strong>
          <span class="badge badge-unfired">ثقة: ${res.confidence}%</span>
        </div>
        <p class="qa-answer-text">${escapeHtml(res.message)}</p>
        ${res.hint ? `<div class="qa-tip">${escapeHtml(res.hint)}</div>` : ''}
        ${relatedHtml}
      </div>
    `;
    return;
  }

  const bm = res.bestMatch;
  const matchedBadge = res.matchedTerms.length > 0
    ? `<span class="badge badge-cat">كلمات مطابقة: ${escapeHtml(res.matchedTerms.join('، '))}</span>`
    : '';

  els.askResultArea.innerHTML = `
    <div class="qa-answer-card" role="status">
      <div class="qa-answer-head">
        <div>
          <span class="badge badge-rule">${escapeHtml(bm.id)}</span>
          <span class="badge badge-cat">${escapeHtml(bm.category)}</span>
        </div>
        <span class="badge badge-fired">تطابق: ${res.confidence}%</span>
      </div>
      <h3 style="margin:4px 0 6px; font-size:1.02rem; color:var(--navy);">${escapeHtml(bm.question)}</h3>
      <p class="qa-answer-text">${escapeHtml(bm.answer)}</p>
      ${bm.tip ? `<div class="qa-tip">💡 نصيحة عملية: ${escapeHtml(bm.tip)}</div>` : ''}
      <div style="display:flex; flex-wrap:wrap; gap:6px;">${matchedBadge}</div>
      ${relatedHtml}
    </div>
  `;
}

function handleAskQuery(text) {
  els.askInput.value = text;
  const res = askExpert(text);
  renderAskResult(res);
  return res;
}

function initAskExpert() {
  if (!els.askForm) return;
  els.qaStatsBadge.textContent = `${QA_KNOWLEDGE_BASE.length} سؤالًا وإجابة · ${QA_CATEGORIES.length} محاور`;

  const starters = getSuggestedQuestions(null, 5);
  els.askQuickChips.innerHTML = [
    ...starters.map((s) => `<button type="button" class="qa-chip" data-ask-q="${escapeHtml(s.question)}">${escapeHtml(s.question)}</button>`),
    `<button type="button" class="qa-chip test-oos" data-ask-q="ما هي وصفة عمل الكبسة؟">اختبار خارج النطاق: وصفة الكبسة</button>`
  ].join('');

  els.askForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAskQuery(els.askInput.value);
  });

  els.btnAskClear.addEventListener('click', () => {
    els.askInput.value = '';
    renderAskResult(null);
    els.askInput.focus();
  });

  document.getElementById('tab-ask').addEventListener('click', (e) => {
    const qBtn = e.target.closest('[data-ask-q]');
    if (qBtn) {
      handleAskQuery(qBtn.dataset.askQ);
      return;
    }
    const catBtn = e.target.closest('[data-qa-cat]');
    if (catBtn) {
      renderQaBrowser(catBtn.dataset.qaCat);
    }
  });

  renderQaBrowser('ALL');
}

// واجهة برمجية مبسطة للتحقق الآلي (WebView / Playwright / Tests)
window.__SOLAR_EXPERT_API__ = {
  run: (input) => runExpertSystem(input),
  ask: (query) => handleAskQuery(query),
  getState: () => ({ input: state.input, result: state.result }),
  loadPreset: (id) => {
    if (!PRESET_SCENARIOS[id]) return false;
    state.input = structuredClone(PRESET_SCENARIOS[id].input);
    syncFormFromState();
    evaluateAndRender();
    return true;
  },
  getQaStats: () => ({ count: QA_KNOWLEDGE_BASE.length, categories: QA_CATEGORIES.length })
};

// التهيئة
initSelectors();
loadState();
syncFormFromState();
bindEvents();
initAskExpert();
evaluateAndRender();
