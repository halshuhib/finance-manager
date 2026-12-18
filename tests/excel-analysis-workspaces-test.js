const assert=require('assert');const fs=require('fs');const path=require('path');
const A=require('../analysis-core.js');
(async()=>{
 // Family CSV with errors/duplicate
 const family=A.normalizeRows(A.parseCSV('التاريخ,الوصف,الفئة,النوع,المبلغ,تاريخ الاستحقاق\n2026-11-27,راتب,دخل,دخل,12000,\n2026-12-01,كهرباء,فواتير,مصروفات,620,2026-12-20\n2026-12-01,كهرباء,فواتير,مصروفات,620,2026-12-20\n2026-12-03,اشتراك,اشتراكات,دين,199,2026-12-26\n2026-13-01,خاطئ,فواتير,مصروفات,10,\n2026-12-04,,فواتير,مصروفات,ثلاثمائة,'));
 assert.strictEqual(family.records.length,3);assert.strictEqual(family.errors.length,3);
 let a=A.analyze(family.records,{today:'2026-12-18',salaryDate:'2026-12-27'});
 assert.strictEqual(a.income,12000);assert.strictEqual(a.expense,620);assert.strictEqual(a.debt,199);assert.strictEqual(a.commitmentsBeforeSalary,819);
 // Shop
 const shop=A.normalizeRows([['التاريخ','الوصف','الفئة','المنتج','النوع','المبلغ','تاريخ الاستحقاق'],
 ['2026-11-03','بيع','مبيعات','قهوة','مبيعات',4200,''],['2026-12-02','بيع','مبيعات','قهوة','مبيعات',5100,''],
 ['2026-11-12','إيجار','تشغيل','إيجار','مصروفات',2500,''],['2026-12-05','دين عميل','عملاء','قهوة','دين',650,'2026-12-24']]);
 a=A.analyze(shop.records);assert.strictEqual(a.profit,6800);assert.strictEqual(a.byProduct[0].name,'قهوة');assert.strictEqual(a.months.length,2);
 // XLSX fixture if present
 const xlsx=path.join(__dirname,'shop-fixture.xlsx');
 if(fs.existsSync(xlsx)){const rows=await A.parseXLSX(fs.readFileSync(xlsx));const out=A.normalizeRows(rows);assert.ok(out.records.length>=3,'xlsx records');assert.ok(out.errors.length>=1,'xlsx errors');}
 // Large reasonable file
 const rows=[['التاريخ','الوصف','الفئة','النوع','المبلغ']];
 for(let i=0;i<50000;i++)rows.push(['2026-12-'+String(i%28+1).padStart(2,'0'),'عملية '+i,'فئة '+(i%10),i%3?'مصروفات':'دخل',i%100+1]);
 const t=Date.now();const big=A.normalizeRows(rows);assert.strictEqual(big.records.length,50000);assert.ok(Date.now()-t<5000,'large parse time');
 // Export
 const xml=A.spreadsheetXml([{name:'ملخص',rows:[['دخل',12000]]}]);assert.ok(xml.includes('Excel.Sheet')&&xml.includes('12000'));
 // Isolation: two families + two shops, roles
 const f1=A.createWorkspace('uid-f1','a@example.com','family','عائلة أ');
 const f2=A.createWorkspace('uid-f2','b@example.com','family','عائلة ب');
 const s1=A.createWorkspace('uid-s1','shop1@example.com','shop','محل 1');
 const s2=A.createWorkspace('uid-s2','shop2@example.com','shop','محل 2');
 f1.members['viewer@example.com']='viewer';s1.members['staff@example.com']='employee';
 for(const [w,own,other] of [[f1,'a@example.com','b@example.com'],[f2,'b@example.com','a@example.com'],[s1,'shop1@example.com','shop2@example.com'],[s2,'shop2@example.com','shop1@example.com']]){
  assert.ok(A.canAccess(w,own));assert.ok(!A.canAccess(w,other));assert.ok(A.canWrite(w,own));assert.ok(!A.canWrite(w,other));
 }
 assert.ok(A.canAccess(f1,'viewer@example.com')&&!A.canWrite(f1,'viewer@example.com'));
 assert.ok(A.canWrite(s1,'staff@example.com')&&!A.canAccess(s2,'staff@example.com'));
 // Shop summary + reminders
 const ss=A.summarizeShop({sales:[{amount:1000}],expenses:[{amount:400}],customerDebts:[{amount:200}],supplierDues:[{amount:300}],inventory:[{name:'قهوة',quantity:2,minQuantity:5}]});
 assert.strictEqual(ss.profit,600);assert.strictEqual(ss.lowStock.length,1);
 assert.strictEqual(A.upcomingReminders([{title:'x',date:'2026-12-20'}],'2026-12-18',30).length,1);
 // Rules contract
 const rules=fs.readFileSync(path.join(__dirname,'..','firestore.rules'),'utf8');
 for(const needle of ['match /app_data/production_state','match /workspaces/{workspaceId}','workspaceId == request.auth.uid','match /invites/{inviteEmail}','allow delete: if false'])assert.ok(rules.includes(needle),needle);
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 for(const needle of ['v3.2.0','analysis-core.js','workspaceSection','تحليل Excel','محل صغير','ليس فوترة ضريبية ZATCA','بيانات عائلة تجريبية موسومة'])assert.ok(html.includes(needle),needle);
 console.log('ALL TESTS PASSED family/shop/xlsx/large/isolation/rules');
})().catch(e=>{console.error(e);process.exit(1);});
