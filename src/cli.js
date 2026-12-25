#!/usr/bin/env node
import { PRESET_SCENARIOS } from './solarData.js';
import { compareBatteryTechnologies, runExpertSystem } from './inferenceEngine.js';

const arg = process.argv[2] || 'ready_medium';

if (arg === '--compare') {
  const scenario = PRESET_SCENARIOS.ready_medium;
  const cmp = compareBatteryTechnologies(scenario.input);
  console.log(JSON.stringify({
    scenario: scenario.title,
    lithium: cmp.lithium.summary,
    lead_acid: cmp.lead_acid.summary
  }, null, 2));
  process.exit(0);
}

const scenario = PRESET_SCENARIOS[arg] || PRESET_SCENARIOS.ready_medium;
const result = runExpertSystem(scenario.input);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

const s = result.summary;
console.log('══════════════════════════════════════════════════════════════');
console.log(`النظام الخبير لتصميم منظومة الطاقة الشمسية المنزلية`);
console.log(`السيناريو: ${scenario.title}`);
console.log('══════════════════════════════════════════════════════════════');
console.log(`• الطاقة اليومية:        ${s.dailyEnergyKwh} kWh/يوم (${s.dailyEnergyWh} Wh)`);
console.log(`• مجموع الأحمال الموصولة: ${s.connectedLoadW} W`);
console.log(`• أقصى حمل متزامن:       ${s.peakLoadW} W`);
console.log(`• حمل الإقلاع الأقصى:    ${s.peakSurgeW} W (هامش إقلاع: +${s.surgeMarginAddedW} W)`);
console.log(`• تصنيف الحمل:           ${s.loadClassLabel}`);
console.log(`• جهد المنظومة:          ${s.systemVoltage} V DC`);
console.log(`• الإنفرتر المقترح:      ${s.inverterSizeW} W | ${s.inverterWaveform}`);
console.log(`• تقنية البطارية:        ${s.batteryLabel} (DoD=${Math.round(s.batteryDod * 100)}%)`);
console.log(`• سعة البطارية الفعلية:  ${s.batteryActualKwh} kWh (${s.batteryActualAh} Ah @ ${s.systemVoltage}V)`);
console.log(`• تكوين البطاريات:       ${s.batteryConfigText}`);
console.log(`• الكفاءة الكلية:        ${Math.round(s.systemEfficiency * 100)}%`);
console.log(`• الألواح الشمسية:       ${s.panelCount} × ${s.panelWatts} W = ${s.installedPvW} W`);
console.log(`• مساحة السطح المطلوبة:  ${s.requiredRoofAreaM2} م² (الألواح صافية: ${s.rawPanelAreaM2} م²)`);
console.log(`• منظم الشحن:            ${s.controllerType} ${s.controllerAmps} A (المطلوب: ${s.controllerMinAmps} A)`);
console.log(`• أقصى تيار مستمر:       ${s.maxDcCurrentA} A DC`);
console.log(`• الميزانية التقديرية:   $${s.estimatedCostUsd} (10 سنوات: $${s.estimated10YrCostUsd})`);
console.log('──────────────────────────────────────────────────────────────');
console.log(`محرك الاستدلال الأمامي: اشتعلت ${result.meta.firedCount} من أصل ${result.meta.totalRules} قاعدة | وصل لنقطة الثبات: ${result.meta.reachedFixpoint ? 'نعم' : 'لا'}`);
console.log('ترتيب اشتعال القواعد:');
for (const t of result.trace) {
  console.log(`  [${t.step}] ${t.ruleId} (أولوية ${t.priority}): ${t.ruleName}`);
}
if (result.warnings.length > 0) {
  console.log('──────────────────────────────────────────────────────────────');
  console.log(`تحذيرات (${result.warnings.length}):`);
  for (const w of result.warnings) {
    console.log(`  ⚠ [${w.ruleId}] ${w.title}: ${w.message}`);
  }
}
console.log('══════════════════════════════════════════════════════════════');
