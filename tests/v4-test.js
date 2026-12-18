const assert = require('assert');
const C = require('../core.js');

// عدّاد الراتب والالتزامات
assert.strictEqual(C.nextSalaryDate(27, '2026-12-18'), '2026-12-27');
assert.strictEqual(C.nextSalaryDate(27, '2026-12-28'), '2027-01-27');
assert.strictEqual(C.nextSalaryDate(31, '2026-02-10'), '2026-02-28');
const fam = C.familySummary({
  salaryAmount: 15000, salaryDay: 27,
  obligations: [
    { name: 'إيجار', amount: 2000, dueDate: '2026-12-20' },
    { name: 'فاتورة متأخرة', amount: 300, dueDate: '2026-12-10' },
    { name: 'بعد الراتب', amount: 900, dueDate: '2027-01-05' },
    { name: 'مؤرشف', amount: 500, dueDate: '2026-12-19', archived: true }
  ],
  expenses: [{ amount: 1000 }]
}, '2026-12-18');
assert.strictEqual(fam.obligationsTotal, 2300);
assert.strictEqual(fam.remaining, 11700);

// الكوبون: الافتراضي بلا خصم، ولا خصم إلا بمطبق، وكود مالك 100% = مجاني
assert.strictEqual(C.priceWithCoupon('family-yearly', C.DEFAULT_PRICING, null).total, 49);
assert.strictEqual(C.priceWithCoupon('family-yearly', C.DEFAULT_PRICING, { discountPercent: 100, scope: 'all' }).total, 49);
const ownerFree = C.priceWithCoupon('shop-pro', C.DEFAULT_PRICING, { applied: true, active: true, discountPercent: 100, scope: 'all' });
assert.strictEqual(ownerFree.total, 0); assert.strictEqual(ownerFree.free, true);
assert.strictEqual(C.priceWithCoupon('shop-yearly', C.DEFAULT_PRICING, { applied: true, discountPercent: 50, scope: 'family' }).total, 199);

// مالك المنصة لا يصل لمساحة مشترك، والمشترك الآخر لا يرى غيره
const wsA = { mode: 'family', members: { 'a@example.com': 'owner', 'wife@example.com': 'viewer' } };
const wsB = { mode: 'shop', members: { 'b@example.com': 'owner' } };
assert.strictEqual(C.isOwner('halshuhiyb@gmail.com'), true);
assert.strictEqual(C.canAccessWorkspace(wsA, 'halshuhiyb@gmail.com'), false);
assert.strictEqual(C.canAccessWorkspace(wsA, 'b@example.com'), false);
assert.strictEqual(C.canAccessWorkspace(wsB, 'a@example.com'), false);
assert.strictEqual(C.canWriteWorkspace(wsA, 'wife@example.com'), false);
assert.strictEqual(C.canWriteWorkspace(wsA, 'a@example.com'), true);

// إيرادات معتمدة فقط
assert.strictEqual(C.approvedRevenue([
  { status: 'active', approvedByOwner: true, totalPaid: 49 },
  { status: 'pending', approvedByOwner: false, totalPaid: 0 },
  { status: 'active', approvedByOwner: false, totalPaid: 0 }
]), 49);

// محل
const shop = C.shopSummary({
  sales: [{ amount: 5000 }, { amount: 1000, archived: true }],
  expenses: [{ amount: 2000 }],
  debts: [{ amount: 700 }, { amount: 300, settled: true }],
  dues: [{ amount: 400 }],
  inventory: [{ quantity: 2, minQuantity: 5, unitPrice: 100 }, { quantity: 10, minQuantity: 5, unitPrice: 50 }]
});
assert.strictEqual(shop.profit, 3000);
assert.strictEqual(shop.debts, 700);
assert.strictEqual(shop.lowStock.length, 1);
assert.strictEqual(shop.stockValue, 700);

// تذكيرات
const rem = C.upcomingReminders([
  { name: 'استمارة', date: '2026-12-25' }, { name: 'قديم', date: '2026-12-01' },
  { name: 'مؤرشف', date: '2026-12-20', archived: true }
], '2026-12-18', 30);
assert.strictEqual(rem.length, 2);
assert.strictEqual(rem[1].daysLeft, 7);

// تحليل Excel/CSV مع أخطاء وتكرار
const rows = C.parseCSV('التاريخ,الوصف,الفئة,مبيعات,مصروفات\n2026-12-01,بيع أ,عام,1000,400\n2026-12-01,بيع أ,عام,1000,400\n2026-13-01,تاريخ فاسد,عام,500,0\n2026-12-02,بيع ب,عام,ثلاثمائة,0');
const { records, errors } = C.normalizeRows(rows, C.detectMapping(rows[0]));
assert.strictEqual(records.length, 1);
assert.strictEqual(errors.length, 3);
const analysis = C.analyze(records);
assert.strictEqual(analysis.income, 1000);
assert.strictEqual(analysis.profit, 600);

