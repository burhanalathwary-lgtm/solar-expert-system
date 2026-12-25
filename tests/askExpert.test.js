import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QA_CATEGORIES,
  QA_KNOWLEDGE_BASE,
  askExpert,
  normalizeArabic
} from '../src/qaKnowledgeBase.js';

test('قاعدة معرفة اسأل الخبير تغطي جميع المحاور التسعة بمعرفات فريدة', () => {
  assert.ok(QA_KNOWLEDGE_BASE.length >= 40, 'يجب أن تضم القاعدة 40 سؤالًا وإجابة على الأقل');
  const ids = new Set();
  const seenCategories = new Set();
  for (const item of QA_KNOWLEDGE_BASE) {
    assert.ok(!ids.has(item.id), `معرف مكرر: ${item.id}`);
    ids.add(item.id);
    assert.ok(item.question && item.answer && item.category);
    assert.ok(Array.isArray(item.keywords) && item.keywords.length >= 3);
    seenCategories.add(item.category);
  }
  for (const cat of QA_CATEGORIES) {
    assert.ok(seenCategories.has(cat), `التصنيف مفقود من قاعدة المعرفة: ${cat}`);
  }
});

test('تطبيع النص العربي يوحّد الهمزات والتاء المربوطة والتشكيل', () => {
  assert.equal(normalizeArabic('الأَلْوَاحُ الشَّمْسِيَّةُ'), 'الالواح الشمسيه');
  assert.equal(normalizeArabic('إِقْلَاعٌ وَأَمَانٌ'), 'اقلاع وامان');
});

test('أسئلة معروفة عبر المحاور التسعة تعيد إجابات دقيقة مع أسئلة قريبة', () => {
  const cases = [
    { q: 'ما أفضل اتجاه وزاوية ميل الألواح في صنعاء؟', expectId: 'QA-01' },
    { q: 'ما الفرق بين الليثيوم والرصاص؟', expectId: 'QA-08' },
    { q: 'ما معنى DoD في البطاريات؟', expectId: 'QA-09' },
    { q: 'ما الفرق بين الموجة الجيبية النقية والمعدلة؟', expectId: 'QA-16' },
    { q: 'الفرق بين MPPT و PWM؟', expectId: 'QA-21' },
    { q: 'كيف أختار سماكة الكوابل والأسلاك؟', expectId: 'QA-25' },
    { q: 'ما هي القواطع والحمايات الأساسية المطلوبة؟', expectId: 'QA-29' },
    { q: 'لماذا التأريض مهم؟', expectId: 'QA-30' },
    { q: 'متى أغسل البنل الشمسي من التراب؟', expectId: 'QA-32' }, // مرادفات: اغسل + البنل + التراب
    { q: 'لماذا يفصل العاكس عندما تشتغل الثلاجة؟', expectId: 'QA-35' }, // مرادف: العاكس = الإنفرتر
    { q: 'هل يجوز فصل وصلات MC4 تحت الحمل في الشمس؟', expectId: 'QA-40' },
    { q: 'هل نستخدم الماء لإطفاء حريق كهربائي؟', expectId: 'QA-42' }
  ];

  for (const c of cases) {
    const res = askExpert(c.q);
    assert.equal(res.answered, true, `كان يجب الإجابة على: ${c.q} (النتيجة: ${JSON.stringify(res)})`);
    assert.equal(res.bestMatch.id, c.expectId, `للسؤال «${c.q}» توقعنا ${c.expectId} لكن حصلنا على ${res.bestMatch.id}`);
    assert.ok(res.confidence >= 32);
    assert.ok(Array.isArray(res.relatedQuestions) && res.relatedQuestions.length >= 2);
  }
});

test('أسئلة خارج النطاق: يصرّح النظام بصراحة أنه لا يعرف ولا يختلق إجابة', () => {
  const outOfScopeQueries = [
    'ما هي وصفة عمل الكبسة؟',
    'من فاز بكأس العالم لكرة القدم 2022؟',
    'كيف أتعلم لغة البرمجة بايثون؟',
    'ما علاج الزكام والسعال عند الأطفال؟',
    'كم تبعد باريس عن طوكيو؟',
    'كيف أصلح محرك سيارة ديزل؟'
  ];

  for (const q of outOfScopeQueries) {
    const res = askExpert(q);
    assert.equal(res.answered, false, `لا يجب اختلاق إجابة لسؤال خارج النطاق: ${q} (تطابق مع ${res.bestMatch?.id}: ${res.confidence}%)`);
    assert.equal(res.reason, 'OUT_OF_SCOPE');
    assert.equal(res.bestMatch, null);
    assert.match(res.message, /لا توجد لديّ إجابة موثوقة|لا أختلق/);
    assert.ok(Array.isArray(res.relatedQuestions) && res.relatedQuestions.length >= 2, 'يجب اقتراح أسئلة قريبة أو شائعة');
  }
});

test('التعامل الصحيح مع الاستعلام الفارغ أو القصير جدًا', () => {
  const empty = askExpert('   ');
  assert.equal(empty.answered, false);
  assert.equal(empty.reason, 'EMPTY_QUERY');
  assert.ok(empty.relatedQuestions.length >= 3);

  const stopOnly = askExpert('ما هو في هل كيف');
  assert.equal(stopOnly.answered, false);
  assert.equal(stopOnly.reason, 'TOO_SHORT');
});

test('اختبار سؤال بمرادفات متقدمة: سخونة ورائحة احتراق قرب المدخرة أو الأسلاك', () => {
  const res = askExpert('أشم رائحة حرق وسخونة في الأسلاك والبطارية');
  assert.equal(res.answered, true);
  assert.equal(res.bestMatch.id, 'QA-37');
});
