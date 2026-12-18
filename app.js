/* مصروفات العائلة والمحل v4.4.0 — واجهة ومنطق التطبيق */
(function () {
  'use strict';
  const C = window.FinanceCore;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n || 0).toLocaleString('ar-SA', { maximumFractionDigits: 2 }) + ' ر.س';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const todayIso = () => new Date().toISOString().slice(0, 10);

  let db = null, auth = null, cloudReady = false;
  try {
    firebase.initializeApp(window.FIREBASE_CONFIG);
    auth = firebase.auth(); db = firebase.firestore(); cloudReady = true;
  } catch (e) { console.warn('Firebase init', e); }

  const state = {
    user: null, pricing: Object.assign({}, C.DEFAULT_PRICING), pricingLoaded: false,
    coupon: null, upgradeCoupon: null, profile: null, subscription: null, workspace: null, localMode: false, cloudWarned: false,
    ownerTab: 'stats', appTab: 'home', subscribers: [], coupons: [], supportMessages: [], routedUid: null, loginFailures: 0, loginLockedUntil: 0
  };

  function show(view) {
    ['Landing', 'Auth', 'Subscribe', 'App', 'Owner'].forEach(v =>
      $('view' + v).classList.toggle('hidden', v !== view));
    window.scrollTo(0, 0);
  }
  function msg(id, text, kind) {
    const el = $(id); if (!el) return;
    el.className = 'msg ' + (kind || 'info'); el.textContent = text;
  }
  function clearMsg(id) { const el = $(id); if (el) { el.className = 'msg'; el.textContent = ''; } }
  let confirmResolve = null;
  function confirmAction(title, text) {
    $('confirmTitle').textContent = title; $('confirmText').textContent = text;
    $('confirmModal').classList.add('open');
    return new Promise(res => { confirmResolve = res; });
  }
  $('confirmYes').onclick = () => { $('confirmModal').classList.remove('open'); if (confirmResolve) confirmResolve(true); };
  $('confirmNo').onclick = () => { $('confirmModal').classList.remove('open'); if (confirmResolve) confirmResolve(false); };

  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', e => {
    e.preventDefault();
    const go = b.getAttribute('data-go');
    if (go === 'login') { clearMsg('authMsg'); show('Auth'); }
    if (go === 'subscribe') { clearMsg('subMsg'); renderSubscribe(); show('Subscribe'); }
  }));
  if (window.FinanceTheme) {
    $('themeSelect').value = window.FinanceTheme.current();
    $('themeSelect').addEventListener('change', e => window.FinanceTheme.apply(e.target.value));
  }
  document.querySelectorAll('.eye').forEach(b => b.addEventListener('click', () => {
    const input = $(b.getAttribute('data-eye'));
    input.type = input.type === 'password' ? 'text' : 'password';
  }));

  /* ===== بودكاست تك الخليج ===== */
  (function podcast() {
    const btn = $('podcastBtn'), audio = $('podcastAudio'), title = $('podcastTitle'), pmsg = $('podcastMsg');
    let fallback = { title: 'تك الخليج — أخبار التكنولوجيا اليومية', audioUrl: '' };
    fetch('https://halshuhib.github.io/netguard-pro/podcast/latest.json', { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(r => r.ok ? r.json() : null).then(j => {
        if (j && j.audioUrl && /^https:\/\/(anchor\.fm|[^/]+\.cloudfront\.net)\//.test(j.audioUrl)) fallback = j;
        title.textContent = fallback.title || '';
      }).catch(() => { title.textContent = fallback.title; });
    btn.addEventListener('click', () => {
      pmsg.textContent = '';
      if (!audio.src && fallback.audioUrl) audio.src = fallback.audioUrl;
      if (!audio.src) { pmsg.textContent = 'تعذر تجهيز الحلقة الآن، حاول بعد قليل.'; return; }
      audio.hidden = false;
      if (audio.paused) { audio.play().catch(() => { pmsg.textContent = 'تعذر التشغيل، اضغط زر التشغيل في المشغل.'; }); btn.textContent = '⏸ تك الخليج — إيقاف مؤقت'; }
      else { audio.pause(); btn.textContent = '▶ تك الخليج — أحدث حلقة'; }
    });
  })();

  /* ===== الأسعار والباقات ===== */
  async function loadPricing() {
    if (cloudReady) {
      try {
        const snap = await db.collection('platform').doc('pricing').get();
        if (snap.exists) state.pricing = Object.assign({}, C.DEFAULT_PRICING, snap.data());
        state.pricingLoaded = true;
      } catch (e) { /* الأسعار الافتراضية المعلنة حتى نشر القواعد */ }
    }
    renderPricing(); renderSubscribe();
  }
  function planCards() {
    return Object.values(C.PLANS).map(p => {
      const price = C.priceWithCoupon(p.id, state.pricing, null);
      return { plan: p, price };
    });
  }
  function renderPricing() {
    $('pricingGrid').innerHTML = planCards().map(({ plan, price }) => `
      <div class="card">
        <h3>${plan.mode === 'family' ? '🏠' : '🏪'} ${esc(plan.name)}</h3>
        <p class="price">${price.base === 0 ? 'مجاني' : fmt(price.base)}${price.base ? ' <small>/ سنة</small>' : ''}</small></p>
        <ul class="tick">${plan.mode === 'family'
          ? '<li>راتب والتزامات وتذكيرات</li><li>' + (plan.paid ? 'تذكيرات غير محدودة ومشاركة حتى 6 أفراد' : 'حتى 10 تذكيرات وفرد واحد') + '</li><li>تحليل Excel وتصدير</li>'
          : '<li>مبيعات ومصروفات وربح وديون ومخزون</li><li>' + (plan.id === 'shop-pro' ? 'أعضاء أكثر وتقارير أوسع' : 'أعضاء أساسيون وتقارير شهرية') + '</li><li>تحليل Excel وتصدير</li>'}</ul>
        <button class="btn ${plan.paid ? 'secondary' : ''}" data-subscribe-plan="${plan.id}">اشترك</button>
      </div>`).join('');
    document.querySelectorAll('[data-subscribe-plan]').forEach(b => b.addEventListener('click', () => {
      const plan = C.PLANS[b.getAttribute('data-subscribe-plan')];
      $('subMode').value = plan.mode; renderSubscribe(); $('subPlan').value = plan.id; updatePriceSummary();
      show('Subscribe');
    }));
  }

  /* ===== خدمات مجانية ===== */
  $('freeSalaryBtn').addEventListener('click', () => {
    const date = C.nextSalaryDate($('freeSalaryDay').value);
    $('freeSalaryResult').textContent = 'باقي ' + C.daysUntil(date) + ' يوم — ' + date;
  });
  $('freeObligationsBtn').addEventListener('click', () => {
    const salary = Number($('freeSalaryAmount').value) || 0;
    const total = $('freeObligations').value.split(/\n+/).reduce((s, line) => s + (C.parseNumber(line) || 0), 0);
    $('freeObligationsResult').textContent = 'المتبقي ' + fmt(salary - total) + ' من ' + fmt(salary);
  });
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function downloadTemplate(name) {
    const b64 = (window.EXCEL_TEMPLATES || {})[name];
    if (!b64) { alert('تعذر تجهيز القالب الآن، حدّث الصفحة وحاول مجددًا.'); return; }
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  $('tplFamily').addEventListener('click', () => downloadTemplate('قالب-مصروفات-العائلة-20-سجل.xlsx'));
  $('tplShop').addEventListener('click', () => downloadTemplate('قالب-مبيعات-المحل-20-سجل.xlsx'));
  $('tplReminders').addEventListener('click', () => downloadTemplate('قالب-التذكيرات-20-سجل.xlsx'));
  async function readSpreadsheet(file) {
    const sizeError = C.validateTrialUpload(file);
    if (sizeError) throw new Error(sizeError);
    const buffer = await file.arrayBuffer();
    const signatureError = C.validateFileSignature(file.name, new Uint8Array(buffer));
    if (signatureError) throw new Error(signatureError);
    if (/\.xlsx$/i.test(file.name)) return C.parseXLSX(buffer);
    return C.extractDataRows(C.parseCSV(new TextDecoder().decode(buffer)));
  }
  function analysisHtml(result, errors) {
    const a = result;
    const months = Object.entries(a.byMonth).sort();
    const max = Math.max(1, ...months.flatMap(([, v]) => [v.income, v.expense]));
    return `<div class="grid" style="margin-top:14px">
      <div class="card"><div class="sub">صفوف محللة</div><div class="stat">${a.count}</div></div>
      <div class="card"><div class="sub">دخل / مبيعات</div><div class="stat">${fmt(a.income)}</div></div>
      <div class="card"><div class="sub">مصروفات</div><div class="stat">${fmt(a.expense)}</div></div>
      <div class="card"><div class="sub">صافي</div><div class="stat">${fmt(a.profit)}</div></div></div>
      ${months.length ? '<h3>الشهور</h3>' + months.map(([m, v]) => `
        <div class="bar-row"><span>${esc(m)} دخل</span><div class="bar"><i style="width:${Math.round(v.income / max * 100)}%"></i></div><span>${fmt(v.income)}</span></div>
        <div class="bar-row"><span>${esc(m)} مصروف</span><div class="bar"><i class="exp" style="width:${Math.round(v.expense / max * 100)}%"></i></div><span>${fmt(v.expense)}</span></div>`).join('') : ''}
      ${a.topCategories.length ? '<h3>أكبر فئات المصروف</h3><table><tr><th>الفئة</th><th>دخل</th><th>مصروف</th></tr>' +
        a.topCategories.map(c => `<tr><td>${esc(c.name)}</td><td>${fmt(c.income)}</td><td>${fmt(c.expense)}</td></tr>`).join('') + '</table>' : ''}
      ${a.topProducts.length ? '<h3>أفضل المنتجات</h3><table><tr><th>المنتج</th><th>المبيعات</th></tr>' +
        a.topProducts.map(p => `<tr><td>${esc(p.name)}</td><td>${fmt(p.total)}</td></tr>`).join('') + '</table>' : ''}
      ${errors && errors.length ? '<h3>صفوف محجوزة بأخطاء (' + errors.length + ')</h3><table><tr><th>الصف</th><th>السبب</th></tr>' +
        errors.slice(0, 20).map(e => `<tr><td>${e.row}</td><td>${esc(e.reason)}</td></tr>`).join('') + '</table>' : ''}`;
  }
  $('freeFile').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    $('freeAnalysisResult').innerHTML = '<p class="sub">جارٍ التحليل داخل متصفحك…</p>';
    try {
      const rows = await readSpreadsheet(file);
      if (!rows.length) throw new Error('الملف فارغ');
      const { records, errors } = C.normalizeRows(rows, C.detectMapping(rows[0]));
      $('freeAnalysisResult').innerHTML = analysisHtml(C.analyze(records), errors);
    } catch (err) { $('freeAnalysisResult').innerHTML = '<div class="msg err" style="display:block">' + esc(err.message) + '</div>'; }
  });

  /* ===== الاشتراك والكوبون ===== */
  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.trim().toUpperCase()));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function renderSubscribe() {
    const mode = $('subMode').value;
    const plans = Object.values(C.PLANS).filter(p => p.mode === mode);
    const current = $('subPlan').value;
    $('subPlan').innerHTML = plans.map(p => {
      const price = C.priceWithCoupon(p.id, state.pricing, null);
      return `<option value="${p.id}">${esc(p.name)} — ${price.base === 0 ? 'مجاني' : fmt(price.base) + ' / سنة'}</option>`;
    }).join('');
    if (plans.some(p => p.id === current)) $('subPlan').value = current;
    updatePriceSummary();
  }
  $('subMode').addEventListener('change', () => { state.coupon = null; $('couponState').textContent = 'بلا خصم'; renderSubscribe(); });
  $('subPlan').addEventListener('change', updatePriceSummary);
  function updatePriceSummary() {
    const planId = $('subPlan').value || (C.PLANS[$('subMode').value + '-free'] ? $('subMode').value + '-free' : 'family-free');
    const price = C.priceWithCoupon(planId, state.pricing, state.coupon);
    if (!price) return;
    $('priceSummary').innerHTML = price.discount
      ? `<p>السعر <s>${fmt(price.base)}</s> <strong class="price">${price.total === 0 ? 'مجاني' : fmt(price.total)}</strong>
         <span class="badge ok">خصم ${price.discountPercent}% مطبق</span></p>`
      : `<p>الإجمالي <strong class="price">${price.base === 0 ? 'مجاني' : fmt(price.base)}</strong>
         ${price.base ? '<span class="sub">/ سنة، تحويل واعتماد مالك بعد إعلان فتح الدفع</span>' : ''}</p>`;
  }
  $('applyCouponBtn').addEventListener('click', async () => {
    const code = $('subCoupon').value.trim();
    state.coupon = null;
    if (!code) { $('couponState').textContent = 'بلا خصم'; updatePriceSummary(); return; }
    $('couponState').textContent = 'جارٍ التحقق من الكود…';
    try {
      if (!cloudReady) throw new Error('الخدمة غير متصلة الآن');
      const hash = await sha256(code);
      const snap = await db.collection('coupons').doc(hash).get();
      if (!snap.exists || snap.data().active === false) throw new Error('الكود غير صالح أو موقوف');
      state.coupon = Object.assign({ applied: true }, snap.data());
      const price = C.priceWithCoupon($('subPlan').value, state.pricing, state.coupon);
      if (!price.discount) { state.coupon = null; throw new Error('الكود لا ينطبق على هذه الباقة'); }
      $('couponState').textContent = 'تم تطبيق خصم ' + state.coupon.discountPercent + '%';
    } catch (err) {
      $('couponState').textContent = err.code === 'permission-denied'
        ? 'تعذر التحقق سحابيًا الآن: قواعد المنصة لم تُنشر بعد، ولن يُحتسب خصم دون تحقق'
        : err.message;
    }
    updatePriceSummary();
  });

  /* ===== الحساب والمساحة ===== */
  function emptyData(mode) {
    return mode === 'shop'
      ? { sales: [], expenses: [], debts: [], dues: [], inventory: [], reminders: [], auditLog: [], supportMessages: [] }
      : { salaryAmount: 0, salaryDay: 27, obligations: [], expenses: [], reminders: [], auditLog: [], supportMessages: [] };
  }
  function localKey(email) { return 'fm4:' + String(email || '').toLowerCase(); }
  function profileOf() {
    const sub = state.subscription || {}, ws = state.workspace || {}, saved = state.profile || {};
    return {
      username: saved.username || sub.username || sub.name || ws.ownerName || (state.user && state.user.displayName) || '',
      phone: saved.phone || sub.phone || ws.ownerPhone || '',
      email: (state.user && state.user.email) || sub.email || ws.ownerEmail || ''
    };
  }
  function syncProfile() {
    const profile = profileOf();
    if (profile.username || profile.phone) state.profile = profile;
    if (state.subscription) {
      if (profile.username) { state.subscription.username = profile.username; state.subscription.name = profile.username; }
      if (profile.phone) state.subscription.phone = profile.phone;
    }
    if (state.workspace) {
      if (profile.username) state.workspace.ownerName = profile.username;
      if (profile.phone) state.workspace.ownerPhone = profile.phone;
      if (profile.email) state.workspace.ownerEmail = profile.email;
    }
    return profile;
  }
  function ensureWorkspaceShape() {
    const ws = state.workspace; if (!ws) return null;
    ws.mode = ws.mode === 'shop' ? 'shop' : 'family';
    ws.name = ws.name || (ws.mode === 'shop' ? 'محلي' : 'عائلتي');
    ws.members = ws.members || {};
    if (state.user) ws.members[state.user.email.toLowerCase()] = ws.members[state.user.email.toLowerCase()] || 'owner';
    ws.data = Object.assign(emptyData(ws.mode), ws.data || {});
    syncProfile();
    return ws;
  }
  function audit(action, detail) {
    const ws = state.workspace; if (!ws) return;
    ws.data = ws.data || {}; ws.data.auditLog = Array.isArray(ws.data.auditLog) ? ws.data.auditLog : [];
    ws.data.auditLog.push({
      id: uid(), at: new Date().toISOString(),
      actor: profileOf().username || (state.user && state.user.email) || '--',
      action: C.sanitizeText(action, 80), detail: C.sanitizeText(detail || '', 160)
    });
    if (ws.data.auditLog.length > 200) ws.data.auditLog = ws.data.auditLog.slice(-200);
  }
  function saveLocal() {
    if (!state.user) return;
    syncProfile();
    try {
      localStorage.setItem(localKey(state.user.email), JSON.stringify({
        profile: state.profile, subscription: state.subscription, workspace: state.workspace,
        savedAt: new Date().toISOString()
      }));
    } catch (e) { console.warn('local save', e); }
  }
  function loadLocal(email) {
    try { return JSON.parse(localStorage.getItem(localKey(email)) || 'null'); } catch (e) { return null; }
  }
  async function persistSubscription() {
    saveLocal();
    if (!cloudReady || !state.user || !state.subscription) return false;
    try {
      await db.collection('subscriptions').doc(state.user.uid).set(state.subscription, { merge: true });
      return true;
    } catch (e) { return false; }
  }
  async function persistWorkspace() {
    if (state.workspace) state.workspace.updatedAt = new Date().toISOString();
    saveLocal();
    if (!cloudReady || !state.workspace) { state.localMode = true; return true; }
    try {
      await db.collection('workspaces').doc(state.workspace.id).set(state.workspace, { merge: true });
      await persistSubscription();
      state.localMode = false; state.cloudWarned = false;
      return true;
    } catch (e) {
      state.localMode = true;
      if (!state.cloudWarned) {
        state.cloudWarned = true;
        msg('appMsg', 'وضع محلي كامل: بياناتك محفوظة في هذا المتصفح وتستطيع عرضها وإدخالها وتعديلها. الحفظ السحابي يبدأ بعد نشر قواعد المنصة مرة واحدة.', 'info');
      }
      return false;
    }
  }
  async function createSubscriptionAndWorkspace(user, form) {
    const plan = C.PLANS[form.planId];
    const price = C.priceWithCoupon(form.planId, state.pricing, state.coupon);
    const now = new Date().toISOString();
    const subscription = {
      uid: user.uid, email: user.email.toLowerCase(), username: form.username, name: form.username, phone: form.phone, mode: form.mode,
      planId: form.planId, base: price.base, discountPercent: price.discountPercent,
      total: price.total, totalPaid: 0,
      status: price.total === 0 ? 'active' : 'pending',
      approvedByOwner: price.total === 0 && price.base > 0 ? false : price.total === 0,
      couponApplied: !!state.coupon, marketingOptIn: !!form.marketingOptIn, createdAt: now, updatedAt: now, archived: false,
      expiresAt: plan.paid && price.total === 0 ? C.addYearsIso(now, 1) : ''
    };
    if (price.total === 0 && price.base > 0 && state.coupon) subscription.status = 'active';
    const workspace = {
      id: user.uid, ownerUid: user.uid, mode: form.mode, name: form.spaceName,
      ownerName: form.username, ownerPhone: form.phone, ownerEmail: user.email.toLowerCase(),
      members: { [user.email.toLowerCase()]: 'owner' }, createdAt: now, updatedAt: now, data: emptyData(form.mode)
    };
    state.profile = { username: form.username, phone: form.phone, email: user.email.toLowerCase() };
    state.subscription = subscription; state.workspace = workspace; audit('إنشاء اشتراك ومساحة', form.mode === 'shop' ? 'محل صغير' : 'عائلة'); saveLocal();
    if (cloudReady) {
      try {
        await db.collection('subscriptions').doc(user.uid).set(subscription);
        await db.collection('workspaces').doc(user.uid).set(workspace);
        state.localMode = false;
      } catch (e) {
        state.localMode = true;
        msg('subMsg', 'أُنشئ اشتراكك ومساحتك وتستطيع استخدامها الآن. بياناتك محفوظة كاملة في هذا المتصفح، والحفظ السحابي يبدأ بعد نشر قواعد المنصة مرة واحدة.', 'info');
      }
    } else state.localMode = true;
    return subscription;
  }
  $('subscribeForm').addEventListener('submit', async e => {
    e.preventDefault(); clearMsg('subMsg');
    const checked = C.validateRegistration({
      username: $('subName').value, phone: $('subPhone').value, email: $('subEmail').value
    });
    if (!checked.ok) { msg('subMsg', checked.error, 'err'); return; }
    const form = {
      username: checked.username, name: checked.username, phone: checked.phone, email: checked.email,
      password: $('subPassword').value, mode: $('subMode').value,
      spaceName: $('subSpaceName').value.trim(), planId: $('subPlan').value,
      marketingOptIn: $('subMarketing').checked
    };
    if (!form.spaceName) { msg('subMsg', 'اسم العائلة أو المحل إلزامي.', 'err'); return; }
    const completingExisting = !!(auth.currentUser && auth.currentUser.email.toLowerCase() === form.email);
    if (!$('subPrivacy').checked) {
      msg('subMsg', 'وافق على سياسة الخصوصية وأقل بيانات قبل إنشاء الاشتراك.', 'err'); return;
    }
    if (!completingExisting && !/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(form.password)) {
      msg('subMsg', 'كلمة المرور للحساب الجديد 8 أحرف على الأقل وفيها حرف ورقم.', 'err'); return;
    }
    if (C.isOwner(form.email)) {
      msg('subMsg', 'هذا بريد مالك المنصة، ودخوله للوحة المالك فقط. لاستخدام النظام كعميل اشترك ببريد منفصل وطبّق كود الخصم الذي تنشئه من لوحة المالك.', 'err');
      return;
    }
    $('subscribeSubmit').disabled = true;
    try {
      let user;
      if (auth.currentUser && auth.currentUser.email.toLowerCase() === form.email.toLowerCase()) user = auth.currentUser;
      else {
        const cred = await auth.createUserWithEmailAndPassword(form.email, form.password);
        user = cred.user;
      }
      state.user = user;
      if (user.updateProfile && user.displayName !== form.username) {
        try { await user.updateProfile({ displayName: form.username }); } catch (e) { /* الاسم محفوظ في الاشتراك والمساحة */ }
      }
      /* إن أدخل كودًا ولم يطبقه بعد، نتحقق الآن قبل إنشاء الاشتراك */
      if ($('subCoupon').value.trim() && !state.coupon) await $('applyCouponBtn').click();
      const sub = await createSubscriptionAndWorkspace(user, form);
      msg('subMsg', sub.status === 'active'
        ? 'تم إنشاء اشتراكك ومساحتك بنجاح.'
        : 'سُجّل طلب اشتراكك. التفعيل بعد التحويل واعتماد مالك المنصة وإعلان فتح الدفع، ومساحتك التجريبية جاهزة الآن.', 'ok');
      setTimeout(() => enterApp(), 600);
    } catch (err) {
      msg('subMsg', authError(err), 'err');
    } finally { $('subscribeSubmit').disabled = false; }
  });
  function authError(err) {
    const map = {
      'auth/email-already-in-use': 'البريد مسجل من قبل، سجّل الدخول بدل إنشاء حساب جديد.',
      'auth/invalid-email': 'صيغة البريد غير صحيحة.',
      'auth/weak-password': 'كلمة المرور ضعيفة، اختر 8 أحرف على الأقل وفيها حرف ورقم.',
      'auth/user-not-found': 'لا يوجد حساب بهذا البريد.',
      'auth/wrong-password': 'كلمة المرور غير صحيحة.',
      'auth/invalid-credential': 'بيانات الدخول غير صحيحة.',
      'auth/too-many-requests': 'محاولات كثيرة، انتظر قليلًا ثم حاول.'
    };
    return map[err.code] || 'تعذر إتمام العملية الآن. تحقق من بياناتك وحاول مجددًا.';
  }
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault(); clearMsg('authMsg');
    if (Date.now() < state.loginLockedUntil) {
      msg('authMsg', 'محاولات دخول كثيرة. انتظر دقيقة ثم حاول مجددًا، أو استخدم استعادة كلمة المرور.', 'err');
      return;
    }
    try {
      const cred = await auth.signInWithEmailAndPassword($('loginEmail').value.trim(), $('loginPassword').value);
      state.loginFailures = 0;
      state.user = cred.user;
      await routeAfterLogin();
      if (state.workspace) { audit('تسجيل دخول', ''); saveLocal(); }
    } catch (err) {
      state.loginFailures++;
      if (state.loginFailures >= 5) { state.loginLockedUntil = Date.now() + 60000; state.loginFailures = 0; }
      msg('authMsg', authError(err), 'err');
    }
  });
  $('resetBtn').addEventListener('click', async () => {
    const email = $('loginEmail').value.trim();
    if (!email) { msg('authMsg', 'أدخل بريدك أولًا ثم اضغط نسيت كلمة المرور.', 'err'); return; }
    try {
      await auth.sendPasswordResetEmail(email);
      msg('authMsg', 'أُرسل رابط استعادة كلمة المرور إلى بريدك. افتح أحدث رسالة فقط، فكل طلب جديد يلغي الرابط السابق.', 'ok');
    } catch (err) { msg('authMsg', authError(err), 'err'); }
  });
  $('logoutBtn').addEventListener('click', async () => {
    await auth.signOut();
    state.user = null; state.profile = null; state.workspace = null; state.subscription = null; state.upgradeCoupon = null; state.routedUid = null;
    updateAuthButtons(); show('Landing');
  });
  function updateAuthButtons() {
    $('authButtons').classList.toggle('hidden', !!state.user);
    $('userButtons').classList.toggle('hidden', !state.user);
    if (state.user) {
      const profile = syncProfile();
      $('userName').textContent = C.isOwner(state.user.email)
        ? 'مالك المنصة' : ('مرحبًا ' + (profile.username || state.user.displayName || 'بك'));
      $('userEmail').textContent = state.user.email;
    }
  }
  function prepareCompleteSubscription() {
    if (!state.user || C.isOwner(state.user.email)) return;
    const profile = syncProfile();
    $('subEmail').value = state.user.email;
    if (profile.username) $('subName').value = profile.username;
    if (profile.phone) $('subPhone').value = profile.phone;
    $('subPassword').required = false;
    $('subscribeSubmit').textContent = 'إكمال إنشاء مساحتي والدخول إليها';
    msg('subMsg', 'حسابك موجود. أكمل اسم المستخدم ورقم الجوال واسم المحل أو العائلة، وستُنشأ مساحتك فورًا دون حساب جديد ودون إعادة كلمة المرور.', 'info');
  }
  async function routeAfterLogin() {
    updateAuthButtons();
    if (!state.user) { show('Landing'); return; }
    if (C.isOwner(state.user.email)) { show('Owner'); await renderOwner(); return; }
    await loadSubscriber();
    updateAuthButtons();
    if (state.workspace) enterApp();
    else { renderSubscribe(); show('Subscribe'); prepareCompleteSubscription(); }
  }
  async function loadSubscriber() {
    state.localMode = false;
    const local = loadLocal(state.user.email);
    if (local) {
      state.profile = local.profile || null;
      state.subscription = local.subscription || null;
      state.workspace = local.workspace || null;
    }
    let cloudSubscription = null, cloudWorkspace = null, cloudError = false;
    if (cloudReady) {
      try {
        const snap = await db.collection('subscriptions').doc(state.user.uid).get();
        if (snap.exists) cloudSubscription = snap.data();
      } catch (e) { cloudError = true; }
      try {
        const snap = await db.collection('workspaces').doc(state.user.uid).get();
        if (snap.exists) cloudWorkspace = Object.assign({ id: snap.id }, snap.data());
      } catch (e) { cloudError = true; }
    }
    if (cloudSubscription) state.subscription = Object.assign({}, state.subscription || {}, cloudSubscription);
    if (cloudWorkspace) {
      const localTime = state.workspace && state.workspace.updatedAt || '';
      const cloudTime = cloudWorkspace.updatedAt || '';
      if (!state.workspace || cloudTime >= localTime) state.workspace = cloudWorkspace;
    }
    state.localMode = cloudError || !cloudWorkspace;
    /* استرجاع اشتراك حالي جزئي: اشتراك بلا مساحة يُكمل بمساحة فارغة، ومساحة بلا اشتراك تُكمل بباقة مجانية */
    if (state.subscription && !state.workspace) {
      const mode = state.subscription.mode === 'shop' ? 'shop' : 'family';
      state.workspace = {
        id: state.user.uid, ownerUid: state.user.uid, mode,
        name: state.subscription.spaceName || (mode === 'shop' ? 'محلي' : 'عائلتي'),
        ownerName: state.subscription.username || state.subscription.name || '',
        ownerPhone: state.subscription.phone || '', ownerEmail: state.user.email.toLowerCase(),
        members: { [state.user.email.toLowerCase()]: 'owner' },
        createdAt: state.subscription.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(), data: emptyData(mode)
      };
    }
    if (state.workspace && !state.subscription) {
      const mode = state.workspace.mode === 'shop' ? 'shop' : 'family';
      state.subscription = {
        uid: state.user.uid, email: state.user.email.toLowerCase(),
        username: state.workspace.ownerName || state.user.displayName || '',
        name: state.workspace.ownerName || state.user.displayName || '',
        phone: state.workspace.ownerPhone || '', mode, planId: mode + '-free',
        base: 0, discountPercent: 0, total: 0, totalPaid: 0, status: 'active',
        approvedByOwner: true, createdAt: state.workspace.createdAt || new Date().toISOString(), archived: false
      };
    }
    if (state.workspace) { ensureWorkspaceShape(); saveLocal(); }
  }
  /* ===== تطبيق المشترك ===== */
  function enterApp() {
    if (!state.user || !state.workspace) return;
    updateAuthButtons(); show('App');
    const ws = ensureWorkspaceShape();
    const profile = syncProfile();
    $('appTitle').textContent = (ws.mode === 'shop' ? '🏪 ' : '🏠 ') + ws.name;
    const planName = state.subscription && C.PLANS[state.subscription.planId]
      ? C.PLANS[state.subscription.planId].name : '--';
    $('appProfile').textContent = 'مرحبًا ' + (profile.username || 'بك') +
      (profile.phone ? ' · الجوال ' + profile.phone : '') +
      ' · ' + profile.email + ' · الباقة: ' + planName +
      (state.localMode ? ' · وضع محلي كامل محفوظ في هذا المتصفح' : ' · محفوظ سحابيًا');
    const tabs = ws.mode === 'shop'
      ? [['home', 'نظرة عامة'], ['sales', 'المبيعات والمصروفات'], ['debts', 'الديون والمستحقات'], ['inventory', 'المخزون'], ['analysis', 'تحليل Excel'], ['upgrade', 'ترقية وتجديد الباقة'], ['support', 'الدعم والبريد الداخلي'], ['members', 'الأعضاء والنسخ']]
      : [['home', 'الراتب والمتبقي'], ['obligations', 'الالتزامات'], ['reminders', 'التذكيرات'], ['analysis', 'تحليل Excel'], ['upgrade', 'ترقية وتجديد الباقة'], ['support', 'الدعم والبريد الداخلي'], ['members', 'الأعضاء والنسخ']];
    $('appTabs').innerHTML = tabs.map(([id, label]) =>
      `<button data-app-tab="${id}" class="${state.appTab === id ? 'active' : ''}">${label}</button>`).join('');
    document.querySelectorAll('[data-app-tab]').forEach(b => b.addEventListener('click', () => {
      state.appTab = b.getAttribute('data-app-tab'); enterApp();
    }));
    const expiry = C.subscriptionExpiry(state.subscription);
    const reminder = $('subscriptionReminder');
    reminder.className = 'msg ' + (expiry.level === 'expired' || expiry.level === 'warn7' ? 'err'
      : expiry.level === 'warn30' || expiry.level === 'pending' ? 'info' : 'ok');
    reminder.innerHTML = esc(expiry.message) +
      (expiry.level !== 'free' ? ' <button class="btn secondary" id="expiryUpgradeBtn" type="button">ترقية / تجديد الآن</button>' : '');
    const expiryBtn = $('expiryUpgradeBtn');
    if (expiryBtn) expiryBtn.addEventListener('click', () => { state.appTab = 'upgrade'; enterApp(); });
    if (state.localMode) msg('appMsg', 'وضع محلي كامل: تستطيع عرض بياناتك وإدخالها وحفظها في هذا المتصفح الآن. الحفظ السحابي يبدأ بعد نشر قواعد المنصة مرة واحدة.', 'info');
    else if (state.subscription && state.subscription.status === 'pending')
      msg('appMsg', 'طلب اشتراكك المدفوع مسجل وبانتظار اعتماد مالك المنصة بعد التحويل وإعلان فتح الدفع. مساحتك تعمل الآن بحدود التجربة.', 'info');
    else clearMsg('appMsg');
    renderAppTab();
  }
  function listTable(items, columns, archiveKey) {
    const active = (items || []).filter(x => !x.archived);
    if (!active.length) return '<p class="sub">لا توجد عناصر بعد. أضف أول عنصر من النموذج أعلاه.</p>';
    return '<table><tr>' + columns.map(c => `<th>${c[0]}</th>`).join('') + '<th>إجراء</th></tr>' +
      active.map(x => '<tr>' + columns.map(c => `<td>${esc(c[1](x))}</td>`).join('') +
        `<td><button class="btn secondary" data-archive="${archiveKey}:${x.id}">أرشفة</button></td></tr>`).join('') + '</table>';
  }
  function bindArchive() {
    document.querySelectorAll('[data-archive]').forEach(b => b.addEventListener('click', async () => {
      const [key, id] = b.getAttribute('data-archive').split(':');
      const item = (state.workspace.data[key] || []).find(x => x.id === id);
      if (!item) return;
      if (!await confirmAction('أرشفة عنصر', 'سيُؤرشف «' + (item.name || item.description || 'العنصر') + '» ويختفي من القوائم النشطة دون حذف.')) return;
      item.archived = true; audit('أرشفة عنصر', item.name || item.description || key); await persistWorkspace(); enterApp();
    }));
  }
  function addForm(fields, buttonLabel) {
    return '<form class="add-form card" style="margin-bottom:16px">' +
      fields.map(f => `<label>${f.label}</label>` +
        (f.type === 'select'
          ? `<select name="${f.name}">${f.options.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>`
          : `<input name="${f.name}" type="${f.type || 'text'}" ${f.required ? 'required' : ''} ${f.step ? 'step="' + f.step + '"' : ''} placeholder="${f.placeholder || ''}">`)).join('') +
      `<p><button class="btn" type="submit">${buttonLabel}</button></p></form>`;
  }
  function bindAddForm(handler) {
    const form = document.querySelector('.add-form'); if (!form) return;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      for (const key of Object.keys(data)) {
        if (typeof data[key] === 'string') data[key] = C.sanitizeText(data[key], 200);
      }
      const numericFields = ['amount', 'salaryAmount', 'quantity', 'minQuantity', 'unitPrice'];
      for (const field of numericFields) {
        if (data[field] !== undefined && data[field] !== '') {
          const n = Number(data[field]);
          if (!Number.isFinite(n) || n < 0 || n > 1000000000) {
            msg('appMsg', 'قيمة رقمية غير صالحة: أدخل رقمًا موجبًا معقولًا.', 'err'); return;
          }
        }
      }
      if (data.salaryDay !== undefined && (Number(data.salaryDay) < 1 || Number(data.salaryDay) > 31)) {
        msg('appMsg', 'يوم نزول الراتب بين 1 و31.', 'err'); return;
      }
      for (const field of ['date', 'dueDate']) {
        if (data[field] && !C.parseDate(data[field])) {
          msg('appMsg', 'تاريخ غير صالح، صحّحه ثم حاول مجددًا.', 'err'); return;
        }
      }
      if (data.email !== undefined) {
        const email = String(data.email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          msg('appMsg', 'بريد العضو غير صحيح.', 'err'); return;
        }
        if (C.isOwner(email)) {
          msg('appMsg', 'بريد مالك المنصة لا يُضاف عضوًا في مساحة مشترك؛ المالك يدخل لوحته فقط.', 'err'); return;
        }
        data.email = email;
      }
      handler(data);
      audit('إضافة أو تعديل بيانات', data.description || data.name || data.email || '');
      await persistWorkspace(); enterApp();
    });
  }
  function renderAppTab() {
    const ws = state.workspace, d = ws.data, tab = state.appTab, body = $('appBody');
    if (ws.mode === 'family') {
      const s = C.familySummary(d);
      if (tab === 'home') {
        body.innerHTML = `<div class="grid">
          <div class="card"><div class="sub">الراتب القادم</div><div class="stat">${s.daysToSalary} يوم</div><p class="sub">${s.salaryDate}</p></div>
          <div class="card"><div class="sub">الراتب</div><div class="stat">${fmt(s.salary)}</div></div>
          <div class="card"><div class="sub">التزامات قبل الراتب</div><div class="stat">${fmt(s.obligationsTotal)}</div><p class="sub">${s.dueCount} قادمة · ${s.overdueCount} متأخرة</p></div>
          <div class="card"><div class="sub">المتبقي المتوقع</div><div class="stat">${fmt(s.remaining)}</div></div></div>
          <form class="add-form card" style="margin-top:16px"><h3>إعداد الراتب</h3>
            <label>مبلغ الراتب</label><input name="salaryAmount" type="number" step="0.01" value="${d.salaryAmount || ''}">
            <label>يوم نزول الراتب</label><input name="salaryDay" type="number" min="1" max="31" value="${d.salaryDay || 27}">
            <p><button class="btn" type="submit">حفظ</button></p></form>
          <h3>مصروفات مسجلة</h3>` +
          addForm([
            { name: 'description', label: 'الوصف', required: true },
            { name: 'category', label: 'الفئة', placeholder: 'منزل، نقل، تعليم…' },
            { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', required: true },
            { name: 'date', label: 'التاريخ', type: 'date' }
          ], 'إضافة مصروف') +
          listTable(d.expenses, [['الوصف', x => x.description], ['الفئة', x => x.category || '--'], ['المبلغ', x => fmt(x.amount)], ['التاريخ', x => x.date || '--']], 'expenses');
        bindAddForm(data => {
          if (data.salaryAmount !== undefined && data.description === undefined) {
            d.salaryAmount = Number(data.salaryAmount) || 0; d.salaryDay = Number(data.salaryDay) || 27;
          } else d.expenses.push({ id: uid(), description: data.description, category: data.category, amount: Number(data.amount) || 0, date: data.date || todayIso() });
        });
      } else if (tab === 'obligations') {
        body.innerHTML = '<h3>التزامات قبل الراتب القادم</h3><p class="sub">مجموعها ' + fmt(s.obligationsTotal) + ' والراتب القادم ' + s.salaryDate + '</p>' +
          addForm([
            { name: 'name', label: 'الالتزام', required: true, placeholder: 'إيجار، قسط، فاتورة…' },
            { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', required: true },
            { name: 'dueDate', label: 'تاريخ الاستحقاق', type: 'date', required: true }
          ], 'إضافة التزام') +
          listTable(d.obligations, [['الالتزام', x => x.name], ['المبلغ', x => fmt(x.amount)], ['الاستحقاق', x => x.dueDate]], 'obligations');
        bindAddForm(data => d.obligations.push({ id: uid(), name: data.name, amount: Number(data.amount) || 0, dueDate: data.dueDate }));
      } else if (tab === 'reminders') {
        const up = C.upcomingReminders(d.reminders, todayIso(), 365);
        body.innerHTML = '<h3>تذكيرات الوثائق والفواتير والاشتراكات</h3><p class="sub">نذكّرك قبل 30 و7 ويوم واحد من التاريخ الذي تدخله. تحقق دائمًا من الجهة الرسمية، ولا تدخل أرقام وثائق أو صورها.</p>' +
          addForm([
            { name: 'name', label: 'الاسم', required: true, placeholder: 'استمارة السيارة، اشتراك…' },
            { name: 'kind', label: 'النوع', type: 'select', options: [['وثيقة', 'وثيقة'], ['فاتورة', 'فاتورة'], ['اشتراك', 'اشتراك'], ['سيارة', 'سيارة'], ['أخرى', 'أخرى']] },
            { name: 'date', label: 'تاريخ الانتهاء', type: 'date', required: true }
          ], 'إضافة تذكير') +
          (up.length ? '<table><tr><th>الاسم</th><th>النوع</th><th>الانتهاء</th><th>المتبقي</th><th>إجراء</th></tr>' +
            up.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.kind || '--')}</td><td>${esc(r.date)}</td>
              <td><span class="badge ${r.daysLeft < 0 ? 'bad' : r.daysLeft <= 7 ? 'warn' : 'ok'}">${r.daysLeft < 0 ? 'انتهى قبل ' + Math.abs(r.daysLeft) + ' يوم' : 'باقي ' + r.daysLeft + ' يوم'}</span></td>
              <td><button class="btn secondary" data-archive="reminders:${r.id}">أرشفة</button></td></tr>`).join('') + '</table>'
            : '<p class="sub">لا توجد تذكيرات بعد.</p>');
        bindAddForm(data => d.reminders.push({ id: uid(), name: data.name, kind: data.kind, date: data.date }));
      }
    } else {
      const s = C.shopSummary(d);
      if (tab === 'home') {
        body.innerHTML = `<div class="grid">
          <div class="card"><div class="sub">المبيعات</div><div class="stat">${fmt(s.sales)}</div></div>
          <div class="card"><div class="sub">المصروفات</div><div class="stat">${fmt(s.expenses)}</div></div>
          <div class="card"><div class="sub">الربح الداخلي</div><div class="stat">${fmt(s.profit)}</div></div>
          <div class="card"><div class="sub">ديون عملاء</div><div class="stat">${fmt(s.debts)}</div></div>
          <div class="card"><div class="sub">مستحقات موردين</div><div class="stat">${fmt(s.dues)}</div></div>
          <div class="card"><div class="sub">قيمة المخزون</div><div class="stat">${fmt(s.stockValue)}</div>
          <p class="sub">${s.lowStock.length} صنف عند حد النفاد أو أقل</p></div></div>
          <p class="sub" style="margin-top:14px">تسجيل داخلي للمبيعات والربح، وليس فوترة ضريبية ZATCA.</p>`;
      } else if (tab === 'sales') {
        body.innerHTML = '<h3>المبيعات والمصروفات</h3>' +
          addForm([
            { name: 'kind', label: 'النوع', type: 'select', options: [['sales', 'مبيعة'], ['expenses', 'مصروف']] },
            { name: 'description', label: 'الوصف / المنتج', required: true },
            { name: 'category', label: 'الفئة' },
            { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', required: true },
            { name: 'date', label: 'التاريخ', type: 'date' }
          ], 'إضافة حركة') +
          '<h3>المبيعات</h3>' + listTable(d.sales, [['الوصف', x => x.description], ['الفئة', x => x.category || '--'], ['المبلغ', x => fmt(x.amount)], ['التاريخ', x => x.date || '--']], 'sales') +
          '<h3>المصروفات</h3>' + listTable(d.expenses, [['الوصف', x => x.description], ['الفئة', x => x.category || '--'], ['المبلغ', x => fmt(x.amount)], ['التاريخ', x => x.date || '--']], 'expenses');
        bindAddForm(data => d[data.kind].push({ id: uid(), description: data.description, category: data.category, amount: Number(data.amount) || 0, date: data.date || todayIso() }));
      } else if (tab === 'debts') {
        body.innerHTML = '<h3>ديون العملاء ومستحقات الموردين</h3>' +
          addForm([
            { name: 'kind', label: 'النوع', type: 'select', options: [['debts', 'دين عميل'], ['dues', 'مستحق مورد']] },
            { name: 'name', label: 'الاسم', required: true },
            { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', required: true },
            { name: 'dueDate', label: 'تاريخ الاستحقاق', type: 'date' }
          ], 'إضافة') +
          '<h3>ديون العملاء: ' + fmt(s.debts) + '</h3>' + listTable(d.debts, [['العميل', x => x.name], ['المبلغ', x => fmt(x.amount)], ['الاستحقاق', x => x.dueDate || '--']], 'debts') +
          '<h3>مستحقات الموردين: ' + fmt(s.dues) + '</h3>' + listTable(d.dues, [['المورد', x => x.name], ['المبلغ', x => fmt(x.amount)], ['الاستحقاق', x => x.dueDate || '--']], 'dues');
        bindAddForm(data => d[data.kind].push({ id: uid(), name: data.name, amount: Number(data.amount) || 0, dueDate: data.dueDate, settled: false }));
      } else if (tab === 'inventory') {
        body.innerHTML = '<h3>المخزون البسيط</h3>' +
          addForm([
            { name: 'name', label: 'الصنف', required: true },
            { name: 'quantity', label: 'الكمية', type: 'number', step: '0.01', required: true },
            { name: 'minQuantity', label: 'حد التنبيه', type: 'number', step: '0.01' },
            { name: 'unitPrice', label: 'سعر الوحدة', type: 'number', step: '0.01' }
          ], 'إضافة صنف') +
          listTable(d.inventory, [['الصنف', x => x.name], ['الكمية', x => x.quantity],
            ['الحالة', x => Number(x.quantity) <= Number(x.minQuantity || 0) ? '⚠️ عند حد النفاد' : 'متوفر'],
            ['القيمة', x => fmt(Number(x.quantity) * Number(x.unitPrice || 0))]], 'inventory');
        bindAddForm(data => d.inventory.push({ id: uid(), name: data.name, quantity: Number(data.quantity) || 0, minQuantity: Number(data.minQuantity) || 0, unitPrice: Number(data.unitPrice) || 0 }));
      }
    }
    if (tab === 'analysis') {
      body.innerHTML = `<h3>تحليل Excel / CSV داخل متصفحك</h3>
        <p class="sub">الملف لا يُرفع لأي خادم. <strong>حد التجربة: 512 كيلوبايت كحد أقصى.</strong> أعمدة معروفة: التاريخ، الوصف، الفئة، المنتج، المبلغ، مبيعات، مصروفات.</p>
        <input id="appFile" type="file" accept=".xlsx,.csv,.tsv,text/csv">
        <div id="appAnalysis"></div>`;
      $('appFile').addEventListener('change', async e => {
        const file = e.target.files[0]; if (!file) return;
        $('appAnalysis').innerHTML = '<p class="sub">جارٍ التحليل…</p>';
        try {
          const rows = await readSpreadsheet(file);
          if (!rows.length) throw new Error('الملف فارغ');
          const { records, errors } = C.normalizeRows(rows, C.detectMapping(rows[0]));
          state.lastAnalysis = { records, errors };
          $('appAnalysis').innerHTML = analysisHtml(C.analyze(records), errors) +
            '<p><button class="btn secondary" id="exportAnalysis">تصدير النتيجة Excel</button> ' +
            '<button class="btn secondary" id="printAnalysis">طباعة تقرير</button></p>';
          $('printAnalysis').addEventListener('click', () => window.print());
          $('exportAnalysis').addEventListener('click', () => download('تحليل-مصروفات.csv',
            C.toCSV([['التاريخ', 'الوصف', 'الفئة', 'المنتج', 'دخل', 'مصروف']]
              .concat(records.map(r => [r.date, r.description, r.category, r.product, r.income, r.expense])))));
        } catch (err) { $('appAnalysis').innerHTML = '<div class="msg err" style="display:block">' + esc(err.message) + '</div>'; }
      });
    }

    if (tab === 'upgrade') {
      const currentPlanId = state.subscription && state.subscription.planId || (ws.mode + '-free');
      const currentPlan = C.PLANS[currentPlanId];
      const currentPrice = C.priceWithCoupon(currentPlanId, state.pricing, null);
      const targets = Object.values(C.PLANS).filter(plan =>
        plan.mode === ws.mode && plan.paid &&
        C.priceWithCoupon(plan.id, state.pricing, null).base >= currentPrice.base);
      const req = state.subscription && state.subscription.upgradeRequest;
      body.innerHTML = `<h3>ترقية وتجديد الباقة</h3>
        <div class="card"><p>باقتك الحالية: <strong>${esc(currentPlan ? currentPlan.name : currentPlanId)}</strong>
        — ${state.subscription && state.subscription.status === 'active' ? 'مفعّلة' : 'بانتظار الاعتماد'}
        ${currentPrice.base ? ' · ' + fmt(currentPrice.base) + ' / سنة' : ' · مجانية'}</p>
        ${req ? `<p class="sub">آخر طلب ترقية: ${esc(C.PLANS[req.planId] ? C.PLANS[req.planId].name : req.planId)}
          — فرق مستحق ${fmt(req.difference)} — ${req.status === 'approved' ? 'معتمد ومفعّل' : req.status === 'rejected' ? 'مرفوض' : 'بانتظار اعتماد مالك المنصة بعد التحويل وإعلان فتح الدفع'}</p>` : ''}
        </div>` + (targets.length ? `
        <form id="upgradeForm" class="card" style="margin-top:16px">
          <label for="upgradePlan">الباقة الجديدة</label>
          <select id="upgradePlan">${targets.map(plan => {
            const price = C.priceWithCoupon(plan.id, state.pricing, null);
            return `<option value="${plan.id}">${plan.id === currentPlanId ? 'تجديد ' : 'ترقية إلى '}${esc(plan.name)} — ${fmt(price.base)} / سنة</option>`;
          }).join('')}</select>
          <label for="upgradeCoupon">كود الخصم (اختياري)</label>
          <div style="display:flex;gap:8px">
            <input id="upgradeCoupon" dir="ltr" placeholder="بلا خصم" style="flex:1">
            <button class="btn secondary" type="button" id="applyUpgradeCouponBtn">تطبيق</button>
          </div>
          <p id="upgradeCouponState" class="sub">بلا خصم</p>
          <div class="card" id="upgradeSummary"></div>
          <p class="sub">لا دفع الآن قبل إعلان فتح الدفع وحسم مالك المنصة النظامي. يُسجَّل الطلب هنا، ويُفعَّل بعد التحويل واعتماد المالك. إن صار الفرق صفرًا بكود خصم متحقق تُفعَّل الترقية فورًا.</p>
          <p><button class="btn" type="submit" style="width:100%">طلب ترقية / تجديد الباقة</button></p>
        </form>` : '<p class="sub">أنت على أعلى باقة متاحة لنوع مساحتك.</p>');
      if (targets.length) {
        const updateUpgradeSummary = () => {
          const rawQuote = C.upgradeQuote(currentPlanId, $('upgradePlan').value, state.pricing, state.upgradeCoupon);
          const quote = $('upgradePlan').value === currentPlanId
            ? Object.assign({}, rawQuote, { credit: 0, difference: rawQuote.total, renewal: true })
            : Object.assign({}, rawQuote, { renewal: false });
          $('upgradeSummary').innerHTML =
            `<p>سعر الباقة الجديدة ${quote.discount ? '<s>' + fmt(quote.base) + '</s> ' : ''}<strong>${quote.total === 0 ? 'مجاني' : fmt(quote.total)}</strong>
             ${quote.discount ? '<span class="badge ok">خصم ' + quote.discountPercent + '% مطبق</span>' : ''}</p>
             <p class="sub">${quote.renewal ? 'تجديد سنة جديدة' : 'قيمة باقتك الحالية المحسوبة: ' + fmt(quote.credit)} · <strong>${quote.renewal ? 'مبلغ التجديد' : 'فرق الترقية'} المستحق: ${quote.difference === 0 ? 'مجاني' : fmt(quote.difference)}</strong></p>`;
          return quote;
        };
        $('upgradePlan').addEventListener('change', () => {
          state.upgradeCoupon = null; $('upgradeCouponState').textContent = 'بلا خصم'; updateUpgradeSummary();
        });
        $('applyUpgradeCouponBtn').addEventListener('click', async () => {
          const code = $('upgradeCoupon').value.trim();
          state.upgradeCoupon = null;
          if (!code) { $('upgradeCouponState').textContent = 'بلا خصم'; updateUpgradeSummary(); return; }
          $('upgradeCouponState').textContent = 'جارٍ التحقق من الكود…';
          try {
            if (!cloudReady) throw new Error('الخدمة غير متصلة الآن');
            const hash = await sha256(code);
            const snap = await db.collection('coupons').doc(hash).get();
            if (!snap.exists || snap.data().active === false) throw new Error('الكود غير صالح أو موقوف');
            const coupon = Object.assign({ applied: true }, snap.data());
            const quote = C.priceWithCoupon($('upgradePlan').value, state.pricing, coupon);
            if (!quote.discount) throw new Error('الكود لا ينطبق على هذه الباقة');
            state.upgradeCoupon = coupon;
            $('upgradeCouponState').textContent = 'تم تطبيق خصم ' + coupon.discountPercent + '%';
          } catch (err) {
            $('upgradeCouponState').textContent = err.code === 'permission-denied'
              ? 'تعذر التحقق سحابيًا الآن: قواعد المنصة لم تُنشر بعد، ولن يُحتسب خصم دون تحقق'
              : err.message;
          }
          updateUpgradeSummary();
        });
        $('upgradeForm').addEventListener('submit', async e => {
          e.preventDefault();
          if ($('upgradeCoupon').value.trim() && !state.upgradeCoupon) await $('applyUpgradeCouponBtn').click();
          const quote = updateUpgradeSummary();
          const target = C.PLANS[$('upgradePlan').value];
          if (!await confirmAction('طلب ترقية / تجديد الباقة',
            (quote.renewal ? 'تجديد «' : 'ترقية إلى «') + target.name + '» بمبلغ مستحق ' + fmt(quote.difference) +
            '. لا دفع الآن؛ يُفعَّل بعد التحويل واعتماد مالك المنصة وإعلان فتح الدفع، إلا إن كان الفرق صفرًا بكود متحقق.')) return;
          const now = new Date().toISOString();
          state.subscription.upgradeRequest = {
            planId: target.id, base: quote.base, discountPercent: quote.discountPercent,
            total: quote.total, credit: quote.credit, difference: quote.difference,
            couponApplied: !!state.upgradeCoupon, type: quote.renewal ? 'renewal' : 'upgrade',
            status: quote.difference === 0 ? 'approved' : 'pending', createdAt: now
          };
          if (quote.difference === 0) {
            state.subscription.planId = target.id;
            state.subscription.base = quote.base;
            state.subscription.discountPercent = quote.discountPercent;
            state.subscription.total = quote.total;
            state.subscription.status = 'active';
            const expiry = C.subscriptionExpiry(state.subscription);
            const from = expiry.expiresAt && expiry.expiresAt > todayIso() ? expiry.expiresAt : now;
            state.subscription.expiresAt = C.addYearsIso(from, 1);
          }
          state.subscription.updatedAt = now;
          audit(quote.renewal ? 'طلب تجديد باقة' : 'طلب ترقية باقة', target.name + ' — مبلغ ' + quote.difference);
          saveLocal(); await persistSubscription();
          state.appTab = 'upgrade'; enterApp();
          msg('appMsg', quote.difference === 0
            ? 'تمت ترقية/تجديد باقتك وتفعيلها مجانًا بكود الخصم المتحقق.'
            : 'سُجّل طلب الترقية/التجديد وحُفظ في مساحتك. لا تدفع الآن؛ التفعيل بعد التحويل واعتماد مالك المنصة وإعلان فتح الدفع.', 'ok');
        });
        updateUpgradeSummary();
      }
    }

    if (tab === 'support') {
      const messages = (ws.data.supportMessages || []).filter(m => !m.archivedBySubscriber)
        .slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const unread = messages.filter(m => m.fromRole === 'owner' && !m.readBySubscriber).length;
      body.innerHTML = `<h3>الدعم والبريد الداخلي</h3>
        <p class="sub">راسل مالك المنصة من داخل النظام دون بريد Google أو كلمة مروره. ${unread ? 'لديك ' + unread + ' رد غير مقروء.' : 'لا ردود غير مقروءة.'}
        ${state.localMode ? 'رسائلك محفوظة في هذا المتصفح الآن وتُزامَن للمالك بعد نشر قواعد المنصة.' : ''}</p>
        <form id="supportForm" class="card">
          <label for="supportSubject">عنوان الرسالة</label>
          <input id="supportSubject" required maxlength="120" placeholder="مثال: أحتاج مساعدة في الترقية">
          <label for="supportBody">رسالتك لمالك المنصة</label>
          <textarea id="supportBody" required maxlength="2000" rows="5" placeholder="اشرح طلبك دون أرقام وثائق أو كلمات مرور"></textarea>
          <p><button class="btn" type="submit">إرسال لمالك المنصة</button></p>
        </form>
        <h3>رسائلي وردود مالك المنصة</h3>
        ${messages.length ? messages.map(m => `<div class="card" style="margin-bottom:12px">
          <p><span class="badge ${m.fromRole === 'owner' ? 'ok' : ''}">${m.fromRole === 'owner' ? 'رد مالك المنصة' : 'رسالتي للمالك'}</span>
          ${m.fromRole === 'owner' && !m.readBySubscriber ? '<span class="badge warn">غير مقروء</span>' : ''}
          <span class="sub">${esc(String(m.createdAt || '').slice(0, 16).replace('T', ' '))}</span></p>
          <h4>${esc(m.subject)}</h4><p>${esc(m.body)}</p>
          <button class="btn secondary" data-archive-support="${m.id}">أرشفة</button>
        </div>`).join('') : '<p class="sub">لا توجد رسائل بعد. أرسل أول رسالة دعم من النموذج أعلاه.</p>'}`;
      let marked = false;
      messages.forEach(m => { if (m.fromRole === 'owner' && !m.readBySubscriber) { m.readBySubscriber = true; marked = true; } });
      if (marked) { saveLocal(); persistWorkspace(); }
      $('supportForm').addEventListener('submit', async e => {
        e.preventDefault();
        const checked = C.validateSupportMessage($('supportSubject').value, $('supportBody').value);
        if (!checked.ok) { msg('appMsg', checked.error, 'err'); return; }
        const today = todayIso();
        const sentToday = (ws.data.supportMessages || []).filter(m =>
          m.fromRole === 'subscriber' && String(m.createdAt || '').slice(0, 10) === today).length;
        if (sentToday >= 10) { msg('appMsg', 'بلغت حد رسائل الدعم اليومي. انتظر رد مالك المنصة أو حاول غدًا.', 'err'); return; }
        const profile = profileOf();
        const message = {
          id: uid(), threadId: uid(), uid: state.user.uid, email: profile.email,
          username: profile.username, phone: profile.phone, mode: ws.mode,
          subject: checked.subject, body: checked.body, fromRole: 'subscriber',
          readByOwner: false, readBySubscriber: true,
          archivedByOwner: false, archivedBySubscriber: false,
          synced: false, createdAt: new Date().toISOString()
        };
        ws.data.supportMessages = ws.data.supportMessages || [];
        ws.data.supportMessages.push(message);
        audit('إرسال رسالة دعم داخلية', checked.subject);
        saveLocal();
        if (cloudReady) {
          try {
            await db.collection('supportMessages').doc(message.id).set(message);
            message.synced = true; state.localMode = false;
          } catch (err) { state.localMode = true; }
        }
        await persistWorkspace();
        state.appTab = 'support'; enterApp();
        msg('appMsg', message.synced
          ? 'أُرسلت رسالتك لمالك المنصة داخل النظام.'
          : 'حُفظت رسالتك في مساحتك بهذا المتصفح، وتُزامَن لمالك المنصة بعد نشر قواعد المنصة.', 'ok');
      });
      document.querySelectorAll('[data-archive-support]').forEach(b => b.addEventListener('click', async () => {
        const message = (ws.data.supportMessages || []).find(m => m.id === b.getAttribute('data-archive-support'));
        if (!message) return;
        if (!await confirmAction('أرشفة رسالة', 'ستُؤرشف «' + message.subject + '» من قائمتك دون حذفها.')) return;
        message.archivedBySubscriber = true;
        audit('أرشفة رسالة دعم', message.subject);
        await persistWorkspace(); enterApp();
      }));
      // مزامنة ردود المالك من السحابة عند توفر القواعد
      if (cloudReady) {
        try {
        db.collection('supportMessages').where('uid', '==', state.user.uid).get().then(snap => {
          let changed = false;
          snap.docs.forEach(doc => {
            const remote = Object.assign({ id: doc.id }, doc.data());
            const local = (ws.data.supportMessages || []).find(m => m.id === remote.id);
            if (!local) { ws.data.supportMessages.push(remote); changed = true; }
            else if (remote.fromRole === 'owner' && !local.readBySubscriber) { Object.assign(local, remote); changed = true; }
          });
          if (changed && state.appTab === 'support') { saveLocal(); enterApp(); }
        }).catch(() => { /* الوضع المحلي كامل حتى نشر القواعد */ });
        } catch (e) { /* الوضع المحلي كامل حتى نشر القواعد */ }
      }
    }
    if (tab === 'members') {
      const members = Object.entries(ws.members || {});
      body.innerHTML = `<h3>الأعضاء والصلاحيات</h3>
        <table><tr><th>البريد</th><th>الدور</th></tr>
        ${members.map(([email, role]) => `<tr><td dir="ltr">${esc(email)}</td><td>${role === 'owner' ? 'مالك المساحة' : role === 'employee' ? 'موظف' : 'مشاهدة فقط'}</td></tr>`).join('')}</table>` +
        addForm([
          { name: 'email', label: 'بريد العضو الجديد', type: 'email', required: true },
          { name: 'role', label: 'الدور', type: 'select', options: [['viewer', 'مشاهدة فقط'], ['employee', 'موظف']] }
        ], 'إضافة عضو') +
        `<h3>النسخ الاحتياطي والتصدير</h3>
         <p><button class="btn secondary" id="backupBtn">تنزيل نسخة احتياطية JSON</button>
         <label class="btn secondary" style="display:inline-block">استرجاع نسخة<input id="restoreFile" type="file" accept=".json" class="hidden"></label></p>
         <h3>سجل التدقيق</h3>
         ${(ws.data.auditLog || []).length ? '<table><tr><th>الوقت</th><th>المستخدم</th><th>الإجراء</th><th>تفصيل</th></tr>' +
           ws.data.auditLog.slice(-20).reverse().map(a => `<tr><td>${esc(String(a.at || '').slice(0, 16).replace('T', ' '))}</td><td>${esc(a.actor || '--')}</td><td>${esc(a.action || '--')}</td><td>${esc(a.detail || '--')}</td></tr>`).join('') + '</table>'
           : '<p class="sub">لا توجد إجراءات مسجلة بعد.</p>'}
         <p class="sub">المستخدم: ${esc(profileOf().username || '--')} · الجوال: ${esc(profileOf().phone || '--')} · البريد: ${esc(profileOf().email || '--')}</p>
         <p class="sub">اشتراكك: ${state.subscription ? esc(C.PLANS[state.subscription.planId].name) + ' — ' +
           (state.subscription.status === 'active' ? 'مفعّل' : 'بانتظار الاعتماد') : '--'}
           ${state.subscription && state.subscription.planId.endsWith('-free') ? ' · للترقية افتح تبويب «ترقية الباقة»' : ''}</p>`;
      bindAddForm(data => { ws.members[data.email.toLowerCase()] = data.role; });
      $('backupBtn').addEventListener('click', () => {
        audit('تنزيل نسخة احتياطية', ''); saveLocal();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify({ workspace: ws, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' }));
        a.download = 'نسخة-احتياطية-مصروفات.json'; a.click();
      });
      $('restoreFile').addEventListener('change', async e => {
        const file = e.target.files[0]; if (!file) return;
        try {
          if (file.size > 512 * 1024) throw new Error('حجم النسخة أكبر من حد الأمان 512 كيلوبايت');
          const parsed = JSON.parse(await file.text());
          if (!parsed.workspace || parsed.workspace.mode !== ws.mode ||
              !parsed.workspace.data || typeof parsed.workspace.data !== 'object' ||
              Array.isArray(parsed.workspace.data)) throw new Error('النسخة لا تطابق نوع مساحتك');
          const allowed = ws.mode === 'shop'
            ? ['sales', 'expenses', 'debts', 'dues', 'inventory', 'reminders', 'auditLog']
            : ['salaryAmount', 'salaryDay', 'obligations', 'expenses', 'reminders', 'auditLog'];
          const clean = emptyData(ws.mode);
          for (const key of allowed) {
            const value = parsed.workspace.data[key];
            if (Array.isArray(value)) {
              if (value.length > 10000) throw new Error('النسخة أكبر من الحد الآمن للسجلات');
              clean[key] = value.filter(x => x && typeof x === 'object').map(x => {
                const out = {};
                for (const [k, v] of Object.entries(x).slice(0, 30)) {
                  out[C.sanitizeText(k, 40)] = typeof v === 'string' ? C.sanitizeText(v, 200)
                    : (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' ? v : '';
                }
                return out;
              });
            } else if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value;
          }
          if (!await confirmAction('استرجاع نسخة احتياطية', 'ستحل بيانات النسخة محل بيانات مساحتك الحالية.')) return;
          state.workspace.data = clean;
          audit('استرجاع نسخة احتياطية', '');
          await persistWorkspace(); enterApp();
        } catch (err) { msg('appMsg', 'تعذر الاسترجاع: ملف غير صالح أو لا يطابق مساحتك.', 'err'); }
      });
    }
    bindArchive();
  }

  /* ===== لوحة مالك المنصة ===== */
  document.querySelectorAll('[data-owner-tab]').forEach(b => b.addEventListener('click', () => {
    state.ownerTab = b.getAttribute('data-owner-tab');
    document.querySelectorAll('[data-owner-tab]').forEach(x => x.classList.toggle('active', x === b));
    renderOwner();
  }));
  async function loadOwnerData() {
    state.subscribers = []; state.coupons = []; state.supportMessages = [];
    if (!cloudReady) return false;
    try {
      const [subs, coupons, messages] = await Promise.all([
        db.collection('subscriptions').get(), db.collection('coupons').get(),
        db.collection('supportMessages').get()
      ]);
      state.subscribers = subs.docs.map(d => Object.assign({ id: d.id }, d.data()));
      state.coupons = coupons.docs.map(d => Object.assign({ id: d.id }, d.data()));
      state.supportMessages = messages.docs.map(d => Object.assign({ id: d.id }, d.data()))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return true;
    } catch (e) { return false; }
  }
  async function renderOwner() {
    const ok = await loadOwnerData();
    if (!ok) msg('ownerMsg', 'قواعد المنصة السحابية لم تُنشر بعد في Firebase Console، فلا تظهر بيانات المشتركين والكوبونات هنا حتى تُنشر مرة واحدة. الأسعار الافتراضية المعلنة ظاهرة للزوار.', 'info');
    else clearMsg('ownerMsg');
    const body = $('ownerBody'), tab = state.ownerTab, subs = state.subscribers;
    const active = subs.filter(s => s.status === 'active' && !s.archived);
    const pending = subs.filter(s => s.status === 'pending' && !s.archived);
    if (tab === 'stats') {
      body.innerHTML = `<div class="grid">
        <div class="card"><div class="sub">مشتركون مفعّلون</div><div class="stat">${ok ? active.length : '--'}</div></div>
        <div class="card"><div class="sub">بانتظار الاعتماد</div><div class="stat">${ok ? pending.length : '--'}</div></div>
        <div class="card"><div class="sub">عائلات</div><div class="stat">${ok ? subs.filter(s => s.mode === 'family' && !s.archived).length : '--'}</div></div>
        <div class="card"><div class="sub">محلات</div><div class="stat">${ok ? subs.filter(s => s.mode === 'shop' && !s.archived).length : '--'}</div></div>
        <div class="card"><div class="sub">رسائل دعم غير مقروءة</div><div class="stat">${ok ? state.supportMessages.filter(m => m.fromRole === 'subscriber' && !m.readByOwner && !m.archivedByOwner).length : '--'}</div></div>
        <div class="card"><div class="sub">إيرادات معتمدة فقط</div><div class="stat">${ok ? fmt(C.approvedRevenue(subs)) : '--'}</div></div></div>
        <p class="sub" style="margin-top:14px">لا تدخل عدّ العملاء ولا الإيرادات بصفتك مالكًا. لاستخدام النظام اشترك ببريد منفصل وكود خصم تنشئه من تبويب الكوبونات.</p>`;
    } else if (tab === 'subscribers') {
      body.innerHTML = '<h3>المشتركون والاعتماد</h3>' + (subs.length
        ? '<table><tr><th>اسم المستخدم</th><th>الجوال</th><th>البريد</th><th>النوع</th><th>الباقة</th><th>الإجمالي</th><th>الحالة</th><th>إجراء</th></tr>' +
          subs.map(s => `<tr><td>${esc(s.username || s.name || '--')}</td><td dir="ltr">${esc(s.phone || '--')}</td><td dir="ltr">${esc(s.email)}</td>
            <td>${s.mode === 'shop' ? 'محل' : 'عائلة'}</td><td>${esc(C.PLANS[s.planId] ? C.PLANS[s.planId].name : s.planId)}</td>
            <td>${fmt(s.total)}${s.discountPercent ? ' (خصم ' + s.discountPercent + '%)' : ''}
              ${s.upgradeRequest && s.upgradeRequest.status === 'pending' ? '<br><span class="badge warn">طلب ترقية: ' + esc(C.PLANS[s.upgradeRequest.planId] ? C.PLANS[s.upgradeRequest.planId].name : s.upgradeRequest.planId) + ' · فرق ' + fmt(s.upgradeRequest.difference) + '</span>' : ''}</td>
            <td><span class="badge ${s.status === 'active' ? 'ok' : s.status === 'pending' ? 'warn' : 'bad'}">${s.archived ? 'مؤرشف' : s.status === 'active' ? 'مفعّل' : s.status === 'pending' ? 'بانتظار الاعتماد' : esc(s.status)}</span></td>
            <td>${s.status === 'pending' && !s.archived ? `<button class="btn green" data-approve="${s.id}">اعتماد بعد الاستلام</button> <button class="btn danger" data-reject="${s.id}">رفض</button>` : ''}
            ${s.upgradeRequest && s.upgradeRequest.status === 'pending' && !s.archived ? `<button class="btn green" data-approve-upgrade="${s.id}">اعتماد الترقية بعد الاستلام</button> <button class="btn danger" data-reject-upgrade="${s.id}">رفض الترقية</button>` : ''}
            ${!s.archived ? `<button class="btn secondary" data-archive-sub="${s.id}">أرشفة</button>` : ''}</td></tr>`).join('') + '</table>'
        : '<p class="sub">لا يوجد مشتركون مسجلون بعد.</p>');
      document.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-approve'));
        if (!await confirmAction('اعتماد اشتراك', 'تأكد أنك استلمت ' + fmt(s.total) + ' من ' + s.email + ' قبل الاعتماد.')) return;
        await db.collection('subscriptions').doc(s.id).update({ status: 'active', approvedByOwner: true, totalPaid: s.total, approvedAt: new Date().toISOString(), expiresAt: C.addYearsIso(new Date().toISOString(), 1) });
        renderOwner();
      }));
      document.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-reject'));
        if (!await confirmAction('رفض اشتراك', 'سيُرفض طلب ' + s.email + ' دون حذف بياناته.')) return;
        await db.collection('subscriptions').doc(s.id).update({ status: 'rejected' });
        renderOwner();
      }));
      document.querySelectorAll('[data-approve-upgrade]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-approve-upgrade'));
        const req = s.upgradeRequest;
        if (!await confirmAction('اعتماد ترقية باقة', 'تأكد أنك استلمت فرق الترقية ' + fmt(req.difference) + ' من ' + s.email + ' قبل الاعتماد.')) return;
        await db.collection('subscriptions').doc(s.id).update({
          planId: req.planId, base: req.base, discountPercent: req.discountPercent,
          total: req.total, totalPaid: (Number(s.totalPaid) || 0) + Number(req.difference || 0),
          status: 'active', approvedByOwner: true,
          expiresAt: C.addYearsIso(s.expiresAt && s.expiresAt > todayIso() ? s.expiresAt : new Date().toISOString(), 1),
          upgradeRequest: Object.assign({}, req, { status: 'approved', approvedAt: new Date().toISOString() })
        });
        renderOwner();
      }));
      document.querySelectorAll('[data-reject-upgrade]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-reject-upgrade'));
        if (!await confirmAction('رفض ترقية باقة', 'سيُرفض طلب ترقية ' + s.email + ' وتبقى باقته الحالية وبياناته دون حذف.')) return;
        await db.collection('subscriptions').doc(s.id).update({
          upgradeRequest: Object.assign({}, s.upgradeRequest, { status: 'rejected' })
        });
        renderOwner();
      }));
      document.querySelectorAll('[data-archive-sub]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-archive-sub'));
        if (!await confirmAction('أرشفة مشترك', 'سيُؤرشف ' + s.email + ' ويختفي من العدّادات النشطة دون حذف.')) return;
        await db.collection('subscriptions').doc(s.id).update({ archived: true });
        renderOwner();
      }));
    } else if (tab === 'pricing') {
      const p = state.pricing;
      body.innerHTML = `<h3>إدارة الباقات — المصدر الوحيد للأسعار</h3>
        <form class="add-form card">
          <label>عائلة سنوية (ريال)</label><input name="familyYearly" type="number" step="0.01" value="${p.familyYearly}">
          <label>محل صغير سنوي (ريال)</label><input name="shopYearly" type="number" step="0.01" value="${p.shopYearly}">
          <label>محل احترافي سنوي (ريال)</label><input name="shopProYearly" type="number" step="0.01" value="${p.shopProYearly}">
          <p><button class="btn" type="submit">حفظ الأسعار</button></p></form>`;
      document.querySelector('.add-form').addEventListener('submit', async e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target).entries());
        const next = Object.assign({}, state.pricing, {
          familyYearly: Number(data.familyYearly) || 0,
          shopYearly: Number(data.shopYearly) || 0,
          shopProYearly: Number(data.shopProYearly) || 0
        });
        try {
          await db.collection('platform').doc('pricing').set(next);
          state.pricing = next; renderPricing();
          msg('ownerMsg', 'حُفظت الأسعار وصارت مصدر الباقات الوحيد في الصفحة الرئيسية والاشتراك.', 'ok');
        } catch (err) { msg('ownerMsg', 'تعذر الحفظ السحابي: قواعد المنصة لم تُنشر بعد.', 'err'); }
      });
    } else if (tab === 'coupons') {
      body.innerHTML = `<h3>الكوبونات</h3>
        <p class="sub">الكود نفسه لا يُحفظ ولا يظهر في الواجهة؛ تُحفظ بصمته فقط. أنشئ كودك الخاص بخصم 100% ثم اشترك به ببريد منفصل كعميل.</p>
        <form class="add-form card">
          <label>الكود (اختره قويًا ولا تشاركه علنًا)</label><input name="code" required dir="ltr" autocomplete="off">
          <label>نسبة الخصم %</label><input name="discountPercent" type="number" min="1" max="100" value="100" required>
          <label>النطاق</label><select name="scope">
            <option value="all">كل الباقات</option><option value="family">العائلة فقط</option><option value="shop">المحل فقط</option></select>
          <label>ملاحظة داخلية</label><input name="note" placeholder="مثال: اشتراك المالك الشخصي">
          <p><button class="btn" type="submit">إنشاء الكوبون</button></p></form>
        ${state.coupons.length ? '<table><tr><th>الخصم</th><th>النطاق</th><th>الملاحظة</th><th>الحالة</th><th>إجراء</th></tr>' +
          state.coupons.map(c => `<tr><td>${c.discountPercent}%</td><td>${esc(c.scope || 'all')}</td><td>${esc(c.note || '--')}</td>
            <td><span class="badge ${c.active === false ? 'bad' : 'ok'}">${c.active === false ? 'موقوف' : 'يعمل الآن'}</span></td>
            <td><button class="btn secondary" data-toggle-coupon="${c.id}">${c.active === false ? 'تفعيل' : 'إيقاف'}</button></td></tr>`).join('') + '</table>'
          : '<p class="sub">لا توجد كوبونات بعد. الافتراضي للمشترك بلا خصم.</p>'}`;
      document.querySelector('.add-form').addEventListener('submit', async e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target).entries());
        if (String(data.code || '').trim().length < 8) {
          msg('ownerMsg', 'كود الخصم 8 أحرف على الأقل حتى لا يُخمَّن.', 'err'); return;
        }
        try {
          const hash = await sha256(data.code);
          await db.collection('coupons').doc(hash).set({
            discountPercent: Math.min(100, Math.max(1, Number(data.discountPercent) || 0)),
            scope: data.scope, note: data.note || '', active: true, createdAt: new Date().toISOString()
          });
          msg('ownerMsg', 'أُنشئ الكوبون وحُفظت بصمته فقط. احتفظ بالكود عندك ولا تنشره.', 'ok');
          renderOwner();
        } catch (err) { msg('ownerMsg', 'تعذر إنشاء الكوبون سحابيًا: قواعد المنصة لم تُنشر بعد.', 'err'); }
      });
      document.querySelectorAll('[data-toggle-coupon]').forEach(b => b.addEventListener('click', async () => {
        const c = state.coupons.find(x => x.id === b.getAttribute('data-toggle-coupon'));
        await db.collection('coupons').doc(c.id).update({ active: c.active === false });
        renderOwner();
      }));

    } else if (tab === 'messages') {
      const messages = state.supportMessages.filter(m => !m.archivedByOwner);
      const unread = messages.filter(m => m.fromRole === 'subscriber' && !m.readByOwner).length;
      body.innerHTML = `<h3>البريد الداخلي والدعم</h3>
        <p class="sub">رسائل المشتركين وردودك داخل النظام، دون كلمة مرور Google في الموقع. ${unread ? unread + ' رسالة غير مقروءة.' : 'لا رسائل غير مقروءة.'}
        ${ok ? '' : 'تظهر الرسائل السحابية بعد نشر قواعد المنصة؛ رسائل الوضع المحلي تبقى في متصفح المشترك حتى المزامنة.'}</p>
        ${messages.length ? messages.map(m => `<div class="card" style="margin-bottom:12px">
          <p><span class="badge ${m.fromRole === 'owner' ? 'ok' : ''}">${m.fromRole === 'owner' ? 'ردي للمشترك' : 'رسالة مشترك'}</span>
          ${m.fromRole === 'subscriber' && !m.readByOwner ? '<span class="badge warn">غير مقروءة</span>' : ''}
          <span class="sub">${esc(String(m.createdAt || '').slice(0, 16).replace('T', ' '))}</span></p>
          <p><strong>${esc(m.username || '--')}</strong> · <span dir="ltr">${esc(m.phone || '--')}</span> · <span dir="ltr">${esc(m.email || '--')}</span> · ${m.mode === 'shop' ? 'محل' : 'عائلة'}</p>
          <h4>${esc(m.subject)}</h4><p>${esc(m.body)}</p>
          ${m.fromRole === 'subscriber' ? `<form class="reply-form" data-reply="${m.id}">
            <label>ردك داخل النظام</label>
            <textarea name="body" required maxlength="2000" rows="3" placeholder="اكتب ردًا واضحًا وخطوة تالية للمشترك"></textarea>
            <p><button class="btn" type="submit">إرسال الرد للمشترك</button></p></form>` : ''}
          <button class="btn secondary" data-archive-owner-support="${m.id}">أرشفة</button>
        </div>`).join('') : '<p class="sub">لا توجد رسائل دعم بعد.</p>'}`;
      let marked = false;
      messages.forEach(m => { if (m.fromRole === 'subscriber' && !m.readByOwner) { m.readByOwner = true; marked = true; } });
      if (marked && cloudReady) {
        messages.filter(m => m.fromRole === 'subscriber').forEach(m => {
          db.collection('supportMessages').doc(m.id).update({ readByOwner: true }).catch(() => {});
        });
      }
      document.querySelectorAll('.reply-form').forEach(form => form.addEventListener('submit', async e => {
        e.preventDefault();
        const original = messages.find(m => m.id === form.getAttribute('data-reply'));
        const checked = C.validateSupportMessage('رد: ' + original.subject, new FormData(form).get('body'));
        if (!checked.ok) { msg('ownerMsg', checked.error, 'err'); return; }
        const reply = {
          id: uid(), threadId: original.threadId || original.id, uid: original.uid,
          email: original.email, username: original.username || '', phone: original.phone || '',
          mode: original.mode || 'family', subject: checked.subject, body: checked.body,
          fromRole: 'owner', readByOwner: true, readBySubscriber: false,
          archivedByOwner: false, archivedBySubscriber: false, synced: true,
          createdAt: new Date().toISOString()
        };
        try {
          await db.collection('supportMessages').doc(reply.id).set(reply);
          msg('ownerMsg', 'أُرسل ردك للمشترك داخل النظام.', 'ok');
          renderOwner();
        } catch (err) { msg('ownerMsg', 'تعذر إرسال الرد سحابيًا: قواعد المنصة لم تُنشر بعد.', 'err'); }
      }));
      document.querySelectorAll('[data-archive-owner-support]').forEach(b => b.addEventListener('click', async () => {
        const message = messages.find(m => m.id === b.getAttribute('data-archive-owner-support'));
        if (!await confirmAction('أرشفة رسالة دعم', 'ستُؤرشف «' + message.subject + '» من بريدك الداخلي دون حذفها.')) return;
        try {
          await db.collection('supportMessages').doc(message.id).update({ archivedByOwner: true });
          renderOwner();
        } catch (err) { msg('ownerMsg', 'تعذر الأرشفة سحابيًا: قواعد المنصة لم تُنشر بعد.', 'err'); }
      }));
    } else if (tab === 'contact') {
      const emails = subs.filter(s => !s.archived && s.marketingOptIn).map(s => s.email);
      body.innerHTML = `<h3>التواصل مع المشتركين</h3>
        <p class="sub">${emails.length} مشترك وافق على الترويج. المراسلة الجماعية الترويجية للموافقين فقط، والفردية الخدمية من البريد الداخلي أو بريدك. غير الموافقين مستبعدون من الجماعية.</p>
        ${emails.length ? `<p><a class="btn secondary" href="mailto:${encodeURIComponent(emails.join(','))}">مراسلة الموافقين على الترويج من بريدي</a></p>
        <table><tr><th>الاسم</th><th>البريد</th><th>الحالة</th></tr>
        ${subs.filter(s => !s.archived).map(s => `<tr><td>${esc(s.username || s.name || '--')}</td><td dir="ltr">${esc(s.phone || '--')}</td><td dir="ltr"><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></td><td>${s.status === 'active' ? 'مفعّل' : 'بانتظار الاعتماد'}</td><td>${s.marketingOptIn ? 'موافق' : 'غير موافق — مستبعد من الجماعية'}</td></tr>`).join('')}</table>`
        : '<p class="sub">لا يوجد مشتركون بعد.</p>'}`;
    }
  }

  /* ===== البدء ===== */
  loadPricing();
  if (cloudReady) {
    auth.onAuthStateChanged(async user => {
      state.user = user;
      updateAuthButtons();
      if (!user) { state.routedUid = null; return; }
      if (state.routedUid !== user.uid) {
        state.routedUid = user.uid;
        await routeAfterLogin();
      }
    });
  }
  window.FinanceApp = { state, show, enterApp, renderOwner };
})();
