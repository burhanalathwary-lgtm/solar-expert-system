/**
 * بيانات مرجعية قياسية لمنظومة الطاقة الشمسية المنزلية.
 * الأسعار والقياسات تقريبية لأغراض التقدير الهندسي المبدئي.
 */

export const BATTERY_SPECS = {
  lithium: {
    id: 'lithium',
    label: 'ليثيوم فوسفات الحديد (LiFePO4)',
    shortLabel: 'ليثيوم (LiFePO4)',
    dod: 0.80,
    efficiency: 0.95,
    chargeEfficiency: 0.96,
    cycleLife: '4000 – 6000 دورة',
    expectedYears: 10,
    costPerKwhUsd: 110,
    weightPerKwhKg: 9.5,
    maintenance: 'شبه معدومة (نظام BMS مدمج)',
    notes: 'كفاءة شحن وتفريغ عالية، عمر افتراضي طويل، يتحمل التفريغ العميق حتى 80%.'
  },
  lead_acid: {
    id: 'lead_acid',
    label: 'رصاص حمضي / AGM / جل',
    shortLabel: 'رصاص حمضي (Lead-Acid)',
    dod: 0.50,
    efficiency: 0.85,
    chargeEfficiency: 0.86,
    cycleLife: '500 – 1200 دورة',
    expectedYears: 3.5,
    costPerKwhUsd: 75,
    weightPerKwhKg: 28,
    maintenance: 'دورية (فحص التهوية والحرارة وعدم التفريغ الزائد)',
    notes: 'تكلفة شراء أولية أقل، لكنها أثقل وزنًا وتحتاج سعة اسمية أكبر بسبب عمق التفريغ 50%.'
  }
};

export const INVERTER_EFFICIENCY = 0.92;
export const SYSTEM_DERATE_FACTOR = 0.82; // الغبار، الحرارة، الأسلاك، عدم التطابق
export const PANEL_SPACING_MARGIN = 1.20; // هامش 20% للتثبيت والممرات والتهوية
export const INVERTER_SAFETY_MARGIN = 1.25; // هامش 25% للتشغيل المستمر
export const CONTROLLER_SAFETY_MARGIN = 1.25; // هامش 25% لتيار منظم الشحن
export const BOS_PERCENTAGE = 0.10; // كوابل، قواعد، قواطع، تأريض، تركيب (سوق اليمن)

// أسعار مرجعية من عروض شركات ومحلات طاقة شمسية في صنعاء، ديسمبر 2026.
// أمثلة موثقة: أبو العز للتجارة (شملان) منظومة ليثيوم 5kWh + إنفرتر 6kW +
// 4 ألواح 715W مع التوابع بـ1400$؛ محلات الديح (نقم) منظومة 5kWh + 6.6kW +
// 4 ألواح 585W بـ1700$؛ يمن إلكترونكس Deye 6.6kW + BYD 5kWh + 4 ألواح 725W
// بـ1650$. لذلك تُستخدم أسعار مكوّنات محافظة لا أسعار عالمية مبالغًا فيها.
export const YEMEN_PRICE_REFERENCE = {
  market: 'صنعاء، اليمن',
  date: 'ديسمبر 2026',
  panelUsdPerWatt: 0.16,
  lithiumUsdPerKwh: 110,
  leadAcidUsdPerKwh: 75,
  inverterBaseUsd: 50,
  inverterUsdPerWatt: 0.06,
  note: 'تقدير من عروض أبو العز للتجارة ومحلات الديح ويمن إلكترونكس في صنعاء؛ الأسعار تتغير بحسب الماركة والضمان وسعر الصرف.'
};

export const STANDARD_INVERTER_SIZES_W = [
  500, 1000, 1500, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000
];

export const STANDARD_CONTROLLER_AMPS = [20, 30, 40, 60, 80, 100, 120, 150, 200];

export const STANDARD_PANEL_WATTS = [150, 200, 330, 450, 550, 600, 650, 715, 725];

