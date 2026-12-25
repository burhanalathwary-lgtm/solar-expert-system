/**
 * قاعدة المعرفة (Knowledge Base) للنظام الخبير لتصميم منظومة الطاقة الشمسية.
 * كل قاعدة تمثل قاعدة إنتاجية صريحة (IF / THEN) مع أولوية (Salience) لحل التعارض
 * وتفسير عربي واضح يوضح لماذا اشتعلت القاعدة وما الحقائق التي استنتجتها.
 */

import {
  BATTERY_SPECS,
  BOS_PERCENTAGE,
  CONTROLLER_SAFETY_MARGIN,
  INVERTER_EFFICIENCY,
  INVERTER_SAFETY_MARGIN,
  PANEL_SPACING_MARGIN,
  STANDARD_CONTROLLER_AMPS,
  STANDARD_INVERTER_SIZES_W,
  SYSTEM_DERATE_FACTOR,
  estimatePanelAreaM2,
  pickStandardValue
} from './solarData.js';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

export const KNOWLEDGE_BASE_RULES = [
  // ── 1. تحليل الأحمال والطاقة ────────────────────────────────────────────────
  {
    id: 'R01',
    name: 'حساب الطاقة اليومية الكلية',
    category: 'تحليل الأحمال',
    priority: 100,
    ifText: 'إذا توفرت قائمة أجهزة منزلية صالحة (عدد ≥ 1 وقدرة > 0)',
    thenText: 'فاحسب الطاقة اليومية E_daily = Σ(العدد × القدرة × الساعات) بالكيلوواط-ساعة والواط-ساعة',
    rationale: 'تمثل الطاقة اليومية الأساس الهندسي لتحديد حجم الألواح الشمسية وسعة بنك البطاريات.',
    condition: (wm) => wm.has('appliances') && wm.getValue('appliances').length > 0 && !wm.has('dailyEnergyWh'),
    action: (wm) => {
      const appliances = wm.getValue('appliances');
      let totalWh = 0;
      let totalConnectedW = 0;
      let maxSingleW = 0;
      let inductiveCount = 0;
      let sensitiveCount = 0;
      let maxSurgeAdditionW = 0;
      let dominantSurgeAppliance = null;
      let heavyInductiveAppliances = [];

      for (const app of appliances) {
        const lineW = app.count * app.watts;
        const lineWh = lineW * app.hours;
        totalConnectedW += lineW;
        totalWh += lineWh;
        if (app.watts > maxSingleW) maxSingleW = app.watts;
        if (app.inductive) {
          inductiveCount += app.count;
          const sf = Number(app.surgeFactor) > 1 ? Number(app.surgeFactor) : 3.0;
          const surgeAdd = app.watts * (sf - 1);
          if (surgeAdd > maxSurgeAdditionW) {
            maxSurgeAdditionW = surgeAdd;
            dominantSurgeAppliance = `${app.name} (معامل إقلاع ×${sf})`;
          }
          if (app.watts >= 400) {
            heavyInductiveAppliances.push(app.name);
          }
        }
        if (app.sensitive) {
          sensitiveCount += app.count;
        }
      }

      const simFactor = wm.getValue('simultaneityFactor');
      const peakLoadW = Math.max(maxSingleW, totalConnectedW * simFactor);
      const dailyKwh = totalWh / 1000;

      return {
        facts: [
          { key: 'dailyEnergyWh', label: 'الطاقة اليومية المستهلكة', value: Math.round(totalWh), unit: 'Wh/يوم', category: 'الطاقة' },
          { key: 'dailyEnergyKwh', label: 'الطاقة اليومية (ك.و.س)', value: r2(dailyKwh), unit: 'kWh/يوم', category: 'الطاقة' },
          { key: 'connectedLoadW', label: 'مجموع القدرات الموصولة', value: Math.round(totalConnectedW), unit: 'W', category: 'الأحمال' },
          { key: 'peakLoadW', label: 'أقصى حمل تشغيلي متزامن', value: Math.round(peakLoadW), unit: 'W', category: 'الأحمال' },
          { key: 'maxSingleApplianceW', label: 'قدرة أكبر جهاز منفرد', value: Math.round(maxSingleW), unit: 'W', category: 'الأحمال' },
          { key: 'inductiveCount', label: 'عدد الأجهزة الحثية', value: inductiveCount, unit: 'جهاز', category: 'الأحمال' },
          { key: 'sensitiveCount', label: 'عدد الأجهزة الإلكترونية الحساسة', value: sensitiveCount, unit: 'جهاز', category: 'الأحمال' },
          { key: 'maxSurgeAdditionW', label: 'أكبر إضافة تيار إقلاع', value: Math.round(maxSurgeAdditionW), unit: 'W', category: 'الأحمال' },
          { key: 'dominantSurgeAppliance', label: 'الجهاز الأعلى في تيار الإقلاع', value: dominantSurgeAppliance || 'لا يوجد', unit: '', category: 'الأحمال' },
          { key: 'heavyInductiveAppliances', label: 'أحمال حثية ثقيلة (≥400W)', value: heavyInductiveAppliances, unit: '', category: 'الأحمال' }
        ],
        explanation: `تم جمع استهلاك ${appliances.length} بند أجهزة فبلغت الطاقة اليومية ${r2(dailyKwh)} kWh/يوم (${Math.round(totalWh)} Wh)، ومجموع القدرات ${Math.round(totalConnectedW)} W، وأقصى حمل متزامن ${Math.round(peakLoadW)} W عند معامل تزامن ${simFactor}.`
      };
    }
  },

  {
    id: 'R02',
    name: 'تصنيف شدة الحمل المنزلي',
    category: 'تحليل الأحمال',
    priority: 95,
    ifText: 'إذا تم حساب الطاقة اليومية وأقصى حمل متزامن',
    thenText: 'فصنّف المنظومة إلى: صغيرة أو متوسطة أو كبيرة لتوجيه قواعد الجهد والمكونات',
    rationale: 'تصنيف الحمل يسهّل اختيار فئة الجهد والمعدات والاحتياطات الهندسية المناسبة.',
    condition: (wm) => wm.has('dailyEnergyWh') && wm.has('peakLoadW') && !wm.has('loadClass'),
    action: (wm) => {
      const e = wm.getValue('dailyEnergyWh');
      const p = wm.getValue('peakLoadW');
      let loadClass = 'medium';
      let loadClassAr = 'حمل متوسط';
      if (p > 3200 || e > 7500) {
        loadClass = 'large';
        loadClassAr = 'حمل كبير';
      } else if (p <= 1200 && e <= 2500) {
        loadClass = 'small';
        loadClassAr = 'حمل صغير';
      }
      return {
        facts: [
          { key: 'loadClass', label: 'فئة الحمل (داخلي)', value: loadClass, unit: '', category: 'الأحمال' },
          { key: 'loadClassLabel', label: 'تصنيف الحمل المنزلي', value: loadClassAr, unit: '', category: 'الأحمال' }
        ],
        explanation: `بناءً على طاقة يومية ${Math.round(e)} Wh وأقصى حمل ${Math.round(p)} W تم تصنيف النظام ضمن فئة «${loadClassAr}».`
      };
    }
  },

  {
    id: 'R03',
    name: 'حساب حمل الإقلاع للأحمال الحثية',
    category: 'تحليل الأحمال',
    priority: 93,
    ifText: 'إذا وجدت أجهزة حثية (عددها ≥ 1)',
    thenText: 'فاحسب حمل الإقلاع P_surge = أقصى حمل متزامن + أكبر دفعة إقلاع (P × (معامل الإقلاع - 1))',
    rationale: 'المحركات والضواغط (ثلاجة، مضخة، مكيف) تسحب 2 إلى 3.5 أضعاف قدرتها الاسمية لحظة الإقلاع.',
    condition: (wm) => wm.has('inductiveCount') && wm.getValue('inductiveCount') > 0 && !wm.has('peakSurgeW'),
    action: (wm) => {
      const peak = wm.getValue('peakLoadW');
      const add = wm.getValue('maxSurgeAdditionW');
      const app = wm.getValue('dominantSurgeAppliance');
      const surge = peak + add;
      return {
        facts: [
          { key: 'hasInductiveLoads', label: 'وجود أحمال حثية', value: true, unit: '', category: 'الأحمال' },
          { key: 'peakSurgeW', label: 'حمل الإقلاع الأقصى (Surge)', value: Math.round(surge), unit: 'W', category: 'الأحمال' },
          { key: 'surgeMarginAddedW', label: 'هامش الإقلاع المضاف', value: Math.round(add), unit: 'W', category: 'الأحمال' }
        ],
        explanation: `رُصدت ${wm.getValue('inductiveCount')} أجهزة حثية؛ وأعلى دفعة بدء تشغيل هي من ${app} بقيمة +${Math.round(add)} W، ما رفع قدرة الإقلاع المطلوبة إلى ${Math.round(surge)} W.`
      };
    }
  },

  {
    id: 'R04',
    name: 'حمل الإقلاع للأحمال المقاومية فقط',
    category: 'تحليل الأحمال',
    priority: 92,
    ifText: 'إذا لم توجد أي أجهزة حثية (عددها = 0)',
    thenText: 'فاعتبر حمل الإقلاع مساويًا لأقصى حمل متزامن دون هامش محركات إضافي',
    rationale: 'الأحمال المقاومية والإلكترونية لا تولّد تيار بدء تشغيل حثي مرتفع.',
    condition: (wm) => wm.has('inductiveCount') && wm.getValue('inductiveCount') === 0 && !wm.has('peakSurgeW'),
    action: (wm) => {
      const peak = wm.getValue('peakLoadW');
      return {
        facts: [
          { key: 'hasInductiveLoads', label: 'وجود أحمال حثية', value: false, unit: '', category: 'الأحمال' },
          { key: 'peakSurgeW', label: 'حمل الإقلاع الأقصى (Surge)', value: Math.round(peak), unit: 'W', category: 'الأحمال' },
          { key: 'surgeMarginAddedW', label: 'هامش الإقلاع المضاف', value: 0, unit: 'W', category: 'الأحمال' }
        ],
        explanation: `لا توجد أجهزة حثية في القائمة، لذلك يساوي حمل الإقلاع الأقصى حمل التشغيل المتزامن (${Math.round(peak)} W).`
      };
    }
  },

  // ── 2. اختيار جهد المنظومة (12V / 24V / 48V) ─────────────────────────────
  {
    id: 'R10',
    name: 'اختيار جهد المنظومة 48V للأحمال الكبيرة',
    category: 'جهد المنظومة',
    priority: 90,
    ifText: 'إذا كان أقصى حمل متزامن > 2500 W أو حمل الإقلاع > 5000 W',
    thenText: 'فاختر جهد منظومة 48V لتقليل التيار المستمر والفواقد النحاسية وحجم الكوابل',
    rationale: 'رفع الجهد إلى 48V يخفض التيار إلى الربع مقارنة بـ 12V مما يقلل الحرارة وتكلفة الكوابل والقواطع.',
    condition: (wm) =>
      !wm.has('systemVoltage') &&
      wm.has('peakSurgeW') &&
      (wm.getValue('peakLoadW') > 2500 || wm.getValue('peakSurgeW') > 5000),
    action: (wm) => ({
      facts: [
        { key: 'systemVoltage', label: 'جهد المنظومة المختار', value: 48, unit: 'V DC', category: 'الجهد' },
        { key: 'voltageReason', label: 'سبب اختيار الجهد', value: 'حمل كبير أو طاقة يومية مرتفعة تتطلب خفض التيار المستمر', unit: '', category: 'الجهد' }
      ],
      explanation: `لأن أقصى حمل (${wm.getValue('peakLoadW')} W) أو الطاقة اليومية (${wm.getValue('dailyEnergyWh')} Wh) أو الإقلاع (${wm.getValue('peakSurgeW')} W) تجاوز عتبة 24V، اختير جهد 48V لضمان كفاءة وأمان التيار المستمر.`
    })
  },

  {
    id: 'R11',
    name: 'اختيار جهد المنظومة 24V للأحمال المتوسطة',
    category: 'جهد المنظومة',
    priority: 85,
    ifText: 'إذا لم يُختر 48V وكان أقصى حمل متزامن > 1000 W أو حمل الإقلاع > 2000 W',
    thenText: 'فاختر جهد منظومة 24V لموازنة التكلفة وتقليل التيار المستمر إلى النصف مقارنة بـ 12V',
    rationale: 'نظام 24V هو الخيار القياسي الأمثل للمنازل المتوسطة دون تعقيد 48V.',
    condition: (wm) =>
      !wm.has('systemVoltage') &&
      wm.has('peakSurgeW') &&
      (wm.getValue('peakLoadW') > 1000 || wm.getValue('peakSurgeW') > 2000),
    action: (wm) => ({
      facts: [
        { key: 'systemVoltage', label: 'جهد المنظومة المختار', value: 24, unit: 'V DC', category: 'الجهد' },
        { key: 'voltageReason', label: 'سبب اختيار الجهد', value: 'حمل متوسط؛ يوازن 24V بين التكلفة وخفض تيار البطارية', unit: '', category: 'الجهد' }
      ],
      explanation: `نظرًا لأن الحمل متوسط (${wm.getValue('peakLoadW')} W، وطاقة ${wm.getValue('dailyEnergyWh')} Wh)، اختير جهد 24V لتخفيض التيار المستمر إلى النصف مقارنة بنظام 12V.`
    })
  },

  {
    id: 'R12',
    name: 'اختيار جهد المنظومة 12V للأحمال الصغيرة',
    category: 'جهد المنظومة',
    priority: 80,
    ifText: 'إذا كان أقصى حمل متزامن ≤ 1000 W وحمل الإقلاع ≤ 2000 W، مهما كانت الطاقة اليومية',
    thenText: 'فاختر جهد منظومة 12V لسهولة التوسع البسيط وانخفاض تكلفة البدء',
    rationale: 'للأحمال الخفيفة يكفي نظام 12V باستخدام بطارية واحدة وكوابل قصيرة قياسية.',
    condition: (wm) =>
      !wm.has('systemVoltage') &&
      wm.has('peakSurgeW') &&
      wm.getValue('peakLoadW') <= 1000 &&
      wm.getValue('peakSurgeW') <= 2000,
    action: (wm) => ({
      facts: [
        { key: 'systemVoltage', label: 'جهد المنظومة المختار', value: 12, unit: 'V DC', category: 'الجهد' },
        { key: 'voltageReason', label: 'سبب اختيار الجهد', value: 'حمل صغير اقتصادي يناسبه نظام 12V القياسي', unit: '', category: 'الجهد' }
      ],
      explanation: `أقصى حمل متزامن (${wm.getValue('peakLoadW')} W) وحمل الإقلاع (${wm.getValue('peakSurgeW')} W) صغيران، فيكفي نظام 12V؛ الطاقة اليومية (${wm.getValue('dailyEnergyWh')} Wh) تؤثر في سعة البطارية وعدد الألواح لا في جهد المنظومة وحده.`
    })
  },

  // ── 3. خصائص البطارية وكفاءة المنظومة ─────────────────────────────────────
  {
    id: 'R20',
    name: 'تطبيق معاملات بطارية الليثيوم (LiFePO4)',
    category: 'البطارية',
    priority: 88,
    ifText: 'إذا كان نوع البطارية المختار هو ليثيوم (LiFePO4)',
    thenText: 'فاعتمد عمق تفريغ DoD = 80% وكفاءة بطارية 95% وكفاءة شحن 96%',
    rationale: 'بطاريات LiFePO4 توفر عمرًا تشغيليًا طويلًا وتسمح بتفريغ أعمق بكثير من الرصاص دون تلف سريع.',
    condition: (wm) => wm.getValue('batteryType') === 'lithium' && !wm.has('batteryDod'),
    action: () => {
      const spec = BATTERY_SPECS.lithium;
      return {
        facts: [
          { key: 'batteryLabel', label: 'تقنية البطارية المعتمدة', value: spec.label, unit: '', category: 'البطارية' },
          { key: 'batteryDod', label: 'عمق التفريغ المسموح (DoD)', value: spec.dod, unit: 'نسبة', category: 'البطارية' },
          { key: 'batteryEfficiency', label: 'كفاءة التفريغ للبطارية', value: spec.efficiency, unit: 'نسبة', category: 'البطارية' },
          { key: 'chargeEfficiency', label: 'كفاءة الشحن', value: spec.chargeEfficiency, unit: 'نسبة', category: 'البطارية' },
          { key: 'batteryCycleLife', label: 'العمر التقديري بالدورات', value: spec.cycleLife, unit: '', category: 'البطارية' },
          { key: 'batteryCostPerKwh', label: 'سعر الكيلوواط-ساعة التقديري', value: spec.costPerKwhUsd, unit: 'USD/kWh', category: 'البطارية' }
        ],
        recommendations: [
          'استخدم نظام إدارة بطارية (BMS) مدمج مع حماية من الحرارة والشحن الزائد والتفريغ العميق، وتجنب الشحن عند حرارة دون 0°م.'
        ],
        explanation: 'تم اختيار تقنية LiFePO4، لذا طُبق عمق تفريغ 80% وكفاءة 95%، مما يقلص السعة الاسمية المطلوبة للبطارية بشكل ملموس.'
      };
    }
  },

  {
    id: 'R21',
    name: 'تطبيق معاملات بطارية الرصاص الحمضي (AGM/Gel)',
    category: 'البطارية',
    priority: 88,
    ifText: 'إذا كان نوع البطارية المختار هو رصاص حمضي (AGM/Gel/Lead-Acid)',
    thenText: 'فاعتمد عمق تفريغ DoD = 50% وكفاءة بطارية 85% وكفاءة شحن 86%',
    rationale: 'تفريغ بطاريات الرصاص لأكثر من 50% يسرّع التلف والكبرتة ويخفض عدد الدورات بشدة.',
    condition: (wm) => wm.getValue('batteryType') === 'lead_acid' && !wm.has('batteryDod'),
    action: () => {
      const spec = BATTERY_SPECS.lead_acid;
      return {
        facts: [
          { key: 'batteryLabel', label: 'تقنية البطارية المعتمدة', value: spec.label, unit: '', category: 'البطارية' },
          { key: 'batteryDod', label: 'عمق التفريغ المسموح (DoD)', value: spec.dod, unit: 'نسبة', category: 'البطارية' },
          { key: 'batteryEfficiency', label: 'كفاءة التفريغ للبطارية', value: spec.efficiency, unit: 'نسبة', category: 'البطارية' },
          { key: 'chargeEfficiency', label: 'كفاءة الشحن', value: spec.chargeEfficiency, unit: 'نسبة', category: 'البطارية' },
          { key: 'batteryCycleLife', label: 'العمر التقديري بالدورات', value: spec.cycleLife, unit: '', category: 'البطارية' },
          { key: 'batteryCostPerKwh', label: 'سعر الكيلوواط-ساعة التقديري', value: spec.costPerKwhUsd, unit: 'USD/kWh', category: 'البطارية' }
        ],
        recommendations: [
          'ضع بطاريات الرصاص في مكان بارد وجيد التهوية وبعيد عن الشمس المباشرة، وحافظ على شحنها الكامل لتفادي الكبرتة.'
        ],
        explanation: 'تم اختيار بطارية رصاص حمضي، لذا قُيّد عمق التفريغ عند 50% مع كفاءة 85% لحماية عمر البطارية.'
      };
    }
  },

  {
    id: 'R22',
    name: 'تحجيم بنك البطاريات وتوزيع الربط',
    category: 'البطارية',
    priority: 74,
    ifText: 'إذا عُرف جهد المنظومة والطاقة اليومية وأيام الاحتياط وعمق التفريغ وكفاءة البطارية',
    thenText: 'فاحسب سعة البطارية بالـ kWh والـ Ah واقترح عدد البطاريات تواليًا وتوازيًا',
    rationale: 'تُضرب الطاقة اليومية في أيام الاحتياط وتُقسم على كفاءة الإنفرتر والبطارية وعمق التفريغ المسموح.',
    condition: (wm) =>
      wm.has('systemVoltage') &&
      wm.has('dailyEnergyWh') &&
      wm.has('batteryDod') &&
      wm.has('batteryEfficiency') &&
      !wm.has('batteryAhRequired'),
    action: (wm) => {
      const eDaily = wm.getValue('dailyEnergyWh');
      const days = wm.getValue('autonomyDays');
      const vSys = wm.getValue('systemVoltage');
      const dod = wm.getValue('batteryDod');
      const effB = wm.getValue('batteryEfficiency');
      const effInv = INVERTER_EFFICIENCY;

      const requiredNominalWh = (eDaily * days) / (effInv * dod); // كفاءة البطارية تُحسب في الشحن/الألواح لا تُضاعف هنا
      const requiredAh = requiredNominalWh / vSys;

      const seriesUnits = vSys / 12;
      // وحدات قياسية أدق حتى لا يقفز البنك إلى ضعف الحاجة عند التقريب
      const unitOptions = [50, 100, 150, 200, 250, 300];
      let unitAh = 200;
      let parallelStrings = Math.max(1, Math.ceil(requiredAh / unitAh));
      let bestActualAh = parallelStrings * unitAh;
      for (const option of unitOptions) {
        const strings = Math.max(1, Math.ceil(requiredAh / option));
        const actual = strings * option;
        // أقرب سعة مع تفضيل عدد وحدات أقل عند تقارب السعة
        if (actual + strings * 2 < bestActualAh + parallelStrings * 2) {
          bestActualAh = actual;
          unitAh = option;
          parallelStrings = strings;
        }
      }
      const actualBankAh = parallelStrings * unitAh;
      const actualBankKwh = (actualBankAh * vSys) / 1000;
      const total12vUnits = seriesUnits * parallelStrings;
      const usableBankKwh = actualBankKwh * dod;

      const configText = `${seriesUnits} توالي × ${parallelStrings} توازي (وحدات 12V/${unitAh}Ah) = ${total12vUnits} بطارية`;

      return {
        facts: [
          { key: 'inverterEfficiency', label: 'كفاءة الإنفرتر المعتمدة', value: effInv, unit: 'نسبة', category: 'الإنفرتر' },
          { key: 'batteryWhRequired', label: 'السعة الاسمية المطلوبة للبطارية', value: Math.round(requiredNominalWh), unit: 'Wh', category: 'البطارية' },
          { key: 'batteryKwhRequired', label: 'السعة الاسمية المطلوبة (ك.و.س)', value: r2(requiredNominalWh / 1000), unit: 'kWh', category: 'البطارية' },
          { key: 'batteryAhRequired', label: 'السعة المطلوبة عند جهد المنظومة', value: r1(requiredAh), unit: 'Ah', category: 'البطارية' },
          { key: 'batteryUnitAh', label: 'سعة الوحدة القياسية المقترحة', value: unitAh, unit: 'Ah (12V)', category: 'البطارية' },
          { key: 'batterySeriesUnits', label: 'عدد البطاريات على التوالي', value: seriesUnits, unit: 'بطارية', category: 'البطارية' },
          { key: 'batteryParallelStrings', label: 'عدد السلاسل على التوازي', value: parallelStrings, unit: 'سلسلة', category: 'البطارية' },
          { key: 'batteryTotalUnits', label: 'إجمالي وحدات البطارية (12V)', value: total12vUnits, unit: 'بطارية', category: 'البطارية' },
          { key: 'batteryActualAh', label: 'السعة الفعلية لبنك البطاريات', value: actualBankAh, unit: 'Ah', category: 'البطارية' },
          { key: 'batteryActualKwh', label: 'الطاقة الاسمية الفعلية للبنك', value: r2(actualBankKwh), unit: 'kWh', category: 'البطارية' },
          { key: 'batteryUsableKwh', label: 'الطاقة القابلة للاستخدام فعليًا', value: r2(usableBankKwh), unit: 'kWh', category: 'البطارية' },
          { key: 'batteryConfigText', label: 'تكوين الربط المقترح', value: configText, unit: '', category: 'البطارية' }
        ],
        explanation: `حُسبت السعة الاسمية = (${Math.round(eDaily)} × ${days}) ÷ (${effInv} × ${dod}) = ${r2(requiredNominalWh / 1000)} kWh (${r1(requiredAh)} Ah عند ${vSys}V)، وقُرّبت لأقرب بنك قياسي ${actualBankAh} Ah (${configText}) دون مضاعفة الحاجة.`
      };
    }
  },

  // ── 4. تحجيم الإنفرتر وشكل الموجة ─────────────────────────────────────────
  {
    id: 'R30',
    name: 'تحجيم الإنفرتر مع هامش التشغيل المستمر والإقلاع',
    category: 'الإنفرتر',
    priority: 76,
    ifText: 'إذا تم حساب أقصى حمل متزامن وحمل الإقلاع الأقصى',
    thenText: 'فاختر قدرة الإنفرتر القياسية الأكبر من max(1.25 × أقصى حمل، حمل الإقلاع ÷ 2)',
    rationale: 'يحتاج الإنفرتر إلى هامش مستمر 25% لعدم العمل عند الحد الأقصى، كما يجب ألا يتجاوز حمل الإقلاع ضعف قدرته الاسمية.',
    condition: (wm) => wm.has('peakLoadW') && wm.has('peakSurgeW') && !wm.has('inverterSizeW'),
    action: (wm) => {
      const peak = wm.getValue('peakLoadW');
      const surge = wm.getValue('peakSurgeW');
      const minByContinuous = peak * INVERTER_SAFETY_MARGIN;
      const minBySurge = surge / 2;
      const requiredW = Math.max(minByContinuous, minBySurge);
      const selectedW = pickStandardValue(requiredW, STANDARD_INVERTER_SIZES_W);
      const inverterSurgeRatingW = selectedW * 2;
      const surgeConstrained = minBySurge > minByContinuous;

      return {
        facts: [
          { key: 'inverterMinContinuousW', label: 'أدنى قدرة إنفرتر للحمل المستمر', value: Math.round(minByContinuous), unit: 'W', category: 'الإنفرتر' },
          { key: 'inverterMinBySurgeW', label: 'أدنى قدرة إنفرتر حسب هامش الإقلاع', value: Math.round(minBySurge), unit: 'W', category: 'الإنفرتر' },
          { key: 'inverterRequiredW', label: 'القدرة الدنيا المطلوبة للإنفرتر', value: Math.round(requiredW), unit: 'W', category: 'الإنفرتر' },
          { key: 'inverterSizeW', label: 'الإنفرتر القياسي المقترح', value: selectedW, unit: 'W', category: 'الإنفرتر' },
          { key: 'inverterSurgeRatingW', label: 'قدرة الإقلاع اللحظية للإنفرتر (×2)', value: inverterSurgeRatingW, unit: 'W', category: 'الإنفرتر' },
          { key: 'inverterSizingDriver', label: 'العامل الحاكم لحجم الإنفرتر', value: surgeConstrained ? 'هامش إقلاع الأحمال الحثية' : 'الحمل المستمر + هامش 25%', unit: '', category: 'الإنفرتر' }
        ],
        explanation: surgeConstrained
          ? `فرض تيار إقلاع الأحمال الحثية (${Math.round(surge)} W) رفع قدرة الإنفرتر إلى ${selectedW} W (لأن ${Math.round(minBySurge)} W أكبر من هامش التشغيل المستمر ${Math.round(minByContinuous)} W).`
          : `اختير إنفرتر قياسي بقدرة ${selectedW} W لتغطية الحمل المتزامن مع هامش أمان 25% (${Math.round(minByContinuous)} W) وقدرة إقلاع لحظية ${inverterSurgeRatingW} W.`
      };
    }
  },

  {
    id: 'R31',
    name: 'إلزامية موجة جيبية نقية (Pure Sine Wave)',
    category: 'الإنفرتر',
    priority: 72,
    ifText: 'إذا وجدت أجهزة حثية أو أجهزة إلكترونية حساسة أو كان أقصى حمل ≥ 1000 W',
    thenText: 'فأوصِ بإنفرتر موجة جيبية نقية (Pure Sine Wave)',
    rationale: 'الموجة المعدلة قد تسبب سخونة المحركات وضوضاء واهتزازات أو تلف مزودات الطاقة الحساسة.',
    condition: (wm) =>
      wm.has('peakLoadW') &&
      !wm.has('inverterWaveform') &&
      (wm.getValue('inductiveCount') > 0 || wm.getValue('sensitiveCount') > 0 || wm.getValue('peakLoadW') >= 1000),
    action: (wm) => ({
      facts: [
        { key: 'inverterWaveform', label: 'نوع موجة الإنفرتر المطلوبة', value: 'موجة جيبية نقية (Pure Sine Wave)', unit: '', category: 'الإنفرتر' }
      ],
      explanation: `لوجود ${wm.getValue('inductiveCount')} جهاز حثي و${wm.getValue('sensitiveCount')} جهاز حساس (أو حمل ≥ 1000 W)، يُلزم باستخدام إنفرتر موجة جيبية نقية لحماية المحركات والإلكترونيات.`
    })
  },

  {
    id: 'R32',
    name: 'سماح بموجة جيبية معدلة للأحمال البسيطة',
    category: 'الإنفرتر',
    priority: 70,
    ifText: 'إذا لم توجد أجهزة حثية ولا حساسة وكان أقصى حمل < 1000 W',
    thenText: 'فيُقبل استخدام موجة جيبية معدلة مع تفضيل النقية للتوسع المستقبلي',
    rationale: 'الأحمال المقاومية الخفيفة تعمل على الموجة المعدلة دون مشاكل تُذكر.',
    condition: (wm) =>
      wm.has('peakLoadW') &&
      !wm.has('inverterWaveform') &&
      wm.getValue('inductiveCount') === 0 &&
      wm.getValue('sensitiveCount') === 0 &&
      wm.getValue('peakLoadW') < 1000,
    action: () => ({
      facts: [
        { key: 'inverterWaveform', label: 'نوع موجة الإنفرتر المطلوبة', value: 'موجة معدلة مقبولة (ويُفضل نقية)', unit: '', category: 'الإنفرتر' }
      ],
      explanation: 'جميع الأحمال بسيطة ومقاومية وأقل من 1000 W، لذا يمكن استخدام إنفرتر موجة معدلة اقتصاديًا مع بقاء الموجة النقية خيارًا أفضل.'
    })
  },

  // ── 5. تحجيم الألواح الشمسية ومساحة السطح ومنظم الشحن ────────────────────
  {
    id: 'R40',
    name: 'حساب الكفاءة الكلية لمسار الألواح الشمسية',
    category: 'الألواح الشمسية',
    priority: 75,
    ifText: 'إذا توفرت كفاءة الشحن للبطارية',
    thenText: 'فاحسب كفاءة المنظومة η_sys = كفاءة الإنفرتر (0.92) × كفاءة الشحن × معامل الفواقد البيئية (0.82)',
    rationale: 'يأخذ معامل الفواقد في الحسبان الحرارة، الغبار، هبوط الجهد في الكوابل، وفقد عدم تطابق الألواح.',
    condition: (wm) => wm.has('chargeEfficiency') && !wm.has('systemEfficiency'),
    action: (wm) => {
      const chgEff = wm.getValue('chargeEfficiency');
      const totalEff = INVERTER_EFFICIENCY * chgEff * SYSTEM_DERATE_FACTOR;
      return {
        facts: [
          { key: 'derateFactor', label: 'معامل الفواقد البيئية والكوابل', value: SYSTEM_DERATE_FACTOR, unit: 'نسبة', category: 'الألواح' },
          { key: 'systemEfficiency', label: 'الكفاءة الكلية للمنظومة (η_sys)', value: r2(totalEff), unit: 'نسبة', category: 'الألواح' }
        ],
        explanation: `حُسبت الكفاءة الكلية η_sys = ${INVERTER_EFFICIENCY} × ${chgEff} × ${SYSTEM_DERATE_FACTOR} = ${r2(totalEff)} (${Math.round(totalEff * 100)}%).`
      };
    }
  },

  {
    id: 'R41',
    name: 'حساب عدد الألواح الشمسية ومساحة السطح',
    category: 'الألواح الشمسية',
    priority: 73,
    ifText: 'إذا عُرفت الطاقة اليومية وساعات الشمس الفعالة والكفاءة الكلية وقدرة اللوح',
    thenText: 'فاحسب عدد الألواح المطلوب وإنتاجها اليومي ومساحة السطح مع هامش 20% للتثبيت والممرات',
    rationale: 'يجب تعويض كامل الطاقة اليومية خلال ساعات الذروة الشمسية الفعالة مع مراعاة جميع الفواقد.',
    condition: (wm) =>
      wm.has('dailyEnergyWh') &&
      wm.has('sunHours') &&
      wm.has('systemEfficiency') &&
      !wm.has('panelCount'),
    action: (wm) => {
      const eDaily = wm.getValue('dailyEnergyWh');
      const psh = wm.getValue('sunHours');
      const effSys = wm.getValue('systemEfficiency');
      const panelW = wm.getValue('panelWatts');

      const requiredPvW = eDaily / (psh * effSys);
      const panelCount = Math.max(1, Math.ceil(requiredPvW / panelW));
      const installedPvW = panelCount * panelW;
      const estimatedGenWh = installedPvW * psh * effSys;
      const singlePanelArea = estimatePanelAreaM2(panelW);
      const rawPanelArea = panelCount * singlePanelArea;
      const requiredRoofArea = rawPanelArea * PANEL_SPACING_MARGIN;

      return {
        facts: [
          { key: 'solarRequiredW', label: 'قدرة الألواح المطلوبة نظريًا', value: Math.round(requiredPvW), unit: 'W', category: 'الألواح' },
          { key: 'panelCount', label: 'عدد الألواح الشمسية المطلوب', value: panelCount, unit: 'لوح', category: 'الألواح' },
          { key: 'installedPvW', label: 'إجمالي قدرة الألواح المركّبة', value: installedPvW, unit: 'W', category: 'الألواح' },
          { key: 'estimatedGenKwh', label: 'الإنتاج اليومي المتوقع صافيًا', value: r2(estimatedGenWh / 1000), unit: 'kWh/يوم', category: 'الألواح' },
          { key: 'singlePanelAreaM2', label: 'المساحة التقديرية للوح الواحد', value: singlePanelArea, unit: 'م²', category: 'المساحة' },
          { key: 'rawPanelAreaM2', label: 'مساحة الألواح الصافية', value: r1(rawPanelArea), unit: 'م²', category: 'المساحة' },
          { key: 'requiredRoofAreaM2', label: 'مساحة السطح المطلوبة (+20% ممرات)', value: r1(requiredRoofArea), unit: 'م²', category: 'المساحة' }
        ],
        explanation: `يلزم قدرة شمسية ${Math.round(requiredPvW)} W = ${Math.round(eDaily)} ÷ (${psh} × ${effSys})، أي ${panelCount} لوح × ${panelW} W = ${installedPvW} W بمساحة سطح تقديرية ${r1(requiredRoofArea)} م².`
      };
    }
  },

  {
    id: 'R42',
    name: 'اختيار منظم شحن MPPT',
    category: 'منظم الشحن',
    priority: 68,
    ifText: 'إذا كان جهد المنظومة ≥ 24V أو قدرة الألواح ≥ 400 W أو قدرة اللوح الواحد ≥ 350 W',
    thenText: 'فاختر منظم شحن MPPT وحجّمه بـ I = (قدرة الألواح ÷ جهد المنظومة) × 1.25',
    rationale: 'منظمات MPPT تتبع نقطة القدرة العظمى وتستخلص طاقة أعلى بنسبة 15–25% وتدعم ألواح الجهد العالي.',
    condition: (wm) =>
      wm.has('installedPvW') &&
      wm.has('systemVoltage') &&
      !wm.has('controllerType') &&
      (wm.getValue('systemVoltage') >= 24 || wm.getValue('installedPvW') >= 400 || wm.getValue('panelWatts') >= 350),
    action: (wm) => {
      const pv = wm.getValue('installedPvW');
      const vSys = wm.getValue('systemVoltage');
      const reqA = (pv / vSys) * CONTROLLER_SAFETY_MARGIN;
      const selectedA = pickStandardValue(reqA, STANDARD_CONTROLLER_AMPS);
      const unitsNote = reqA > 120
        ? `يُنصح بتوزيعها على ${Math.ceil(reqA / 80)} منظمات MPPT بسعة 80A بالتوازي`
        : `منظم واحد MPPT بسعة ${selectedA}A`;

      return {
        facts: [
          { key: 'controllerType', label: 'نوع منظم الشحن', value: 'MPPT', unit: '', category: 'منظم الشحن' },
          { key: 'controllerMinAmps', label: 'أدنى تيار مطلوب لمنظم الشحن', value: r1(reqA), unit: 'A', category: 'منظم الشحن' },
          { key: 'controllerAmps', label: 'سعة منظم الشحن القياسية', value: selectedA, unit: 'A', category: 'منظم الشحن' },
          { key: 'controllerAdvice', label: 'تكوين منظم الشحن', value: unitsNote, unit: '', category: 'منظم الشحن' }
        ],
        explanation: `بما أن القدرة ${pv} W عند جهد ${vSys}V أو الألواح بقدرة ${wm.getValue('panelWatts')} W، يُوصى بمنظم MPPT لرفع كفاءة الاستخلاص، وتياره المطلوب ${r1(reqA)} A (القياسي: ${selectedA} A).`
      };
    }
  },

  {
    id: 'R43',
    name: 'قبول منظم شحن PWM للأنظمة الصغيرة جدًا',
    category: 'منظم الشحن',
    priority: 65,
    ifText: 'إذا كان جهد المنظومة 12V وقدرة الألواح < 400 W وقدرة اللوح < 350 W',
    thenText: 'فيُقبل منظم PWM لتوفير التكلفة مع بقاء MPPT أفضل في الكفاءة',
    rationale: 'في الأنظمة الصغيرة جدًا بجهد 12V تكون جدوى فرق سعر MPPT محدودة.',
    condition: (wm) =>
      wm.has('installedPvW') &&
      wm.has('systemVoltage') &&
      !wm.has('controllerType') &&
      wm.getValue('systemVoltage') === 12 &&
      wm.getValue('installedPvW') < 400 &&
      wm.getValue('panelWatts') < 350,
    action: (wm) => {
      const pv = wm.getValue('installedPvW');
      const vSys = wm.getValue('systemVoltage');
      const reqA = (pv / vSys) * CONTROLLER_SAFETY_MARGIN;
      const selectedA = pickStandardValue(reqA, STANDARD_CONTROLLER_AMPS);
      return {
        facts: [
          { key: 'controllerType', label: 'نوع منظم الشحن', value: 'PWM', unit: '', category: 'منظم الشحن' },
          { key: 'controllerMinAmps', label: 'أدنى تيار مطلوب لمنظم الشحن', value: r1(reqA), unit: 'A', category: 'منظم الشحن' },
          { key: 'controllerAmps', label: 'سعة منظم الشحن القياسية', value: selectedA, unit: 'A', category: 'منظم الشحن' },
          { key: 'controllerAdvice', label: 'تكوين منظم الشحن', value: `منظم PWM بسعة ${selectedA}A (أو ترقية لـ MPPT)`, unit: '', category: 'منظم الشحن' }
        ],
        explanation: `النظام صغير جدًا (${pv} W عند 12V) لذا يكفي منظم PWM بسعة ${selectedA} A اقتصاديًا.`
      };
    }
  },

  // ── 6. حساب التيار المستمر والتكلفة والميزانية ────────────────────────────
  {
    id: 'R50',
    name: 'حساب أقصى تيار مستمر في جانب البطارية',
    category: 'السلامة الكهربائية',
    priority: 62,
    ifText: 'إذا عُرف أقصى حمل متزامن وجهد المنظومة',
    thenText: 'فاحسب التيار المستمر I_DC = P_peak ÷ (η_inv × V_sys)',
    rationale: 'معرفة التيار المستمر ضرورية لاختيار مقطع الكابل والفيوز والقاطع DC الصحيح.',
    condition: (wm) => wm.has('peakLoadW') && wm.has('systemVoltage') && !wm.has('maxDcCurrentA'),
    action: (wm) => {
      const peak = wm.getValue('peakLoadW');
      const vSys = wm.getValue('systemVoltage');
      const iDc = peak / (INVERTER_EFFICIENCY * vSys);
      return {
        facts: [
          { key: 'maxDcCurrentA', label: 'أقصى تيار مستمر عند البطارية', value: r1(iDc), unit: 'A DC', category: 'السلامة' }
        ],
        explanation: `التيار المستمر المتوقع عند أقصى حمل متزامن هو ${r1(iDc)} A عند جهد ${vSys}V.`
      };
    }
  },

  {
    id: 'R51',
    name: 'تقدير التكلفة الكلية للمنظومة (USD)',
    category: 'الميزانية',
    priority: 60,
    ifText: 'إذا اكتمل تحجيم الألواح والإنفرتر والبطاريات ومنظم الشحن',
    thenText: 'فاحسب الميزانية التقديرية بأسعار سوق صنعاء المرجعية موزعة على الألواح والبطاريات والإنفرتر والمنظم وملحقات التركيب (10%)',
    rationale: 'التقدير الأولي يساعد المستخدم على مقارنة الخيارات (مثل ليثيوم مقابل رصاص) والتخطيط المالي.',
    condition: (wm) =>
      wm.has('installedPvW') &&
      wm.has('batteryActualKwh') &&
      wm.has('inverterSizeW') &&
      wm.has('controllerAmps') &&
      !wm.has('estimatedCostUsd'),
    action: (wm) => {
      const pvW = wm.getValue('installedPvW');
      const battKwh = wm.getValue('batteryActualKwh');
      const costPerKwh = wm.getValue('batteryCostPerKwh');
      const invW = wm.getValue('inverterSizeW');
      const ccType = wm.getValue('controllerType');
      const ccA = wm.getValue('controllerAmps');

      const panelsCost = Math.round(pvW * 0.16 * (wm.getValue('panelBrandFactor') || 1)); // سعر صنعاء × معامل الماركة
      const batteriesCost = Math.round(battKwh * costPerKwh * (wm.getValue('batteryBrandFactor') || 1));
      const inverterCost = Math.round((50 + invW * 0.06) * (wm.getValue('inverterBrandFactor') || 1));
      const controllerCost = ccType === 'MPPT'
        ? Math.max(35, Math.round(ccA * 1.2))
        : Math.max(20, Math.round(ccA * 0.7));
      const hardwareSubtotal = panelsCost + batteriesCost + inverterCost + controllerCost;
      const bosCost = Math.round(hardwareSubtotal * BOS_PERCENTAGE);
      const totalCost = hardwareSubtotal + bosCost;

      const bType = wm.getValue('batteryType');
      const tenYearCost = bType === 'lead_acid'
        ? totalCost + Math.round(batteriesCost * 2) // تقدير استبدال مرتين خلال ~10 سنوات
        : totalCost;

      return {
        facts: [
          { key: 'costPanelsUsd', label: `تكلفة الألواح (${wm.getValue('panelBrandLabel') || 'اقتصادية'})`, value: panelsCost, unit: 'USD', category: 'الميزانية' },
          { key: 'costBatteriesUsd', label: `تكلفة البطاريات (${wm.getValue('batteryBrandLabel') || 'اقتصادية'})`, value: batteriesCost, unit: 'USD', category: 'الميزانية' },
          { key: 'costInverterUsd', label: `تكلفة الإنفرتر (${wm.getValue('inverterBrandLabel') || 'اقتصادي'})`, value: inverterCost, unit: 'USD', category: 'الميزانية' },
          { key: 'costControllerUsd', label: 'تكلفة منظم الشحن التقديرية', value: controllerCost, unit: 'USD', category: 'الميزانية' },
          { key: 'costBosUsd', label: 'الكوابل والقواعد والقواطع والتركيب (10%)', value: bosCost, unit: 'USD', category: 'الميزانية' },
          { key: 'estimatedCostUsd', label: 'إجمالي الميزانية التقديرية', value: totalCost, unit: 'USD', category: 'الميزانية' },
          { key: 'estimated10YrCostUsd', label: 'التكلفة التقديرية على مدى 10 سنوات', value: tenYearCost, unit: 'USD', category: 'الميزانية' }
        ],
        explanation: `إجمالي التكلفة التقديرية ${totalCost} USD بأسعار مرجعية من عروض شركات طاقة شمسية في صنعاء (ديسمبر 2026): الألواح $${panelsCost}، البطاريات $${batteriesCost}، الإنفرتر $${inverterCost}، المنظم $${controllerCost}، التركيب والملحقات $${bosCost}. الماركات المختارة: ألواح ${wm.getValue('panelBrandLabel')}، إنفرتر ${wm.getValue('inverterBrandLabel')}، بطارية ${wm.getValue('batteryBrandLabel')}، وطُبق معامل سعر كل ماركة. السعر النهائي يختلف بالموديل والضمان والمحل وسعر الصرف.`
      };
    }
  },

  // ── 7. تحذيرات السلامة والمساحة والميزانية والتوصيات ───────────────────────
  {
    id: 'R60',
    name: 'تحذير تيار مستمر مرتفع جدًا (DC)',
    category: 'تحذيرات السلامة',
    priority: 55,
    ifText: 'إذا كان أقصى تيار مستمر I_DC > 100 A',
    thenText: 'فأصدر تحذير سلامة بضرورة استخدام كوابل سميكة وقواطع DC مناسبة أو رفع جهد المنظومة',
    rationale: 'التيارات فوق 100A تولد حرارة عالية وفقدًا نحاسيًا ومخاطر قوس كهربائي إن لم تُحمَ بشكل صحيح.',
    condition: (wm) => wm.has('maxDcCurrentA') && wm.getValue('maxDcCurrentA') > 100,
    action: (wm) => ({
      warnings: [
        {
          severity: 'high',
          code: 'HIGH_DC_CURRENT',
          title: 'تيار مستمر مرتفع عند البطارية',
          message: `التيار المستمر يبلغ ${wm.getValue('maxDcCurrentA')} A عند جهد ${wm.getValue('systemVoltage')}V. يجب استخدام كوابل نحاسية سميكة وقواطع/فيوزات DC قريبة من البطارية وتفادي طول الكابل.`
        }
      ],
      explanation: `تجاوز التيار المستمر عتبة الأمان 100A (${wm.getValue('maxDcCurrentA')} A)، ما استوجب إصدار تحذير سلامة للأسلاك والحماية.`
    })
  },

  {
    id: 'R61',
    name: 'تحذير أحمال حثية ثقيلة (مكيف / مضخة)',
    category: 'تحذيرات السلامة',
    priority: 52,
    ifText: 'إذا وجدت أحمال حثية بقدرة ≥ 400 W للجهاز الواحد',
    thenText: 'فأصدر تنبيهًا لتجنب تشغيلها معًا في وقت واحد وإعطاء الإنفرتر هامش حماية',
    rationale: 'تزامن إقلاع أكثر من محرك أو ضاغط قد يتجاوز قدرة الإقلاع اللحظية للإنفرتر ويوقف المنظومة.',
    condition: (wm) => wm.has('heavyInductiveAppliances') && wm.getValue('heavyInductiveAppliances').length > 0,
    action: (wm) => {
      const list = wm.getValue('heavyInductiveAppliances').join('، ');
      return {
        warnings: [
          {
            severity: 'medium',
            code: 'HEAVY_INDUCTIVE',
            title: 'أحمال حثية ذات تيار إقلاع مرتفع',
            message: `الأجهزة (${list}) تتطلب تيار إقلاع مرتفعًا. يُنصح بعدم تشغيلها في اللحظة نفسها والنظر في جهاز تشغيل تدريجي (Soft Starter) أو مكيف إنفرتر.`
          }
        ],
        explanation: `رُصدت أحمال حثية ثقيلة (${list}) تتطلب إدارة التزامن وحماية الإنفرتر.`
      };
    }
  },

  {
    id: 'R62',
    name: 'تحذير عدم كفاية مساحة السطح',
    category: 'تحذيرات المساحة',
    priority: 50,
    ifText: 'إذا أدخل المستخدم مساحة سطح متاحة وكانت أقل من المساحة المطلوبة للألواح',
    thenText: 'فأصدر تحذيرًا واقترح ألواحًا ذات كفاءة وقدرة أعلى أو تقليل الاستهلاك',
    rationale: 'تركيب الألواح بمساحة غير كافية يؤدي لتظليل متبادل وضعف التهوية وصعوبة الصيانة.',
    condition: (wm) =>
      wm.has('availableRoofArea') &&
      wm.getValue('availableRoofArea') > 0 &&
      wm.has('requiredRoofAreaM2') &&
      wm.getValue('requiredRoofAreaM2') > wm.getValue('availableRoofArea'),
    action: (wm) => {
      const req = wm.getValue('requiredRoofAreaM2');
      const avail = wm.getValue('availableRoofArea');
      const deficit = r1(req - avail);
      return {
        warnings: [
          {
            severity: 'high',
            code: 'ROOF_AREA_LIMIT',
            title: 'مساحة السطح المتاحة غير كافية',
            message: `تحتاج المنظومة إلى نحو ${req} م² بينما المساحة المتاحة ${avail} م² (عجز ${deficit} م²). يُوصى بألواح أعلى قدرة/كفاءة (مثل 600–650W) أو خفض الاستهلاك اليومي.`
          }
        ],
        explanation: `المساحة المطلوبة (${req} م²) تتجاوز المتاحة (${avail} م²) بمقدار ${deficit} م².`
      };
    }
  },

  {
    id: 'R63',
    name: 'تنبيه ضيق هامش مساحة السطح',
    category: 'تحذيرات المساحة',
    priority: 49,
    ifText: 'إذا كانت مساحة السطح المطلوبة بين 85% و100% من المساحة المتاحة',
    thenText: 'فأصدر تنبيهًا بأن المساحة تكفي بصعوبة ويجب فحص التظليل والممرات ميدانيًا',
    rationale: 'أي خزانات مياه أو أطباق أو عوائق على السطح قد تقلص المساحة الفعلية الصالحة للتركيب.',
    condition: (wm) =>
      wm.has('availableRoofArea') &&
      wm.getValue('availableRoofArea') > 0 &&
      wm.has('requiredRoofAreaM2') &&
      wm.getValue('requiredRoofAreaM2') <= wm.getValue('availableRoofArea') &&
      wm.getValue('requiredRoofAreaM2') >= wm.getValue('availableRoofArea') * 0.85,
    action: (wm) => ({
      warnings: [
        {
          severity: 'low',
          code: 'ROOF_AREA_TIGHT',
          title: 'مساحة السطح شبه ممتلئة',
          message: `الألواح ستشغل ${wm.getValue('requiredRoofAreaM2')} م² من أصل ${wm.getValue('availableRoofArea')} م². تحقق من عدم وجود تظليل أو عوائق مع إبقاء ممر صيانة.`
        }
      ],
      explanation: `نسبة استغلال السطح تتجاوز 85% لذا وُضع تنبيه لمراجعة التظليل.`
    })
  },

  {
    id: 'R64',
    name: 'تحذير تجاوز الميزانية المحددة',
    category: 'الميزانية',
    priority: 48,
    ifText: 'إذا حدّد المستخدم سقف ميزانية وكانت التكلفة التقديرية أعلى منه',
    thenText: 'فأصدر تحذيرًا ماليًا مع خيارات عملية لتخفيض التكلفة الأولية',
    rationale: 'من واجب النظام الخبير التنبيه عند تعارض التصميم الهندسي مع القيد المالي للمستخدم.',
    condition: (wm) =>
      wm.has('budgetLimitUsd') &&
      wm.getValue('budgetLimitUsd') > 0 &&
      wm.has('estimatedCostUsd') &&
      wm.getValue('estimatedCostUsd') > wm.getValue('budgetLimitUsd'),
    action: (wm) => {
      const est = wm.getValue('estimatedCostUsd');
      const limit = wm.getValue('budgetLimitUsd');
      const diff = est - limit;
      return {
        warnings: [
          {
            severity: 'high',
            code: 'BUDGET_EXCEEDED',
            title: 'التكلفة التقديرية تتجاوز الميزانية',
            message: `التكلفة التقديرية ($${est}) أعلى من سقف الميزانية ($${limit}) بمقدار $${diff}. يمكنك تقليل أيام الاحتياط، أو ترشيد ساعات الأحمال الثقيلة، أو مقارنة خيار الرصاص كبديل أولي.`
          }
        ],
        explanation: `تجاوزت التكلفة التقديرية ($${est}) الميزانية المحددة ($${limit}) بمقدار $${diff}.`
      };
    }
  },

  {
    id: 'R65',
    name: 'تنبيه ارتفاع تكلفة أيام الاحتياط الطويلة',
    category: 'الميزانية',
    priority: 46,
    ifText: 'إذا كانت أيام الاحتياط ≥ 2 يوم',
    thenText: 'فأصدر تنبيهًا بأن البطاريات ستمثل الجزء الأكبر من الميزانية ويمكن خفضها عند توفر شمس مستقرة',
    rationale: 'كل يوم احتياط إضافي يضاعف سعة البطاريات وتكلفتها الأولية تقريبًا.',
    condition: (wm) => wm.has('autonomyDays') && wm.getValue('autonomyDays') >= 2,
    action: (wm) => ({
      warnings: [
        {
          severity: 'medium',
          code: 'HIGH_AUTONOMY_COST',
          title: 'أيام احتياط مرتفعة تؤثر على التكلفة',
          message: `اختيار ${wm.getValue('autonomyDays')} يوم احتياط يضاعف حجم البطاريات وتكلفتها. في المناطق المشمسة (PSH ≥ 5) يكفي غالبًا 1 إلى 1.5 يوم مع إدارة الأحمال.`
        }
      ],
      explanation: `لأن أيام الاحتياط (${wm.getValue('autonomyDays')}) ≥ 2، أُصدر تنبيه بالتأثير المباشر على تكلفة بنك البطاريات.`
    })
  },

  {
    id: 'R66',
    name: 'تنبيه انخفاض ساعات الشمس الفعالة',
    category: 'الألواح الشمسية',
    priority: 45,
    ifText: 'إذا كانت ساعات الشمس الفعالة < 4.5 ساعة/يوم',
    thenText: 'فأوصِ بضبط زاوية الميل الموسمية واستخدام منظم MPPT لتعويض ضعف الإشعاع',
    rationale: 'انخفاض PSH يزيد عدد الألواح المطلوب ويقلل هامش الشحن الكامل خلال اليوم.',
    condition: (wm) => wm.has('sunHours') && wm.getValue('sunHours') < 4.5,
    action: (wm) => ({
      warnings: [
        {
          severity: 'medium',
          code: 'LOW_PSH',
          title: 'ساعات شمس فعالة منخفضة نسبيًا',
          message: `قيمة ساعات الشمس (${wm.getValue('sunHours')} ساعة/يوم) أقل من 4.5 ساعة. يُنصح بتنظيف الألواح دوريًا وضبط زاوية الميل وتجنب أي تظليل جزئي.`
        }
      ],
      explanation: `رُصد انخفاض ساعات الشمس (${wm.getValue('sunHours')} < 4.5) مما رفع الحاجة لتعويض الفواقد.`
    })
  },

  {
    id: 'R67',
    name: 'توصية الأفضلية بعيدة المدى لليثيوم',
    category: 'الميزانية',
    priority: 40,
    ifText: 'إذا اختار المستخدم بطارية رصاص حمضي وتجاوزت الطاقة اليومية 3 kWh',
    thenText: 'فأوصِ بمقارنة التكلفة الكلية على مدى 10 سنوات مع بطارية الليثيوم LiFePO4',
    rationale: 'رغم انخفاض سعر الشراء الأولي للرصاص، فإن استبداله مرتين أو ثلاث مرات قد يجعله أعلى تكلفة على المدى الطويل.',
    condition: (wm) =>
      wm.getValue('batteryType') === 'lead_acid' &&
      wm.has('dailyEnergyKwh') &&
      wm.getValue('dailyEnergyKwh') > 3,
    action: (wm) => ({
      recommendations: [
        `للاستهلاك المرتفع (${wm.getValue('dailyEnergyKwh')} kWh/يوم)، فكّر في بطارية LiFePO4؛ فعمرها أطول وتكلفتها التراكمية خلال 10 سنوات قد تكون أقل من استبدال بطاريات الرصاص.`
      ],
      explanation: `الطاقة اليومية (${wm.getValue('dailyEnergyKwh')} kWh) أعلى من 3 kWh مع استخدام بطارية رصاص حمضي، فاقترح النظام مقارنة الليثيوم على المدى الطويل.`
    })
  },

  {
    id: 'R68',
    name: 'توصية سلامة الحماية والتأريض الأساسية',
    category: 'تحذيرات السلامة',
    priority: 20,
    ifText: 'إذا اكتمل تحجيم الألواح والبطاريات والإنفرتر',
    thenText: 'فأضف إرشادات السلامة الكهربائية الأساسية (قاطع DC، قاطع AC، تأريض، مانع صواعق SPD)',
    rationale: 'أي منظومة شمسية منزلية تتطلب منظومة حماية وتأريض كاملة لحماية الأرواح والأجهزة.',
    condition: (wm) => wm.has('panelCount') && wm.has('batteryActualKwh') && wm.has('inverterSizeW'),
    action: () => ({
      recommendations: [
        'اركب قواطع DC منفصلة للألواح والبطارية، وقاطع AC مع حماية تسرب أرضي (RCD) عند خرج الإنفرتر.',
        'أضف مانعات صواعق (SPD) وتأريضًا قياسيًا لإطارات الألواح والإنفرتر، واستعن بفني كهربائي مؤهل للتنفيذ.'
      ],
      explanation: 'اكتمل التصميم الهندسي للمكونات الأساسية، فأضيفت توصيات السلامة القياسية الإلزامية قبل التركيب.'
    })
  }
];
