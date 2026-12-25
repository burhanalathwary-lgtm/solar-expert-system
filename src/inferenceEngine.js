/**
 * محرك الاستدلال الأمامي (Forward-Chaining Inference Engine)
 * + ذاكرة العمل (Working Memory)
 * + وحدة التفسير (Explanation Facility: Why / How & Execution Trace)
 */

import { KNOWLEDGE_BASE_RULES } from './knowledgeBase.js';
import { findBrand } from './solarData.js';

/**
 * ذاكرة العمل (Working Memory): تخزّن الحقائق الأولية والمستنتَجة مع مصدر كل حقيقة.
 */
export class WorkingMemory {
  constructor() {
    /** @type {Map<string, {key: string, label: string, value: any, unit: string, category: string, source: string, step: number}>} */
    this.facts = new Map();
  }

  set(key, { label, value, unit = '', category = 'عام', source = 'إدخال المستخدم', step = 0 }) {
    this.facts.set(key, { key, label, value, unit, category, source, step });
  }

  has(key) {
    return this.facts.has(key);
  }

  get(key) {
    return this.facts.get(key);
  }

  getValue(key) {
    const entry = this.facts.get(key);
    return entry ? entry.value : undefined;
  }

  toArray() {
    return Array.from(this.facts.values());
  }

  toPlainObject() {
    const obj = {};
    for (const [k, v] of this.facts.entries()) {
      obj[k] = v.value;
    }
    return obj;
  }
}

/**
 * التحقق من صحة المدخلات وتطبيعها لمنع القيم السالبة أو الفارغة أو غير الرقمية.
 */
export function validateAndNormalizeInput(rawInput) {
  const errors = [];
  if (!rawInput || typeof rawInput !== 'object') {
    return { valid: false, errors: ['لم يتم تمرير بيانات مدخلات صالحة.'], normalized: null };
  }

  const appliances = Array.isArray(rawInput.appliances) ? rawInput.appliances : [];
  const cleanAppliances = [];

  appliances.forEach((item, idx) => {
    const name = String(item?.name || `جهاز ${idx + 1}`).trim();
    const count = Number(item?.count);
    const watts = Number(item?.watts);
    const hours = Number(item?.hours);
    const surgeFactor = item?.inductive ? (Number(item?.surgeFactor) > 1 ? Number(item.surgeFactor) : 3.0) : 1.0;

    if (!Number.isFinite(count) || count <= 0) {
      errors.push(`عدد الجهاز «${name}» يجب أن يكون أكبر من صفر.`);
      return;
    }
    if (!Number.isFinite(watts) || watts <= 0) {
      errors.push(`قدرة الجهاز «${name}» يجب أن تكون أكبر من صفر.`);
      return;
    }
    if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
      errors.push(`ساعات تشغيل الجهاز «${name}» يجب أن تكون بين 0 و24 ساعة.`);
      return;
    }

    cleanAppliances.push({
      name,
      count: Math.round(count),
      watts,
      hours,
      inductive: Boolean(item?.inductive),
      surgeFactor,
      sensitive: Boolean(item?.sensitive)
    });
  });

  if (cleanAppliances.length === 0) {
    errors.push('يجب إدخال جهاز منزلي واحد على الأقل ببيانات صالحة.');
  }

  const sunHours = Number(rawInput.sunHours);
  if (!Number.isFinite(sunHours) || sunHours < 1 || sunHours > 12) {
    errors.push('ساعات الشمس الفعالة يجب أن تكون بين 1 و12 ساعة يوميًا.');
  }

  const autonomyDays = Number(rawInput.autonomyDays);
  if (!Number.isFinite(autonomyDays) || autonomyDays < 0.25 || autonomyDays > 7) {
    errors.push('أيام الاحتياط يجب أن تكون بين 0.25 و7 أيام.');
  }

  const batteryType = rawInput.batteryType === 'lead_acid' ? 'lead_acid' : rawInput.batteryType === 'lithium' ? 'lithium' : null;
  if (!batteryType) {
    errors.push('نوع البطارية يجب أن يكون lithium أو lead_acid.');
  }

  const panelWatts = Number(rawInput.panelWatts);
  if (!Number.isFinite(panelWatts) || panelWatts < 50 || panelWatts > 1000) {
    errors.push('قدرة اللوح الشمسي يجب أن تكون بين 50 و1000 واط.');
  }

  const simultaneityFactor = rawInput.simultaneityFactor === undefined || rawInput.simultaneityFactor === ''
    ? 0.85
    : Number(rawInput.simultaneityFactor);
  if (!Number.isFinite(simultaneityFactor) || simultaneityFactor < 0.3 || simultaneityFactor > 1.0) {
    errors.push('معامل التزامن يجب أن يكون بين 0.3 و1.0.');
  }

  const availableRoofArea = rawInput.availableRoofArea === undefined || rawInput.availableRoofArea === '' || rawInput.availableRoofArea === null
    ? 0
    : Number(rawInput.availableRoofArea);
  if (!Number.isFinite(availableRoofArea) || availableRoofArea < 0) {
    errors.push('مساحة السطح المتاحة لا يمكن أن تكون سالبة.');
  }

  const budgetLimitUsd = rawInput.budgetLimitUsd === undefined || rawInput.budgetLimitUsd === '' || rawInput.budgetLimitUsd === null
    ? 0
    : Number(rawInput.budgetLimitUsd);
  if (!Number.isFinite(budgetLimitUsd) || budgetLimitUsd < 0) {
    errors.push('سقف الميزانية لا يمكن أن يكون سالبًا.');
  }

  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      appliances: cleanAppliances,
      sunHours,
      autonomyDays,
      batteryType,
      panelWatts,
      simultaneityFactor,
      availableRoofArea,
      budgetLimitUsd,
      panelBrand: findBrand('panel', rawInput.panelBrand).id,
      inverterBrand: findBrand('inverter', rawInput.inverterBrand).id,
      batteryBrand: findBrand('battery', rawInput.batteryBrand).id
    }
  };
}