// ماركات متوفرة في سوق اليمن مع معامل سعر تقريبي مقارنة بالسعر المرجعي في صنعاء.
// المعامل ليس سعرًا ثابتًا؛ السعر النهائي يتبع الموديل والضمان والمحل وسعر الصرف.
export const BRANDS = {
  panel: [
    { id: 'generic', label: 'اقتصادية (بدون ماركة محددة)', priceFactor: 0.92 },
    { id: 'montex', label: 'مونتكس MONTEX', priceFactor: 0.97 },
    { id: 'jinko', label: 'جينكو Jinko', priceFactor: 1.05 },
    { id: 'longi', label: 'لونجي LONGi', priceFactor: 1.06 },
    { id: 'trina', label: 'ترينا Trina', priceFactor: 1.04 }
  ],
  inverter: [
    { id: 'generic', label: 'اقتصادي (بدون ماركة محددة)', priceFactor: 0.9 },
    { id: 'must', label: 'موست MUST', priceFactor: 0.98 },
    { id: 'voltronic', label: 'فولترونيك Voltronic / Axpert', priceFactor: 1.02 },
    { id: 'growatt', label: 'جروات Growatt', priceFactor: 1.12 },
    { id: 'deye', label: 'ديا Deye', priceFactor: 1.18 }
  ],
  battery: [
    { id: 'generic', label: 'اقتصادية (بدون ماركة محددة)', priceFactor: 0.92 },
    { id: 'lybos', label: 'ليبوس LYBOS', priceFactor: 1.0 },
    { id: 'felicity', label: 'فيليسيتي Felicity', priceFactor: 1.05 },
    { id: 'dyness', label: 'داينس Dyness', priceFactor: 1.1 },
    { id: 'byd', label: 'بي واي دي BYD', priceFactor: 1.15 }
  ]
};

export function findBrand(kind, id) {
  return BRANDS[kind].find((b) => b.id === id) || BRANDS[kind][0];
}

export const PSH_REGIONS = [
  { id: 'yemen_sanaa', label: 'اليمن – صنعاء (5.8 ساعة)', psh: 5.8 },
  { id: 'yemen_aden', label: 'اليمن – عدن (5.6 ساعة)', psh: 5.6 },
  { id: 'yemen_taiz', label: 'اليمن – تعز (5.5 ساعة)', psh: 5.5 },
  { id: 'yemen_hadramout', label: 'اليمن – حضرموت (6.1 ساعة)', psh: 6.1 },
  { id: 'riyadh', label: 'الرياض (6.0 ساعة)', psh: 6.0 },
  { id: 'cairo', label: 'القاهرة (5.4 ساعة)', psh: 5.4 },
  { id: 'amman', label: 'عمّان (5.3 ساعة)', psh: 5.3 },
  { id: 'custom', label: 'قيمة مخصصة', psh: null }
];

export const APPLIANCE_CATALOG = [
  { name: 'إضاءة LED', watts: 12, count: 6, hours: 6, inductive: false, surgeFactor: 1.0, sensitive: false },
  { name: 'تلفاز LED', watts: 80, count: 1, hours: 5, inductive: false, surgeFactor: 1.0, sensitive: true },
  { name: 'جهاز راوتر إنترنت', watts: 15, count: 1, hours: 24, inductive: false, surgeFactor: 1.0, sensitive: true },
  { name: 'مروحة سقف/طاولة', watts: 65, count: 2, hours: 8, inductive: true, surgeFactor: 1.5, sensitive: false },
  { name: 'شاحن حاسوب محمول', watts: 65, count: 1, hours: 4, inductive: false, surgeFactor: 1.0, sensitive: true },
  { name: 'ثلاجة منزلية', watts: 180, count: 1, hours: 10, inductive: true, surgeFactor: 3.0, sensitive: false },
  { name: 'غسالة ملابس', watts: 500, count: 1, hours: 1, inductive: true, surgeFactor: 2.5, sensitive: false },
  { name: 'مضخة ماء منزلية (0.5 حصان)', watts: 400, count: 1, hours: 1, inductive: true, surgeFactor: 3.5, sensitive: false },
  { name: 'مضخة ماء كبيرة (1 حصان)', watts: 750, count: 1, hours: 2, inductive: true, surgeFactor: 3.5, sensitive: false },
  { name: 'مكيف سبليت إنفرتر (1 طن)', watts: 1000, count: 1, hours: 6, inductive: true, surgeFactor: 2.0, sensitive: true },
  { name: 'مكيف سبليت عادي (1.5 طن)', watts: 1600, count: 1, hours: 6, inductive: true, surgeFactor: 3.0, sensitive: false },
  { name: 'مكواة أو غلاية كهربائية', watts: 1500, count: 1, hours: 0.5, inductive: false, surgeFactor: 1.0, sensitive: false }
];

/**
 * تقدير مساحة اللوح الواحد بالمتر المربع حسب الفئة الشائعة للألواح أحادية البلورة.
 */
export function estimatePanelAreaM2(panelWatts) {
  if (panelWatts <= 200) return 1.0;
  if (panelWatts <= 350) return 1.7;
  if (panelWatts <= 450) return 2.0;
  if (panelWatts <= 550) return 2.6;
  return 3.1;
}

/**
 * اختيار أقرب قيمة قياسية أكبر أو تساوي القيمة المطلوبة.
 */
export function pickStandardValue(required, standards) {
  for (const size of standards) {
    if (size >= required) return size;
  }
  return Math.ceil(required / 1000) * 1000;
}

/**
 * السيناريو الجاهز (المثال الافتراضي) والسيناريوهات السريعة للاختبار والعرض.
 */
