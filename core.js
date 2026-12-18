/* مصروفات العائلة v4.4.1 — محرك حسابات وتحليل نقي، يعمل في المتصفح وNode للاختبار */
(function (root) {
  'use strict';
  const OWNER_EMAIL = 'halshuhiyb@gmail.com';
  const DEFAULT_PRICING = {
    familyFree: 0, familyYearly: 49,
    shopFree: 0, shopYearly: 199, shopProYearly: 399,
    freeReminders: 10, freeMembers: 1, familyMembers: 6
  };
  const PLANS = {
    'family-free': { id: 'family-free', mode: 'family', name: 'عائلة مجانية', priceKey: 'familyFree', paid: false },
    'family-yearly': { id: 'family-yearly', mode: 'family', name: 'عائلة سنوية', priceKey: 'familyYearly', paid: true },
    'shop-free': { id: 'shop-free', mode: 'shop', name: 'محل مجاني', priceKey: 'shopFree', paid: false },
    'shop-yearly': { id: 'shop-yearly', mode: 'shop', name: 'محل صغير سنوي', priceKey: 'shopYearly', paid: true },
    'shop-pro': { id: 'shop-pro', mode: 'shop', name: 'محل احترافي سنوي', priceKey: 'shopProYearly', paid: true }
  };
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const round2 = n => Math.round(num(n) * 100) / 100;
  const iso = d => d.toISOString().slice(0, 10);

  function nextSalaryDate(salaryDay, today) {
    const day = Math.min(31, Math.max(1, parseInt(salaryDay, 10) || 27));
    const t = today ? new Date(today + 'T00:00:00Z') : new Date();
    const y = t.getUTCFullYear(), m = t.getUTCMonth();
    const clamp = (yy, mm) => Math.min(day, new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate());
    let cand = new Date(Date.UTC(y, m, clamp(y, m)));
    const todayUtc = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
    if (cand < todayUtc) cand = new Date(Date.UTC(y, m + 1, clamp(y, m + 1)));
    return iso(cand);
  }
  function daysUntil(dateIso, today) {
    const a = new Date((today || iso(new Date())) + 'T00:00:00Z');
    const b = new Date(dateIso + 'T00:00:00Z');
    return Math.round((b - a) / 86400000);
  }
  function obligationsBeforeSalary(obligations, salaryDate, today) {
    const t = today || iso(new Date());
    const active = (obligations || []).filter(o => !o.archived && !o.paid);
    const due = active.filter(o => o.dueDate && o.dueDate >= t && o.dueDate <= salaryDate);
    const overdue = active.filter(o => o.dueDate && o.dueDate < t);
    return {
      due, overdue,
      dueTotal: round2(due.reduce((s, o) => s + num(o.amount), 0)),
      overdueTotal: round2(overdue.reduce((s, o) => s + num(o.amount), 0))
    };
  }
  function familySummary(family, today) {
    family = family || {};
    const salary = num(family.salaryAmount);
    const salaryDate = nextSalaryDate(family.salaryDay || 27, today);
    const ob = obligationsBeforeSalary(family.obligations, salaryDate, today);
    const spent = round2((family.expenses || []).filter(e => !e.archived).reduce((s, e) => s + num(e.amount), 0));
    return {
      salary, salaryDate, daysToSalary: daysUntil(salaryDate, today),
      obligationsTotal: round2(ob.dueTotal + ob.overdueTotal),
      dueCount: ob.due.length, overdueCount: ob.overdue.length, spent,
      remaining: round2(salary - ob.dueTotal - ob.overdueTotal - spent)
    };
  }
  function upcomingReminders(reminders, today, days) {
    const t = today || iso(new Date());
    const end = new Date(t + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() + (days == null ? 30 : days));
    return (reminders || []).filter(r => !r.archived && r.date && r.date <= iso(end))
      .map(r => Object.assign({}, r, { daysLeft: daysUntil(r.date, t) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  function shopSummary(shop) {
    shop = shop || {};
    const sum = arr => round2((arr || []).filter(x => !x.archived).reduce((s, x) => s + num(x.amount), 0));
    const sales = sum(shop.sales), expenses = sum(shop.expenses);
    const debts = round2((shop.debts || []).filter(d => !d.archived && !d.settled).reduce((s, d) => s + num(d.amount), 0));
    const dues = round2((shop.dues || []).filter(d => !d.archived && !d.settled).reduce((s, d) => s + num(d.amount), 0));
    const lowStock = (shop.inventory || []).filter(i => !i.archived && num(i.quantity) <= num(i.minQuantity));
    const stockValue = round2((shop.inventory || []).filter(i => !i.archived).reduce((s, i) => s + num(i.quantity) * num(i.unitPrice), 0));
    return { sales, expenses, profit: round2(sales - expenses), debts, dues, lowStock, stockValue };
  }
  /* السعر بعد الكوبون: الافتراضي بلا خصم، ولا خصم إلا بكوبون مُطبق ومتحقق */
  function priceWithCoupon(planId, pricing, coupon) {
    const plan = PLANS[planId]; if (!plan) return null;
    const base = num((pricing || DEFAULT_PRICING)[plan.priceKey]);
    let discountPercent = 0;
    if (coupon && coupon.applied && coupon.active !== false) {
      if (!coupon.scope || coupon.scope === 'all' || coupon.scope === plan.mode || coupon.scope === planId) {
        discountPercent = Math.min(100, Math.max(0, num(coupon.discountPercent)));
      }
    }
    const discount = round2(base * discountPercent / 100);
    return { planId, base, discountPercent, discount, total: round2(base - discount), free: round2(base - discount) <= 0 };
  }

  /* رقم جوال سعودي: يقبل 05xxxxxxxx أو 5xxxxxxxx أو +9665xxxxxxxx ويعيده بصيغة دولية */
  function normalizeSaudiPhone(value) {
    let s = String(value == null ? '' : value).trim()
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[\s\-()]/g, '');
    if (s.startsWith('00966')) s = '+' + s.slice(2);
    else if (s.startsWith('966')) s = '+' + s;
    else if (/^05\d{8}$/.test(s)) s = '+966' + s.slice(1);
    else if (/^5\d{8}$/.test(s)) s = '+966' + s;
    return /^\+9665\d{8}$/.test(s) ? s : null;
  }
  function validateRegistration(form) {
    form = form || {};
    const username = String(form.username || form.name || '').trim();
    const email = String(form.email || '').trim().toLowerCase();
    const phone = normalizeSaudiPhone(form.phone);
    if (username.length < 2) return { ok: false, error: 'اسم المستخدم إلزامي، أدخل اسمًا من حرفين على الأقل.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'البريد الإلكتروني إلزامي وبصيغة صحيحة.' };
    if (!phone) return { ok: false, error: 'رقم الجوال إلزامي وبصيغة سعودية صحيحة، مثال: 05xxxxxxxx.' };
    return { ok: true, username, email, phone };
  }
  /* فرق الترقية: سعر الباقة الجديدة بعد الكوبون ناقص قيمة الباقة الحالية، ولا يقل عن صفر */
  function upgradeQuote(currentPlanId, targetPlanId, pricing, coupon) {
    const current = priceWithCoupon(currentPlanId, pricing, null);
    const target = priceWithCoupon(targetPlanId, pricing, coupon);
    if (!current || !target) return null;
    const credit = Math.min(current.base, target.total);
    return Object.assign({}, target, {
      currentPlanId, currentBase: current.base, credit: round2(credit),
      difference: round2(Math.max(0, target.total - credit))
    });
  }


  function addYearsIso(isoDate, years) {
    const d = new Date(String(isoDate || '').slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d)) return '';
    d.setUTCFullYear(d.getUTCFullYear() + (years || 1));
    return iso(d);
  }
  function subscriptionExpiry(subscription, today) {
    const sub = subscription || {};
    const plan = PLANS[sub.planId];
    if (!plan || !plan.paid) return { level: 'free', expiresAt: '', daysLeft: null, message: 'باقتك مجانية ولا تنتهي؛ رقِّ متى احتجت مزايا أكثر.' };
    if (sub.status === 'pending') return { level: 'pending', expiresAt: sub.expiresAt || '', daysLeft: null, message: 'طلب اشتراكك المدفوع بانتظار اعتماد مالك المنصة بعد التحويل وإعلان فتح الدفع.' };
    const expiresAt = sub.expiresAt || addYearsIso(sub.approvedAt || sub.createdAt, 1);
    const daysLeft = expiresAt ? daysUntil(expiresAt, today) : null;
    let level = 'ok', message = 'اشتراكك سارٍ حتى ' + expiresAt + '، باقي ' + daysLeft + ' يوم.';
    if (daysLeft != null && daysLeft < 0) { level = 'expired'; message = 'انتهى اشتراكك في ' + expiresAt + '. جدّد أو رقِّ باقتك لاستمرار المزايا المدفوعة، وبياناتك محفوظة.'; }
    else if (daysLeft != null && daysLeft <= 7) { level = 'warn7'; message = 'اشتراكك ينتهي خلال ' + daysLeft + ' يوم في ' + expiresAt + '. جدّد أو رقِّ الآن حتى لا تتوقف المزايا المدفوعة.'; }
    else if (daysLeft != null && daysLeft <= 30) { level = 'warn30'; message = 'اشتراكك ينتهي خلال ' + daysLeft + ' يوم في ' + expiresAt + '. يمكنك التجديد أو الترقية من الآن.'; }
    return { level, expiresAt, daysLeft, message };
  }
  function validateSupportMessage(subject, body) {
    const cleanSubject = sanitizeText(subject, 120);
    const cleanBody = sanitizeText(body, 2000);
    if (cleanSubject.length < 3) return { ok: false, error: 'عنوان الرسالة إلزامي، 3 أحرف على الأقل.' };
    if (cleanBody.length < 5) return { ok: false, error: 'نص الرسالة إلزامي، 5 أحرف على الأقل.' };
    return { ok: true, subject: cleanSubject, body: cleanBody };
  }

  function isOwner(email) { return String(email || '').toLowerCase() === OWNER_EMAIL; }
  function roleOf(workspace, email) {
    if (!workspace || !workspace.members) return null;
    return workspace.members[String(email || '').toLowerCase()] || null;
  }
  /* مالك المنصة لا يصل لبيانات مساحة مشترك إلا إن كان عضوًا فيها كعميل منفصل */
  function canAccessWorkspace(workspace, email) { return !!roleOf(workspace, email); }
  function canWriteWorkspace(workspace, email) { return ['owner', 'employee'].includes(roleOf(workspace, email)); }
  function approvedRevenue(subscriptions) {
    return round2((subscriptions || []).filter(s => s.status === 'active' && s.approvedByOwner)
      .reduce((sum, s) => sum + num(s.totalPaid), 0));
  }

  /* ===== تحليل Excel/CSV داخل المتصفح ===== */
  const MAX_TRIAL_UPLOAD_BYTES = 512 * 1024;
  function validateTrialUpload(file) {
    if (!file) return 'اختر ملف Excel أو CSV أولًا.';
    if (/\.(xlsm|xlsb|xltm|xltx|exe|bat|cmd|ps1|js|html?)$/i.test(file.name || '')) return 'نوع الملف مرفوض أمنيًا: لا نقبل ملفات ماكرو أو ملفات تنفيذية. احفظ نسخة Excel عادية .xlsx أو CSV ثم حاول مجددًا.';
    if (!/\.(xlsx|csv|tsv)$/i.test(file.name || '')) return 'نوع الملف غير مدعوم. اختر Excel بصيغة .xlsx أو CSV فقط.';
    if (file.size > MAX_TRIAL_UPLOAD_BYTES) return 'حجم الملف أكبر من حد التجربة 512 كيلوبايت. صغّر الملف أو احذف الصفوف والصور الزائدة، أو استخدم قالبنا الجاهز ثم حاول مجددًا.';
    return null;
  }
  function validateFileSignature(fileName, bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (/\.xlsx$/i.test(fileName || '')) {
      return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04
        ? null : 'محتوى الملف لا يطابق Excel .xlsx، رُفض قبل التحليل.';
    }
    if (/\.(csv|tsv)$/i.test(fileName || '')) {
      return b.includes(0) ? 'محتوى CSV غير صالح، رُفض قبل التحليل.' : null;
    }
    return 'نوع الملف غير مدعوم.';
  }
  function sanitizeText(value, maxLength) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength || 200);
  }
  const FIELDS = ['date', 'description', 'category', 'product', 'type', 'amount', 'income', 'expense', 'debt', 'dueDate', 'quantity', 'unitPrice', 'unitCost'];
  const ALIASES = {
    date: ['date', 'التاريخ', 'تاريخ', 'يوم'], description: ['description', 'الوصف', 'البيان', 'العملية', 'الاسم', 'اسم'],
    category: ['category', 'الفئة', 'التصنيف', 'القسم'], product: ['product', 'المنتج', 'الصنف', 'الخدمة'],
    type: ['type', 'النوع', 'حركة'], amount: ['amount', 'المبلغ', 'القيمة', 'الإجمالي', 'الاجمالي'],
    income: ['income', 'دخل', 'مبيعات', 'إجمالي المبيعات', 'إيراد', 'ايراد', 'مدخول'], expense: ['expense', 'مصروف', 'مصروفات', 'إجمالي التكلفة', 'تكلفة', 'مدفوع'],
    debt: ['debt', 'دين', 'مستحق', 'متبقي', 'المتبقي دينًا', 'المتبقي دينا', 'آجل', 'اجل'], dueDate: ['due', 'due date', 'تاريخ الاستحقاق', 'تاريخ الانتهاء', 'الاستحقاق', 'موعد السداد'],
    quantity: ['quantity', 'qty', 'الكمية', 'عدد'], unitPrice: ['unit price', 'price', 'سعر الوحدة', 'سعر البيع', 'السعر'], unitCost: ['unit cost', 'cost', 'تكلفة الوحدة']
  };
  const norm = s => String(s == null ? '' : s).trim().toLowerCase().replace(/[ً-ٰٟ]/g, '').replace(/\s+/g, ' ');
  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i], n = text[i + 1];
      if (q) { if (c === '"' && n === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && n === '\n') i++; row.push(cell); cell = ''; if (row.some(x => String(x).trim() !== '')) rows.push(row); row = []; }
      else cell += c;
    }
    row.push(cell); if (row.some(x => String(x).trim() !== '')) rows.push(row);
    return rows;
  }
  function detectMapping(headers) {
    const m = {};
    (headers || []).forEach((h, i) => { const n = norm(h); for (const f of FIELDS) { if (m[f] == null && ALIASES[f].some(a => norm(a) === n)) m[f] = i; } });
    return m;
  }
  function parseNumber(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    let s = String(v == null ? '' : v).trim()
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[٬,]/g, '').replace(/ر\.?س|SAR|ريال/gi, '').trim();
    if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
    if (s === '') return NaN;
    const n = Number(s); return Number.isFinite(n) ? n : NaN;
  }
  function validDate(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? iso(dt) : null;
  }
  function parseDate(v) {
    if (v instanceof Date && !isNaN(v)) return iso(v);
    if (typeof v === 'number' && v > 20000 && v < 80000) return iso(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000));
    let s = String(v == null ? '' : v).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    if (!s) return null;
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if (m) return validDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if (m) return validDate(+m[3], +m[2], +m[1]);
    const d = new Date(s); return isNaN(d) ? null : iso(d);
  }
  function normalizeRows(rows, mapping) {
    const records = [], errors = [], seen = new Set();
    (rows || []).slice(1).forEach((row, idx) => {
      const rowNo = idx + 2;
      const get = f => mapping[f] == null ? '' : row[mapping[f]];
      const rawAmount = get('amount'), rawIncome = get('income'), rawExpense = get('expense');
      let income = parseNumber(rawIncome), expense = parseNumber(rawExpense);
      const amount = parseNumber(rawAmount);
      const qty = parseNumber(get('quantity')), unitPrice = parseNumber(get('unitPrice')), unitCost = parseNumber(get('unitCost'));
      if (isNaN(income) && !isNaN(qty) && !isNaN(unitPrice)) income = qty * unitPrice;
      if (isNaN(expense) && !isNaN(qty) && !isNaN(unitCost)) expense = qty * unitCost;
      const type = norm(get('type'));
      if (isNaN(income) && isNaN(expense) && !isNaN(amount)) {
        if (/مصروف|expense|مدفوع|شراء/.test(type) || amount < 0) expense = Math.abs(amount); else income = amount;
      }
      const date = parseDate(get('date'));
      const description = String(get('description') || get('product') || '').trim();
      if (!description && isNaN(income) && isNaN(expense)) { errors.push({ row: rowNo, reason: 'صف فارغ أو بلا وصف ومبلغ' }); return; }
      const badMoney = [[rawAmount, amount], [rawIncome, income], [rawExpense, expense]]
        .find(([raw, val]) => String(raw == null ? '' : raw).trim() !== '' && isNaN(val));
      if (badMoney) {
        errors.push({ row: rowNo, reason: 'مبلغ غير رقمي: ' + String(badMoney[0]).slice(0, 30) }); return;
      }
      if (get('date') !== '' && get('date') != null && !date) { errors.push({ row: rowNo, reason: 'تاريخ غير صالح' }); return; }
      const rec = {
        row: rowNo, date: date || '', description: description || 'بدون وصف',
        category: String(get('category') || 'غير مصنف').trim() || 'غير مصنف',
        product: String(get('product') || '').trim(),
        income: isNaN(income) ? 0 : round2(income), expense: isNaN(expense) ? 0 : round2(expense),
        debt: (() => { const d = parseNumber(get('debt')); return isNaN(d) ? 0 : round2(d); })(),
        dueDate: parseDate(get('dueDate')) || ''
      };
      const key = [rec.date, rec.description, rec.income, rec.expense].join('|');
      if (seen.has(key)) { errors.push({ row: rowNo, reason: 'صف مكرر' }); return; }
      seen.add(key); records.push(rec);
    });
    return { records, errors };
  }
  function extractDataRows(rows) {
    const all = rows || [];
    let best = -1, bestScore = 0;
    all.forEach((row, i) => { const score = Object.keys(detectMapping(row)).length; if (score > bestScore) { bestScore = score; best = i; } });
    if (best < 0 || bestScore < 3) return all;
    const out = [all[best]];
    for (const row of all.slice(best + 1)) {
      if (norm(row && row[0]) === 'الإجمالي' || norm(row && row[0]) === 'الاجمالي') break;
      if ((row || []).some(x => String(x == null ? '' : x).trim() !== '')) out.push(row);
    }
    return out;
  }
  function analyze(records) {
    records = records || [];
    const income = round2(records.reduce((s, r) => s + num(r.income), 0));
    const expense = round2(records.reduce((s, r) => s + num(r.expense), 0));
    const debt = round2(records.reduce((s, r) => s + num(r.debt), 0));
    const byCategory = {}, byMonth = {}, byProduct = {};
    records.forEach(r => {
      const c = byCategory[r.category] || (byCategory[r.category] = { income: 0, expense: 0 });
      c.income = round2(c.income + num(r.income)); c.expense = round2(c.expense + num(r.expense));
      if (r.date) { const m = byMonth[r.date.slice(0, 7)] || (byMonth[r.date.slice(0, 7)] = { income: 0, expense: 0 }); m.income = round2(m.income + num(r.income)); m.expense = round2(m.expense + num(r.expense)); }
      if (r.product) byProduct[r.product] = round2((byProduct[r.product] || 0) + num(r.income));
    });
    const topProducts = Object.entries(byProduct).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, total]) => ({ name, total }));
    const topCategories = Object.entries(byCategory).sort((a, b) => (b[1].expense) - (a[1].expense)).slice(0, 5).map(([name, v]) => ({ name, income: v.income, expense: v.expense }));
    return { count: records.length, income, expense, profit: round2(income - expense), debt, byCategory, byMonth, topProducts, topCategories };
  }
  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('متصفحك لا يدعم فك ملف Excel؛ احفظه CSV وحاول مجددًا');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buffer) {
    const b = new Uint8Array(buffer), dv = new DataView(buffer), files = {};
    let off = 0;
    while (off + 30 <= b.length && dv.getUint32(off, true) === 0x04034b50) {
      const method = dv.getUint16(off + 8, true), size = dv.getUint32(off + 18, true);
      const nameLen = dv.getUint16(off + 26, true), extraLen = dv.getUint16(off + 28, true);
      const name = new TextDecoder().decode(b.slice(off + 30, off + 30 + nameLen));
      const start = off + 30 + nameLen + extraLen, raw = b.slice(start, start + size);
      files[name] = method === 0 ? raw : method === 8 ? await inflate(raw) : null;
      off = start + size;
    }
    return files;
  }
  function xmlText(s) {
    return String(s || '').replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  function colIndex(ref) { let n = 0; for (const c of ref.replace(/\d/g, '')) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; }
  async function parseXLSX(buffer) {
    const files = await unzip(buffer), dec = new TextDecoder(), shared = [];
    const ss = files['xl/sharedStrings.xml'] ? dec.decode(files['xl/sharedStrings.xml']) : '';
    for (const m of ss.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/g)) shared.push([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => xmlText(x[1])).join(''));
    const sheetNames = Object.keys(files).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n) && files[n]);
    if (!sheetNames.length) throw new Error('لا توجد ورقة بيانات في ملف Excel');
    let bestRows = null, bestScore = -1;
    for (const sheetName of sheetNames) {
      const parsed = parseSheetXml(dec.decode(files[sheetName]), shared);
      const data = extractDataRows(parsed);
      const score = Object.keys(detectMapping(data[0] || [])).length * 1000 + data.length;
      if (score > bestScore) { bestScore = score; bestRows = data; }
    }
    return bestRows || [];
  }
  function parseSheetXml(xml, shared) {
    const rows = [];
    for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const cm of rm[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)) {
        const attrs = cm[1] || cm[3] || '', body = cm[2] || '';
        const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1]; if (!ref) continue;
        const idx = colIndex(ref), type = (attrs.match(/\bt="([^"]+)"/) || [])[1];
        let val = ''; const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        const inline = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => xmlText(x[1])).join('');
        if (type === 's') val = shared[Number(v)] || '';
        else if (type === 'inlineStr' || inline) val = inline;
        else if (v != null && v !== '') val = Number(v);
        row[idx] = val;
      }
      rows.push(row);
    }
    return rows;
  }
  function toCSV(rows) {
    const safeCell = c => {
      let v = String(c == null ? '' : c);
      if (/^[=+\-@\t\r]/.test(v) && isNaN(Number(v))) v = "'" + v; // منع حقن صيغ Excel
      return '"' + v.replace(/"/g, '""') + '"';
    };
    return '﻿' + rows.map(r => r.map(safeCell).join(',')).join('\r\n');
  }

  const api = {
    OWNER_EMAIL, DEFAULT_PRICING, PLANS, nextSalaryDate, daysUntil, obligationsBeforeSalary,
    familySummary, upcomingReminders, shopSummary, priceWithCoupon, normalizeSaudiPhone, validateRegistration, upgradeQuote, addYearsIso, subscriptionExpiry, validateSupportMessage, isOwner, roleOf,
    canAccessWorkspace, canWriteWorkspace, approvedRevenue,
    MAX_TRIAL_UPLOAD_BYTES, validateTrialUpload, validateFileSignature, sanitizeText, extractDataRows,
    parseCSV, detectMapping, parseNumber, parseDate, normalizeRows, analyze, parseXLSX, toCSV
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FinanceCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
