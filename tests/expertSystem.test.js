import test from 'node:test';
import assert from 'node:assert/strict';
import { KNOWLEDGE_BASE_RULES } from '../src/knowledgeBase.js';
import { PRESET_SCENARIOS } from '../src/solarData.js';
import {
  compareBatteryTechnologies,
  runExpertSystem,
  validateAndNormalizeInput
} from '../src/inferenceEngine.js';

test('قاعدة المعرفة تحتوي على معرفات فريدة وصيغ IF/THEN مكتملة', () => {
  assert.ok(KNOWLEDGE_BASE_RULES.length >= 20, 'يجب أن تحتوي قاعدة المعرفة على 20 قاعدة على الأقل');
  const ids = new Set();
  for (const r of KNOWLEDGE_BASE_RULES) {
    assert.ok(!ids.has(r.id), `معرف قاعدة مكرر: ${r.id}`);
    ids.add(r.id);
    assert.ok(r.name && r.category && r.ifText && r.thenText && r.rationale);
    assert.equal(typeof r.condition, 'function');
    assert.equal(typeof r.action, 'function');
    assert.equal(typeof r.priority, 'number');
  }
});

test('المثال الجاهز (منزل متوسط): يحسب القيم كاملة ويصل لنقطة الثبات', () => {
  const res = runExpertSystem(PRESET_SCENARIOS.ready_medium.input);
  const s = res.summary;

  assert.equal(res.meta.reachedFixpoint, true);
  assert.ok(res.meta.firedCount >= 10);
  // حساب الطاقة اليدوي للمثال الجاهز:
  // LED: 8*12*6=576, Fridge: 180*10=1800, TV: 85*5=425, Fans: 2*65*7=910,
  // Router: 15*24=360, Laptop: 65*4=260, Washer: 450*1=450 => Total = 4781 Wh
  assert.equal(s.dailyEnergyWh, 4781);
  assert.equal(s.dailyEnergyKwh, 4.78);
  assert.equal(s.systemVoltage, 12); // الجهد يتبع الحمل المتزامن والإقلاع لا الطاقة اليومية وحدها
  assert.equal(s.loadClass, 'medium');
  assert.ok(s.inverterSizeW >= 1500);
  assert.match(s.inverterWaveform, /نقية/);
  assert.equal(s.controllerType, 'MPPT');
  assert.ok(s.panelCount >= 2);
  assert.ok(s.requiredRoofAreaM2 > s.rawPanelAreaM2);
  assert.ok(s.estimatedCostUsd > 0);
});

test('حمل صغير: يختار جهد 12V ومنظومة اقتصادية', () => {
  const res = runExpertSystem(PRESET_SCENARIOS.small_load.input);
  const s = res.summary;

  assert.equal(res.meta.reachedFixpoint, true);
  assert.equal(s.loadClass, 'small');
  assert.equal(s.systemVoltage, 12);
  assert.ok(s.dailyEnergyWh < 1500);
  assert.ok(s.inverterSizeW <= 1000);
  assert.ok(s.panelCount >= 1 && s.panelCount <= 2);
  assert.ok(res.trace.some((t) => t.ruleId === 'R12'));
  assert.ok(!res.trace.some((t) => t.ruleId === 'R10'));
  assert.ok(!res.trace.some((t) => t.ruleId === 'R11'));
});

test('حمل كبير: يختار جهد 48V ويطلق تحذير الأحمال الحثية الثقيلة', () => {
  const res = runExpertSystem(PRESET_SCENARIOS.large_load.input);
  const s = res.summary;

  assert.equal(res.meta.reachedFixpoint, true);
  assert.equal(s.loadClass, 'large');
  assert.equal(s.systemVoltage, 48);
  assert.ok(s.dailyEnergyWh > 7500);
  assert.ok(s.inverterSizeW >= 4000);
  assert.equal(s.controllerType, 'MPPT');
  assert.ok(res.trace.some((t) => t.ruleId === 'R10'));
  assert.ok(res.warnings.some((w) => w.code === 'HEAVY_INDUCTIVE'));
});

test('بطارية ليثيوم (LiFePO4): تطبق عمق تفريغ 80% وكفاءة 95%', () => {
  const res = runExpertSystem({
    ...PRESET_SCENARIOS.ready_medium.input,
    batteryType: 'lithium'
  });
  assert.equal(res.summary.batteryDod, 0.80);
  assert.equal(res.summary.batteryEfficiency, 0.95);
  assert.ok(res.trace.some((t) => t.ruleId === 'R20'));
  assert.ok(!res.trace.some((t) => t.ruleId === 'R21'));
});

