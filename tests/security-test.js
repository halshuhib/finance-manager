const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../core.js');
const root = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');

// ملفات: حد حجم، رفض ماكرو وتنفيذي، وبصمة محتوى
assert.ok(C.validateTrialUpload({ name: 'a.xlsm', size: 10 }).includes('ماكرو'));
assert.ok(C.validateTrialUpload({ name: 'a.exe', size: 10 }));
assert.strictEqual(C.validateTrialUpload({ name: 'a.xlsx', size: 512 * 1024 }), null);
assert.strictEqual(C.validateFileSignature('a.xlsx', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1])), null);
assert.ok(C.validateFileSignature('a.xlsx', new TextEncoder().encode('<script>')));
assert.ok(C.validateFileSignature('a.csv', new Uint8Array([97, 0, 98])));
// منع حقن صيغ Excel وتنقية نص
assert.ok(C.toCSV([['=HYPERLINK("x")']]).includes("'=HYPERLINK"));
assert.strictEqual(C.sanitizeText('a\u0000b', 10), 'ab');
// CSP وخصوصية وكلمة مرور وعين
assert.ok(index.includes('Content-Security-Policy'));
assert.ok(index.includes("object-src 'none'"));
assert.ok(index.includes('subPrivacy'));
assert.ok(index.includes('سياسة الخصوصية وأقل بيانات'));
assert.ok(index.includes('minlength="8"'));
assert.ok(index.includes('padding-left:56px'));
// لا تنفيذ مضمّن، كوبون ببصمة، سجل تدقيق، أخطاء عامة
assert.ok(!app.includes('onclick='));
assert.ok(app.includes('crypto.subtle.digest'));
assert.ok(app.includes('auditLog'));
assert.ok(app.includes('loginLockedUntil'));
assert.ok(!app.includes("'تعذر إتمام العملية: ' + err.message"));
// قواعد: منع افتراضي، عزل، مالك لا يقرأ مساحات، لا حذف
assert.ok(rules.includes('match /{document=**}'));
assert.ok(rules.includes('allow read, write: if false;'));
assert.ok(rules.includes('allow read: if isMember(resource.data);'));
assert.ok(rules.includes('allow delete: if false;'));
assert.ok(rules.includes("request.resource.data.phone.matches"));
assert.ok(rules.includes('request.resource.data.members.size() == 1'));
// ثيمات فاتحة دون أسود
for (const theme of ['sand', 'mint', 'sky', 'navy']) assert.ok(index.includes('data-theme="' + theme + '"') || index.includes('value="' + theme + '"'));
assert.ok(index.includes('id="themeSelect"'));
assert.ok(!/#000\b|#111827|rgba\(0,0,0|#0b1220|#111c30/.test(index));
assert.ok(rules.includes('match /supportMessages/{messageId}'));
assert.ok(app.includes('الدعم والبريد الداخلي'));
assert.ok(app.includes('subscriptionReminder'));
assert.ok(app.includes('marketingOptIn'));
console.log('ALL SECURITY TESTS PASSED');