console.log('ALL V4 TESTS PASSED');

// حد رفع التجربة وقراءة القوالب المحمية
assert.strictEqual(C.MAX_TRIAL_UPLOAD_BYTES, 512 * 1024);
assert.strictEqual(C.validateTrialUpload({ name: 'a.xlsx', size: 512 * 1024 }), null);
assert.ok(C.validateTrialUpload({ name: 'a.xlsx', size: 512 * 1024 + 1 }).includes('512 كيلوبايت'));
(async () => {
  const fs = require('fs'); const path = require('path');
  for (const name of ['قالب-مصروفات-العائلة-20-سجل.xlsx', 'قالب-مبيعات-المحل-20-سجل.xlsx']) {
    const buf = fs.readFileSync(path.join(__dirname, '..', 'templates', name));
    assert.ok(buf.length < C.MAX_TRIAL_UPLOAD_BYTES, name + ' within trial limit');
    const rows = await C.parseXLSX(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    assert.strictEqual(rows.length, 21, name + ' header + 20 records');
    const out = C.normalizeRows(rows, C.detectMapping(rows[0]));
    assert.strictEqual(out.records.length, 20, name + ' records');
    assert.strictEqual(out.errors.length, 0, name + ' errors ' + JSON.stringify(out.errors));
    const a = C.analyze(out.records);
    assert.ok(a.income > 0 && a.expense > 0 && a.profit !== 0, name + ' analysis');
  }
  console.log('ALL TEMPLATE TESTS PASSED');
})().catch(e => { console.error(e); process.exit(1); });

// v4.2: اسم مستخدم وجوال سعودي إلزاميان وفرق ترقية
assert.strictEqual(C.normalizeSaudiPhone('0564982296'), '+966564982296');
assert.strictEqual(C.normalizeSaudiPhone('+966 56 498 2296'), '+966564982296');
assert.strictEqual(C.normalizeSaudiPhone('00966564982296'), '+966564982296');
assert.strictEqual(C.normalizeSaudiPhone('٠٥٦٤٩٨٢٢٩٦'), '+966564982296');
assert.strictEqual(C.normalizeSaudiPhone('12345'), null);
assert.strictEqual(C.validateRegistration({ username: '', phone: '0564982296', email: 'a@example.com' }).ok, false);
assert.strictEqual(C.validateRegistration({ username: 'حسين', phone: '', email: 'a@example.com' }).ok, false);
assert.strictEqual(C.validateRegistration({ username: 'حسين', phone: '0564982296', email: '' }).ok, false);
const reg = C.validateRegistration({ username: 'حسين الشهيب', phone: '0564982296', email: 'Shop@Example.com' });
assert.deepStrictEqual(reg, { ok: true, username: 'حسين الشهيب', email: 'shop@example.com', phone: '+966564982296' });
const upFree = C.upgradeQuote('shop-free', 'shop-yearly', C.DEFAULT_PRICING, null);
assert.strictEqual(upFree.difference, 199); assert.strictEqual(upFree.credit, 0);
const upCoupon = C.upgradeQuote('shop-free', 'shop-pro', C.DEFAULT_PRICING,
  { applied: true, active: true, discountPercent: 100, scope: 'shop' });
assert.strictEqual(upCoupon.difference, 0);
const upPaid = C.upgradeQuote('shop-yearly', 'shop-pro', C.DEFAULT_PRICING, null);
assert.strictEqual(upPaid.credit, 199); assert.strictEqual(upPaid.difference, 200);
console.log('ALL V4.2 REGISTRATION/UPGRADE TESTS PASSED');

// v4.4: انتهاء اشتراك وبريد داخلي
assert.strictEqual(C.subscriptionExpiry({ planId: 'shop-free', status: 'active' }, '2026-12-18').level, 'free');
assert.strictEqual(C.subscriptionExpiry({ planId: 'shop-yearly', status: 'active', expiresAt: '2027-01-10' }, '2026-12-18').level, 'warn30');
assert.strictEqual(C.subscriptionExpiry({ planId: 'shop-yearly', status: 'active', expiresAt: '2026-12-25' }, '2026-12-18').level, 'warn7');
assert.strictEqual(C.subscriptionExpiry({ planId: 'shop-yearly', status: 'active', expiresAt: '2026-12-01' }, '2026-12-18').level, 'expired');
assert.strictEqual(C.addYearsIso('2026-12-18', 1), '2027-12-18');
assert.strictEqual(C.validateSupportMessage('', 'رسالة طويلة').ok, false);
assert.strictEqual(C.validateSupportMessage('دعم', 'أحتاج مساعدة').ok, true);
console.log('ALL V4.4 EXPIRY/SUPPORT TESTS PASSED');