test('بطارية رصاص حمضي (Lead-Acid): تطبق عمق تفريغ 50% وكفاءة 85%', () => {
  const res = runExpertSystem({
    ...PRESET_SCENARIOS.ready_medium.input,
    batteryType: 'lead_acid'
  });
  assert.equal(res.summary.batteryDod, 0.50);
  assert.equal(res.summary.batteryEfficiency, 0.85);
  assert.ok(res.trace.some((t) => t.ruleId === 'R21'));
  assert.ok(!res.trace.some((t) => t.ruleId === 'R20'));
  // للطاقة > 3 kWh مع رصاص يجب أن تشتعل توصية مقارنة الليثيوم R67
  assert.ok(res.trace.some((t) => t.ruleId === 'R67'));
});

test('مقارنة ليثيوم مقابل رصاص: الرصاص يحتاج سعة اسمية أكبر بكثير لنفس الأحمال', () => {
  const cmp = compareBatteryTechnologies(PRESET_SCENARIOS.ready_medium.input);
  assert.ok(
    cmp.lead_acid.summary.batteryWhRequired > cmp.lithium.summary.batteryWhRequired * 1.5,
    'سعة بطارية الرصاص المطلوبة يجب أن تكون أكبر بأكثر من 1.5 مرة من الليثيوم'
  );
  assert.ok(cmp.lead_acid.summary.batteryActualAh >= cmp.lithium.summary.batteryActualAh);
  assert.ok(cmp.lead_acid.summary.panelCount >= cmp.lithium.summary.panelCount);
});

test('هامش الإقلاع للأحمال الحثية: إضافة مضخة ماء يرفع قدرة الإنفرتر المطلوبة', () => {
  const baseInput = {
    sunHours: 5.5,
    autonomyDays: 1,
    batteryType: 'lithium',
    panelWatts: 550,
    simultaneityFactor: 0.9,
    appliances: [
      { name: 'إضاءة LED', count: 4, watts: 15, hours: 5, inductive: false, surgeFactor: 1.0, sensitive: false }
    ]
  };
  const withPumpInput = {
    ...baseInput,
    appliances: [
      ...baseInput.appliances,
      { name: 'مضخة ماء', count: 1, watts: 800, hours: 0.5, inductive: true, surgeFactor: 3.5, sensitive: false }
    ]
  };

  const resBase = runExpertSystem(baseInput);
  const resPump = runExpertSystem(withPumpInput);

  assert.equal(resBase.summary.surgeMarginAddedW, 0);
  assert.ok(resBase.trace.some((t) => t.ruleId === 'R04'));
  assert.equal(resPump.summary.surgeMarginAddedW, 2000); // 800 * (3.5 - 1)
  assert.ok(resPump.trace.some((t) => t.ruleId === 'R03'));
  assert.ok(resPump.summary.inverterSizeW > resBase.summary.inverterSizeW);
  assert.match(resPump.summary.inverterWaveform, /نقية/);
});

test('تحذيرات المساحة والميزانية والتيار المستمر وأيام الاحتياط وانخفاض الشمس', () => {
  const res = runExpertSystem({
    sunHours: 3.8,
    autonomyDays: 2.5,
    batteryType: 'lead_acid',
    panelWatts: 450,
    simultaneityFactor: 1.0,
    availableRoofArea: 4,
    budgetLimitUsd: 500,
    appliances: [
      { name: 'ثلاجة', count: 1, watts: 200, hours: 10, inductive: true, surgeFactor: 3.0, sensitive: false },
      { name: 'مكواة', count: 1, watts: 1000, hours: 1, inductive: false, surgeFactor: 1.0, sensitive: false }
    ]
  });

  const codes = res.warnings.map((w) => w.code);
  assert.ok(codes.includes('ROOF_AREA_LIMIT'), 'يجب إطلاق تحذير ضيق المساحة');
  assert.ok(codes.includes('BUDGET_EXCEEDED'), 'يجب إطلاق تحذير تجاوز الميزانية');
  assert.ok(codes.includes('HIGH_AUTONOMY_COST'), 'يجب إطلاق تحذير ارتفاع تكلفة أيام الاحتياط');
  assert.ok(codes.includes('LOW_PSH'), 'يجب إطلاق تحذير انخفاض ساعات الشمس');
});

test('ضمانات النظام الخبير: منع التكرار، احترام الأولوية، تتبع المصدر، ووحدة التفسير', () => {
  const res = runExpertSystem(PRESET_SCENARIOS.ready_medium.input);

  // منع التكرار (Refractoriness)
  const firedIds = res.trace.map((t) => t.ruleId);
  assert.equal(new Set(firedIds).size, firedIds.length, 'لا يجب أن تشتعل أي قاعدة أكثر من مرة');

  // تطابق عدد القواعد المشتعلة وغير المشتعلة مع إجمالي قاعدة المعرفة
  assert.equal(res.meta.firedCount + res.meta.unfiredCount, res.meta.totalRules);

  // كل حقيقة مستنتجة تحمل معرف قاعدة موجودة في trace
  const firedSet = new Set(firedIds);
  for (const fact of res.workingMemory) {
    if (fact.source !== 'إدخال المستخدم') {
      assert.ok(firedSet.has(fact.source), `مصدر الحقيقة ${fact.key} غير موجود في trace: ${fact.source}`);
    }
  }

  // خريطة التفسير (How Map) مرتبطة بقواعد مشتعلة فعلًا
  assert.ok(res.howMap.systemVoltage);
  assert.ok(firedSet.has(res.howMap.systemVoltage.derivedByRule));
  assert.ok(res.howMap.inverterSizeW);
  assert.ok(res.howMap.batteryActualKwh);
  assert.ok(res.howMap.panelCount);

  // حتمية النتائج (Deterministic)
  const res2 = runExpertSystem(PRESET_SCENARIOS.ready_medium.input);
  assert.deepEqual(res2.trace.map((t) => t.ruleId), firedIds);
  assert.deepEqual(res2.summary, res.summary);
});