export const PRESET_SCENARIOS = {
  ready_medium: {
    id: 'ready_medium',
    title: 'المثال الجاهز: منزل متوسط (صنعاء)',
    description: 'شقة أو منزل عائلي متوسط يضم إضاءة وثلاجة وتلفاز ومراوح وراوتر وحاسوب محمول مع بطارية ليثيوم.',
    input: {
      regionId: 'yemen_sanaa',
      sunHours: 5.8,
      autonomyDays: 1,
      batteryType: 'lithium',
      panelWatts: 550,
      simultaneityFactor: 0.85,
      availableRoofArea: 25,
      budgetLimitUsd: 3500,
      appliances: [
        { name: 'إضاءة LED', count: 8, watts: 12, hours: 6, inductive: false, surgeFactor: 1.0, sensitive: false },
        { name: 'ثلاجة منزلية', count: 1, watts: 180, hours: 10, inductive: true, surgeFactor: 3.0, sensitive: false },
        { name: 'تلفاز LED', count: 1, watts: 85, hours: 5, inductive: false, surgeFactor: 1.0, sensitive: true },
        { name: 'مروحة سقف', count: 2, watts: 65, hours: 7, inductive: true, surgeFactor: 1.5, sensitive: false },
        { name: 'راوتر إنترنت', count: 1, watts: 15, hours: 24, inductive: false, surgeFactor: 1.0, sensitive: true },
        { name: 'شاحن حاسوب محمول', count: 1, watts: 65, hours: 4, inductive: false, surgeFactor: 1.0, sensitive: true },
        { name: 'غسالة ملابس', count: 1, watts: 450, hours: 1, inductive: true, surgeFactor: 2.5, sensitive: false }
      ]
    }
  },
  small_load: {
    id: 'small_load',
    title: 'حمل صغير: استوديو / غرفة أساسية (12V)',
    description: 'منظومة صغيرة اقتصادية للإضاءة والإنترنت والتلفاز والمروحة فقط.',
    input: {
      regionId: 'yemen_taiz',
      sunHours: 5.5,
      autonomyDays: 1,
      batteryType: 'lead_acid',
      panelWatts: 450,
      simultaneityFactor: 0.85,
      availableRoofArea: 10,
      budgetLimitUsd: 1200,
      appliances: [
        { name: 'إضاءة LED', count: 5, watts: 10, hours: 6, inductive: false, surgeFactor: 1.0, sensitive: false },
        { name: 'راوتر إنترنت', count: 1, watts: 15, hours: 24, inductive: false, surgeFactor: 1.0, sensitive: true },
        { name: 'تلفاز صغير', count: 1, watts: 60, hours: 4, inductive: false, surgeFactor: 1.0, sensitive: true },
        { name: 'مروحة طاولة', count: 1, watts: 50, hours: 6, inductive: true, surgeFactor: 1.5, sensitive: false },
        { name: 'شواحن هواتف', count: 2, watts: 15, hours: 3, inductive: false, surgeFactor: 1.0, sensitive: true }
      ]
    }
  },
  large_load: {
    id: 'large_load',
    title: 'حمل كبير: منزل كامل مع مكيف ومضخة (48V)',
    description: 'منظومة عالية القدرة تضم مكيفين وثلاجة ومضخة ماء وغسالة وإنارة كاملة.',
    input: {
      regionId: 'yemen_aden',
      sunHours: 5.6,
      autonomyDays: 1.5,
      batteryType: 'lithium',
      panelWatts: 550,
      simultaneityFactor: 0.85,
      availableRoofArea: 30,
      budgetLimitUsd: 9000,
      appliances: [
        { name: 'إضاءة LED', count: 14, watts: 12, hours: 7, inductive: false, surgeFactor: 1.0, sensitive: false },
        { name: 'مكيف سبليت (1.5 طن)', count: 1, watts: 1500, hours: 6, inductive: true, surgeFactor: 3.0, sensitive: false },
        { name: 'ثلاجة كبيرة', count: 1, watts: 220, hours: 12, inductive: true, surgeFactor: 3.0, sensitive: false },
        { name: 'مضخة ماء (1 حصان)', count: 1, watts: 750, hours: 1.5, inductive: true, surgeFactor: 3.5, sensitive: false },
        { name: 'غسالة ملابس', count: 1, watts: 550, hours: 1.5, inductive: true, surgeFactor: 2.5, sensitive: false },
        { name: 'تلفاز LED', count: 2, watts: 90, hours: 5, inductive: false, surgeFactor: 1.0, sensitive: true },
        { name: 'مراوح سقف', count: 3, watts: 65, hours: 8, inductive: true, surgeFactor: 1.5, sensitive: false },
        { name: 'راوتر إنترنت', count: 1, watts: 15, hours: 24, inductive: false, surgeFactor: 1.0, sensitive: true }
      ]
    }
  }
};
