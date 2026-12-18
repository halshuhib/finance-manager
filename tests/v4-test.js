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