/**
 * تشغيل النظام الخبير عبر الاستدلال الأمامي (Match → Conflict Resolution → Act) حتى نقطة الثبات (Fixpoint).
 */
export function runExpertSystem(rawInput, rules = KNOWLEDGE_BASE_RULES) {
  const validation = validateAndNormalizeInput(rawInput);
  if (!validation.valid) {
    throw new Error(`مدخلات غير صالحة: ${validation.errors.join(' | ')}`);
  }

  const input = validation.normalized;
  const wm = new WorkingMemory();

  // تهيئة ذاكرة العمل بالحقائق الأولية (Initial Facts)
  wm.set('appliances', {
    label: 'قائمة الأجهزة المنزلية',
    value: input.appliances,
    unit: 'بنود',
    category: 'مدخلات المستخدم',
    source: 'إدخال المستخدم',
    step: 0
  });
  wm.set('sunHours', {
    label: 'ساعات الشمس الفعالة (PSH)',
    value: input.sunHours,
    unit: 'ساعة/يوم',
    category: 'مدخلات المستخدم',
    source: 'إدخال المستخدم',
    step: 0
  });
  wm.set('autonomyDays', {
    label: 'أيام الاحتياط المطلوبة',
    value: input.autonomyDays,
    unit: 'يوم',
    category: 'مدخلات المستخدم',
    source: 'إدخال المستخدم',
    step: 0
  });
  wm.set('batteryType', {
    label: 'نوع البطارية المطلوب',
    value: input.batteryType,
    unit: '',
    category: 'مدخلات المستخدم',
    source: 'إدخال المستخدم',
    step: 0
  });
  wm.set('panelWatts', {
    label: 'قدرة اللوح الشمسي الواحد',
    value: input.panelWatts,
    unit: 'W',
    category: 'مدخلات المستخدم',
    source: 'إدخال المستخدم',
    step: 0
  });
  for (const [key, kind, label] of [
    ['panelBrand', 'panel', 'ماركة الألواح المختارة'],
    ['inverterBrand', 'inverter', 'ماركة الإنفرتر المختارة'],
    ['batteryBrand', 'battery', 'ماركة البطارية المختارة']
  ]) {
    const brand = findBrand(kind, input[key]);
    wm.set(key, { label, value: brand.id, unit: '', category: 'الماركات', source: 'إدخال المستخدم', step: 0 });
    wm.set(`${key}Label`, { label: `${label} (الاسم)`, value: brand.label, unit: '', category: 'الماركات', source: 'إدخال المستخدم', step: 0 });
    wm.set(`${key}Factor`, { label: `معامل سعر ${label}`, value: brand.priceFactor, unit: '×', category: 'الماركات', source: 'إدخال المستخدم', step: 0 });
  }
  wm.set('simultaneityFactor', {
    label: 'معامل التزامن للأحمال',
    value: input.simultaneityFactor,
    unit: 'نسبة',
    category: 'مدخلات المستخدم',
    source: 'إدخال المستخدم',
    step: 0
  });
  if (input.availableRoofArea > 0) {
    wm.set('availableRoofArea', {
      label: 'مساحة السطح المتاحة',
      value: input.availableRoofArea,
      unit: 'م²',
      category: 'مدخلات المستخدم',
      source: 'إدخال المستخدم',
      step: 0
    });
  }
  if (input.budgetLimitUsd > 0) {
    wm.set('budgetLimitUsd', {
      label: 'سقف الميزانية المحدد',
      value: input.budgetLimitUsd,
      unit: 'USD',
      category: 'مدخلات المستخدم',
      source: 'إدخال المستخدم',
      step: 0
    });
  }

  const firedRuleIds = new Set();
  const trace = [];
  const warnings = [];
  const recommendations = [];
  const maxIterations = 50;

  let step = 0;
  let reachedFixpoint = false;

  while (step < maxIterations) {
    // 1. مرحلة المطابقة (Match): جمع جميع القواعد المنطبقة التي لم تشتعل بعد (Refractoriness)
    const agenda = rules.filter((rule) => {
      if (firedRuleIds.has(rule.id)) return false;
      return Boolean(rule.condition(wm));
    });

    if (agenda.length === 0) {
      reachedFixpoint = true;
      break;
    }

    // 2. مرحلة حل التعارض (Conflict Resolution): الأولوية الأعلى (Salience) ثم الترتيب الأبجدي للمعرف
    agenda.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.id.localeCompare(b.id);
    });

    const selectedRule = agenda[0];
    step += 1;
    firedRuleIds.add(selectedRule.id);

    // 3. مرحلة التنفيذ (Act): تنفيذ استنتاج القاعدة وتحديث ذاكرة العمل
    const result = selectedRule.action(wm) || {};
    const addedFacts = [];

    if (Array.isArray(result.facts)) {
      for (const f of result.facts) {
        wm.set(f.key, {
          label: f.label,
          value: f.value,
          unit: f.unit || '',
          category: f.category || selectedRule.category,
          source: selectedRule.id,
          step
        });
        addedFacts.push({
          key: f.key,
          label: f.label,
          value: f.value,
          unit: f.unit || ''
        });
      }
    }

    if (Array.isArray(result.warnings)) {
      for (const w of result.warnings) {
        warnings.push({ ...w, ruleId: selectedRule.id, step });
      }
    }

    if (Array.isArray(result.recommendations)) {
      for (const r of result.recommendations) {
        recommendations.push({ text: r, ruleId: selectedRule.id, step });
      }
    }

    trace.push({
      step,
      ruleId: selectedRule.id,
      ruleName: selectedRule.name,
      category: selectedRule.category,
      priority: selectedRule.priority,
      ifText: selectedRule.ifText,
      thenText: selectedRule.thenText,
      rationale: selectedRule.rationale,
      agendaSize: agenda.length,
      agendaCandidates: agenda.map((r) => `${r.id} (${r.priority})`),
      addedFacts,
      warningsAdded: (result.warnings || []).map((w) => w.title),
      recommendationsAdded: result.recommendations || [],
      explanation: result.explanation || selectedRule.thenText
    });
  }

  // بناء خريطة التفسير "كيف وصلنا لهذه النتيجة؟" (How Explanation Facility)
  const howKeys = [
    'dailyEnergyKwh',
    'peakLoadW',
    'peakSurgeW',
    'systemVoltage',
    'inverterSizeW',
    'inverterWaveform',
    'batteryActualKwh',
    'batteryActualAh',
    'panelCount',
    'requiredRoofAreaM2',
    'controllerType',
    'controllerAmps',
    'estimatedCostUsd'
  ];

  const howMap = {};
  for (const key of howKeys) {
    const fact = wm.get(key);
    if (!fact) continue;
    const ruleTrace = trace.find((t) => t.ruleId === fact.source);
    howMap[key] = {
      key,
      label: fact.label,
      value: fact.value,
      unit: fact.unit,
      derivedByRule: fact.source,
      step: fact.step,
      ruleName: ruleTrace ? ruleTrace.ruleName : 'إدخال المستخدم',
      ifText: ruleTrace ? ruleTrace.ifText : '',
      explanation: ruleTrace ? ruleTrace.explanation : '',
      rationale: ruleTrace ? ruleTrace.rationale : ''
    };
  }

  const unfiredRules = rules
    .filter((r) => !firedRuleIds.has(r.id))
    .map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      priority: r.priority,
      ifText: r.ifText,
      thenText: r.thenText,
      rationale: r.rationale
    }));

  const factsObj = wm.toPlainObject();

  return {
    meta: {
      engine: 'Forward-Chaining Inference Engine (Match → Conflict Resolution → Act)',
      conflictResolution: 'Priority (Salience) + Rule ID + Refractoriness',
      totalRules: rules.length,
      firedCount: trace.length,
      unfiredCount: unfiredRules.length,
      iterations: step,
      reachedFixpoint
    },
    input,
    summary: {
      dailyEnergyWh: factsObj.dailyEnergyWh,
      dailyEnergyKwh: factsObj.dailyEnergyKwh,
      connectedLoadW: factsObj.connectedLoadW,
      peakLoadW: factsObj.peakLoadW,
      peakSurgeW: factsObj.peakSurgeW,
      surgeMarginAddedW: factsObj.surgeMarginAddedW,
      loadClass: factsObj.loadClass,
      loadClassLabel: factsObj.loadClassLabel,
      systemVoltage: factsObj.systemVoltage,
      voltageReason: factsObj.voltageReason,
      inverterSizeW: factsObj.inverterSizeW,
      inverterSurgeRatingW: factsObj.inverterSurgeRatingW,
      inverterWaveform: factsObj.inverterWaveform,
      inverterSizingDriver: factsObj.inverterSizingDriver,
      batteryType: factsObj.batteryType,
      batteryLabel: factsObj.batteryLabel,
      batteryDod: factsObj.batteryDod,
      batteryEfficiency: factsObj.batteryEfficiency,
      batteryWhRequired: factsObj.batteryWhRequired,
      batteryKwhRequired: factsObj.batteryKwhRequired,
      batteryAhRequired: factsObj.batteryAhRequired,
      batteryActualAh: factsObj.batteryActualAh,
      batteryActualKwh: factsObj.batteryActualKwh,
      batteryUsableKwh: factsObj.batteryUsableKwh,
      batteryTotalUnits: factsObj.batteryTotalUnits,
      batteryConfigText: factsObj.batteryConfigText,
      systemEfficiency: factsObj.systemEfficiency,
      solarRequiredW: factsObj.solarRequiredW,
      panelWatts: factsObj.panelWatts,
      panelCount: factsObj.panelCount,
      installedPvW: factsObj.installedPvW,
      estimatedGenKwh: factsObj.estimatedGenKwh,
      requiredRoofAreaM2: factsObj.requiredRoofAreaM2,
      rawPanelAreaM2: factsObj.rawPanelAreaM2,
      controllerType: factsObj.controllerType,
      controllerMinAmps: factsObj.controllerMinAmps,
      controllerAmps: factsObj.controllerAmps,
      controllerAdvice: factsObj.controllerAdvice,
      maxDcCurrentA: factsObj.maxDcCurrentA,
      costBreakdown: {
        panels: factsObj.costPanelsUsd,
        batteries: factsObj.costBatteriesUsd,
        inverter: factsObj.costInverterUsd,
        controller: factsObj.costControllerUsd,
        bos: factsObj.costBosUsd
      },
      estimatedCostUsd: factsObj.estimatedCostUsd,
      estimated10YrCostUsd: factsObj.estimated10YrCostUsd,
      panelBrand: factsObj.panelBrand,
      panelBrandLabel: factsObj.panelBrandLabel,
      inverterBrand: factsObj.inverterBrand,
      inverterBrandLabel: factsObj.inverterBrandLabel,
      batteryBrand: factsObj.batteryBrand,
      batteryBrandLabel: factsObj.batteryBrandLabel
    },
    warnings,
    recommendations,
    workingMemory: wm.toArray(),
    trace,
    howMap,
    rulesStatus: rules.map((r) => {
      const firedEntry = trace.find((t) => t.ruleId === r.id);
      return {
        id: r.id,
        name: r.name,
        category: r.category,
        priority: r.priority,
        ifText: r.ifText,
        thenText: r.thenText,
        rationale: r.rationale,
        fired: Boolean(firedEntry),
        firedStep: firedEntry ? firedEntry.step : null,
        explanation: firedEntry ? firedEntry.explanation : null
      };
    }),
    unfiredRules
  };
}

/**
 * مقارنة مباشرة باستخدام نفس المحرك الخبير بين بطارية الليثيوم والرصاص الحمضي.
 */
export function compareBatteryTechnologies(rawInput) {
  const lithiumResult = runExpertSystem({ ...rawInput, batteryType: 'lithium' });
  const leadAcidResult = runExpertSystem({ ...rawInput, batteryType: 'lead_acid' });
  return {
    lithium: lithiumResult,
    lead_acid: leadAcidResult
  };
}
