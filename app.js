/* مصروفات العائلة والمحل v4.1.0 — واجهة ومنطق التطبيق */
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
    coupon: null, subscription: null, workspace: null, localMode: false,
    ownerTab: 'stats', appTab: 'home', subscribers: [], coupons: []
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
    if (/\.xlsx$/i.test(file.name)) return C.parseXLSX(await file.arrayBuffer());
    return C.extractDataRows(C.parseCSV(await file.text()));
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
      ? { sales: [], expenses: [], debts: [], dues: [], inventory: [], reminders: [] }
      : { salaryAmount: 0, salaryDay: 27, obligations: [], expenses: [], reminders: [] };
  }
  function localKey(email) { return 'fm4:' + String(email || '').toLowerCase(); }
  function saveLocal() {
    if (!state.user) return;
    localStorage.setItem(localKey(state.user.email), JSON.stringify({
      subscription: state.subscription, workspace: state.workspace
    }));
  }
  function loadLocal(email) {
    try { return JSON.parse(localStorage.getItem(localKey(email)) || 'null'); } catch (e) { return null; }
  }
  async function persistWorkspace() {
    saveLocal();
    if (!cloudReady || state.localMode || !state.workspace) return true;
    try {
      await db.collection('workspaces').doc(state.workspace.id).set(state.workspace, { merge: true });
      return true;
    } catch (e) {
      state.localMode = true;
      msg('appMsg', 'تعذر الحفظ السحابي الآن، حُفظت بياناتك في هذا المتصفح فقط حتى تُنشر قواعد المنصة.', 'info');
      return false;
    }
  }
  async function createSubscriptionAndWorkspace(user, form) {
    const plan = C.PLANS[form.planId];
    const price = C.priceWithCoupon(form.planId, state.pricing, state.coupon);
    const now = new Date().toISOString();
    const subscription = {
      uid: user.uid, email: user.email.toLowerCase(), name: form.name, mode: form.mode,
      planId: form.planId, base: price.base, discountPercent: price.discountPercent,
      total: price.total, totalPaid: 0,
      status: price.total === 0 ? 'active' : 'pending',
      approvedByOwner: price.total === 0 && price.base > 0 ? false : price.total === 0,
      couponApplied: !!state.coupon, createdAt: now, archived: false
    };
    if (price.total === 0 && price.base > 0 && state.coupon) subscription.status = 'active';
    const workspace = {
      id: user.uid, ownerUid: user.uid, mode: form.mode, name: form.spaceName,
      members: { [user.email.toLowerCase()]: 'owner' }, createdAt: now, data: emptyData(form.mode)
    };
    state.subscription = subscription; state.workspace = workspace; saveLocal();
    if (cloudReady) {
      try {
        await db.collection('subscriptions').doc(user.uid).set(subscription);
        await db.collection('workspaces').doc(user.uid).set(workspace);
        state.localMode = false;
      } catch (e) {
        state.localMode = true;
        msg('subMsg', 'أُنشئ حسابك ومساحتك في هذا المتصفح مؤقتًا؛ الحفظ السحابي معلق حتى تُنشر قواعد المنصة مرة واحدة.', 'info');
      }
    } else state.localMode = true;
    return subscription;
  }
  $('subscribeForm').addEventListener('submit', async e => {
    e.preventDefault(); clearMsg('subMsg');
    const form = {
      name: $('subName').value.trim(), email: $('subEmail').value.trim(),
      password: $('subPassword').value, mode: $('subMode').value,
      spaceName: $('subSpaceName').value.trim(), planId: $('subPlan').value
    };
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
      'auth/weak-password': 'كلمة المرور ضعيفة، اختر 6 أحرف على الأقل.',
      'auth/user-not-found': 'لا يوجد حساب بهذا البريد.',
      'auth/wrong-password': 'كلمة المرور غير صحيحة.',
      'auth/invalid-credential': 'بيانات الدخول غير صحيحة.',
      'auth/too-many-requests': 'محاولات كثيرة، انتظر قليلًا ثم حاول.'
    };
    return map[err.code] || ('تعذر إتمام العملية: ' + err.message);
  }
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault(); clearMsg('authMsg');
    try {
      const cred = await auth.signInWithEmailAndPassword($('loginEmail').value.trim(), $('loginPassword').value);
      state.user = cred.user;
      await routeAfterLogin();
    } catch (err) { msg('authMsg', authError(err), 'err'); }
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
    state.user = null; state.workspace = null; state.subscription = null;
    updateAuthButtons(); show('Landing');
  });
  function updateAuthButtons() {
    $('authButtons').classList.toggle('hidden', !!state.user);
    $('userButtons').classList.toggle('hidden', !state.user);
    if (state.user) $('userEmail').textContent = state.user.email;
  }
  async function routeAfterLogin() {
    updateAuthButtons();
    if (!state.user) { show('Landing'); return; }
    if (C.isOwner(state.user.email)) { show('Owner'); await renderOwner(); return; }
    await loadSubscriber();
    if (state.workspace) enterApp();
    else { msg('subMsg', 'حسابك موجود ولم تُنشأ مساحتك بعد، أكمل الاشتراك هنا.', 'info'); renderSubscribe(); show('Subscribe'); }
  }
  async function loadSubscriber() {
    state.localMode = false;
    if (cloudReady) {
      try {
        const [subSnap, wsSnap] = await Promise.all([
          db.collection('subscriptions').doc(state.user.uid).get(),
          db.collection('workspaces').doc(state.user.uid).get()
        ]);
        if (subSnap.exists) state.subscription = subSnap.data();
        if (wsSnap.exists) state.workspace = Object.assign({ id: wsSnap.id }, wsSnap.data());
        if (state.workspace) { saveLocal(); return; }
      } catch (e) { state.localMode = true; }
    }
    const local = loadLocal(state.user.email);
    if (local) { state.subscription = local.subscription; state.workspace = local.workspace; state.localMode = true; }
  }

  /* ===== تطبيق المشترك ===== */
  function enterApp() {
    updateAuthButtons(); show('App');
    const ws = state.workspace;
    $('appTitle').textContent = (ws.mode === 'shop' ? '🏪 ' : '🏠 ') + ws.name;
    const tabs = ws.mode === 'shop'
      ? [['home', 'نظرة عامة'], ['sales', 'المبيعات والمصروفات'], ['debts', 'الديون والمستحقات'], ['inventory', 'المخزون'], ['analysis', 'تحليل Excel'], ['members', 'الأعضاء والنسخ']]
      : [['home', 'الراتب والمتبقي'], ['obligations', 'الالتزامات'], ['reminders', 'التذكيرات'], ['analysis', 'تحليل Excel'], ['members', 'الأعضاء والنسخ']];
    $('appTabs').innerHTML = tabs.map(([id, label]) =>
      `<button data-app-tab="${id}" class="${state.appTab === id ? 'active' : ''}">${label}</button>`).join('');
    document.querySelectorAll('[data-app-tab]').forEach(b => b.addEventListener('click', () => {
      state.appTab = b.getAttribute('data-app-tab'); enterApp();
    }));
    if (state.localMode) msg('appMsg', 'وضع محلي مؤقت: بياناتك محفوظة في هذا المتصفح فقط حتى تُنشر قواعد المنصة السحابية.', 'info');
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
      item.archived = true; await persistWorkspace(); enterApp();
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
      handler(data); await persistWorkspace(); enterApp();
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
            '<button class="btn secondary" onclick="window.print()">طباعة تقرير</button></p>';
          $('exportAnalysis').addEventListener('click', () => download('تحليل-مصروفات.csv',
            C.toCSV([['التاريخ', 'الوصف', 'الفئة', 'المنتج', 'دخل', 'مصروف']]
              .concat(records.map(r => [r.date, r.description, r.category, r.product, r.income, r.expense])))));
        } catch (err) { $('appAnalysis').innerHTML = '<div class="msg err" style="display:block">' + esc(err.message) + '</div>'; }
      });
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
         <p class="sub">اشتراكك: ${state.subscription ? esc(C.PLANS[state.subscription.planId].name) + ' — ' +
           (state.subscription.status === 'active' ? 'مفعّل' : 'بانتظار الاعتماد') : '--'}</p>`;
      bindAddForm(data => { ws.members[data.email.toLowerCase()] = data.role; });
      $('backupBtn').addEventListener('click', () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify({ workspace: ws, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' }));
        a.download = 'نسخة-احتياطية-مصروفات.json'; a.click();
      });
      $('restoreFile').addEventListener('change', async e => {
        const file = e.target.files[0]; if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          if (!parsed.workspace || parsed.workspace.mode !== ws.mode) throw new Error('النسخة لا تطابق نوع مساحتك');
          if (!await confirmAction('استرجاع نسخة احتياطية', 'ستحل بيانات النسخة محل بيانات مساحتك الحالية.')) return;
          state.workspace.data = parsed.workspace.data;
          await persistWorkspace(); enterApp();
        } catch (err) { msg('appMsg', 'تعذر الاسترجاع: ' + err.message, 'err'); }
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
    state.subscribers = []; state.coupons = [];
    if (!cloudReady) return false;
    try {
      const [subs, coupons] = await Promise.all([
        db.collection('subscriptions').get(), db.collection('coupons').get()
      ]);
      state.subscribers = subs.docs.map(d => Object.assign({ id: d.id }, d.data()));
      state.coupons = coupons.docs.map(d => Object.assign({ id: d.id }, d.data()));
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
        <div class="card"><div class="sub">إيرادات معتمدة فقط</div><div class="stat">${ok ? fmt(C.approvedRevenue(subs)) : '--'}</div></div></div>
        <p class="sub" style="margin-top:14px">لا تدخل عدّ العملاء ولا الإيرادات بصفتك مالكًا. لاستخدام النظام اشترك ببريد منفصل وكود خصم تنشئه من تبويب الكوبونات.</p>`;
    } else if (tab === 'subscribers') {
      body.innerHTML = '<h3>المشتركون والاعتماد</h3>' + (subs.length
        ? '<table><tr><th>الاسم</th><th>البريد</th><th>النوع</th><th>الباقة</th><th>الإجمالي</th><th>الحالة</th><th>إجراء</th></tr>' +
          subs.map(s => `<tr><td>${esc(s.name || '--')}</td><td dir="ltr">${esc(s.email)}</td>
            <td>${s.mode === 'shop' ? 'محل' : 'عائلة'}</td><td>${esc(C.PLANS[s.planId] ? C.PLANS[s.planId].name : s.planId)}</td>
            <td>${fmt(s.total)}${s.discountPercent ? ' (خصم ' + s.discountPercent + '%)' : ''}</td>
            <td><span class="badge ${s.status === 'active' ? 'ok' : s.status === 'pending' ? 'warn' : 'bad'}">${s.archived ? 'مؤرشف' : s.status === 'active' ? 'مفعّل' : s.status === 'pending' ? 'بانتظار الاعتماد' : esc(s.status)}</span></td>
            <td>${s.status === 'pending' && !s.archived ? `<button class="btn green" data-approve="${s.id}">اعتماد بعد الاستلام</button> <button class="btn danger" data-reject="${s.id}">رفض</button>` : ''}
            ${!s.archived ? `<button class="btn secondary" data-archive-sub="${s.id}">أرشفة</button>` : ''}</td></tr>`).join('') + '</table>'
        : '<p class="sub">لا يوجد مشتركون مسجلون بعد.</p>');
      document.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-approve'));
        if (!await confirmAction('اعتماد اشتراك', 'تأكد أنك استلمت ' + fmt(s.total) + ' من ' + s.email + ' قبل الاعتماد.')) return;
        await db.collection('subscriptions').doc(s.id).update({ status: 'active', approvedByOwner: true, totalPaid: s.total, approvedAt: new Date().toISOString() });
        renderOwner();
      }));
      document.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', async () => {
        const s = subs.find(x => x.id === b.getAttribute('data-reject'));
        if (!await confirmAction('رفض اشتراك', 'سيُرفض طلب ' + s.email + ' دون حذف بياناته.')) return;
        await db.collection('subscriptions').doc(s.id).update({ status: 'rejected' });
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
    } else if (tab === 'contact') {
      const emails = subs.filter(s => !s.archived).map(s => s.email);
      body.innerHTML = `<h3>التواصل مع المشتركين</h3>
        <p class="sub">${emails.length} مشترك نشط. التواصل من بريدك، ولا رسائل جماعية دون موافقة المشترك على الترويج.</p>
        ${emails.length ? `<p><a class="btn secondary" href="mailto:${encodeURIComponent(emails.join(','))}">مراسلة الجميع من بريدي</a></p>
        <table><tr><th>الاسم</th><th>البريد</th><th>الحالة</th></tr>
        ${subs.filter(s => !s.archived).map(s => `<tr><td>${esc(s.name || '--')}</td><td dir="ltr"><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></td><td>${s.status === 'active' ? 'مفعّل' : 'بانتظار الاعتماد'}</td></tr>`).join('')}</table>`
        : '<p class="sub">لا يوجد مشتركون بعد.</p>'}`;
    }
  }

  /* ===== البدء ===== */
  loadPricing();
  if (cloudReady) {
    auth.onAuthStateChanged(async user => {
      state.user = user;
      updateAuthButtons();
      if (user && !$('viewApp').classList.contains('hidden') === false) { /* لا مقاطعة لتصفح الزائر */ }
      if (user && C.isOwner(user.email) && !$('viewOwner').classList.contains('hidden')) renderOwner();
    });
  }
  window.FinanceApp = { state, show, enterApp, renderOwner };
})();