test('منظم الشحن PWM للأحمال الصغيرة جدًا بألواح ≤ 200W وجهد 12V', () => {
  const res = runExpertSystem({
    sunHours: 6,
    autonomyDays: 1,
    batteryType: 'lead_acid',
    panelWatts: 150,
    simultaneityFactor: 1.0,
    appliances: [
      { name: 'إضاءة LED', count: 3, watts: 10, hours: 5, inductive: false, surgeFactor: 1.0, sensitive: false }
    ]
  });
  assert.equal(res.summary.systemVoltage, 12);
  assert.equal(res.summary.controllerType, 'PWM');
  assert.ok(res.trace.some((t) => t.ruleId === 'R43'));
  assert.match(res.summary.inverterWaveform, /معدلة/);
});

test('التحقق من المدخلات: رفض قائمة فارغة أو قيم سالبة أو ساعات شمس خاطئة', () => {
  const v1 = validateAndNormalizeInput({
    sunHours: 5.5,
    autonomyDays: 1,
    batteryType: 'lithium',
    panelWatts: 550,
    appliances: []
  });
  assert.equal(v1.valid, false);

  const v2 = validateAndNormalizeInput({
    sunHours: 20,
    autonomyDays: -1,
    batteryType: 'unknown',
    panelWatts: 10,
    appliances: [{ name: 'خطأ', count: 0, watts: -50, hours: 30 }]
  });
  assert.equal(v2.valid, false);
  assert.ok(v2.errors.length >= 4);

  assert.throws(() => runExpertSystem({ appliances: [] }));
});

test('المثال المعلوم: 3820Wh وذروة 440W يعطي 12V وإنفرتر 1000W ولوحين وبنكًا قريبًا من 5kWh', () => {
  const res = runExpertSystem({
    sunHours: 5.5, autonomyDays: 1, batteryType: 'lithium', panelWatts: 550,
    simultaneityFactor: 1.0,
    appliances: [
      { name: 'حمل أ', count: 1, watts: 200, hours: 10, inductive: false, surgeFactor: 1 },
      { name: 'حمل ب', count: 1, watts: 140, hours: 10, inductive: false, surgeFactor: 1 },
      { name: 'حمل ج', count: 1, watts: 100, hours: 4.2, inductive: false, surgeFactor: 1 }
    ]
  });
  assert.equal(res.summary.dailyEnergyWh, 3820);
  assert.equal(res.summary.peakLoadW, 440);
  assert.equal(res.summary.systemVoltage, 12);
  assert.equal(res.summary.inverterSizeW, 1000);
  assert.equal(res.summary.panelCount, 2);
  assert.ok(res.summary.batteryActualKwh >= 4.7 && res.summary.batteryActualKwh <= 5.6,
    `بنك البطاريات ${res.summary.batteryActualKwh}kWh يجب أن يكون قريبًا من 5kWh لا 9.6kWh`);
  assert.ok(res.summary.estimatedCostUsd < 1400,
    `تكلفة المثال بأسعار صنعاء ${res.summary.estimatedCostUsd}$ يجب ألا تكون مبالغًا فيها`);
});

test('اختيار الماركة يغيّر السعر: ماركات مشهورة أغلى من الاقتصادية', () => {
  const base = { ...PRESET_SCENARIOS.ready_medium.input };
  const eco = runExpertSystem({ ...base, panelBrand: 'generic', inverterBrand: 'generic', batteryBrand: 'generic' });
  const premium = runExpertSystem({ ...base, panelBrand: 'longi', inverterBrand: 'deye', batteryBrand: 'byd' });
  assert.match(premium.summary.panelBrandLabel, /LONGi/);
  assert.match(premium.summary.inverterBrandLabel, /Deye/);
  assert.match(premium.summary.batteryBrandLabel, /BYD/);
  assert.ok(premium.summary.estimatedCostUsd > eco.summary.estimatedCostUsd);
  assert.ok(premium.summary.costBreakdown.panels > eco.summary.costBreakdown.panels);
  assert.ok(premium.summary.costBreakdown.inverter > eco.summary.costBreakdown.inverter);
  assert.ok(premium.summary.costBreakdown.batteries > eco.summary.costBreakdown.batteries);
});
