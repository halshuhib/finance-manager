(function(root){
'use strict';
const FIELDS=['date','description','category','product','type','amount','income','expense','debt','dueDate','quantity','unitPrice'];
const ALIASES={date:['date','التاريخ','تاريخ','يوم'],description:['description','الوصف','البيان','العملية','اسم'],category:['category','الفئة','التصنيف','القسم'],product:['product','المنتج','الصنف','الخدمة'],type:['type','النوع','حركة'],amount:['amount','المبلغ','القيمة','الإجمالي','الاجمالي'],income:['income','دخل','مبيعات','إيراد','ايراد','مدخول'],expense:['expense','مصروف','مصروفات','تكلفة','مدفوع'],debt:['debt','دين','مستحق','متبقي','آجل','اجل'],dueDate:['due','due date','تاريخ الاستحقاق','الاستحقاق','موعد السداد'],quantity:['quantity','qty','الكمية','عدد'],unitPrice:['unit price','price','سعر الوحدة','السعر']};
const norm=s=>String(s==null?'':s).trim().toLowerCase().replace(/[ً-ٰٟ]/g,'').replace(/\s+/g,' ');
function parseCSV(text){
 text=String(text||'').replace(/^\uFEFF/,''); const rows=[];let row=[],cell='',q=false;
 for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];
  if(q){if(c==='"'&&n==='"'){cell+='"';i++;}else if(c==='"')q=false;else cell+=c;}
  else if(c==='"')q=true;else if(c===','||c===';'||c==='\t'){row.push(cell);cell='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&n==='\n')i++;row.push(cell);cell='';if(row.some(x=>String(x).trim()!==''))rows.push(row);row=[];}
  else cell+=c;
 }
 row.push(cell);if(row.some(x=>String(x).trim()!==''))rows.push(row);return rows;
}
function detectMapping(headers){const m={};headers.forEach((h,i)=>{const n=norm(h);for(const f of FIELDS){if(m[f]==null&&ALIASES[f].some(a=>norm(a)===n))m[f]=i;}});return m;}
function parseNumber(v){
 if(typeof v==='number')return Number.isFinite(v)?v:NaN;
 let s=String(v==null?'':v).trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,]/g,'').replace(/ر\.?س|SAR|ريال/gi,'').trim();
 if(/^\(.*\)$/.test(s))s='-'+s.slice(1,-1); if(s==='')return NaN; const n=Number(s);return Number.isFinite(n)?n:NaN;
}
function parseDate(v){
 if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);
 if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000);return d.toISOString().slice(0,10);}
 let s=String(v==null?'':v).trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)); if(!s)return null;
 let m=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if(m)return validDate(+m[1],+m[2],+m[3]);
 m=s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if(m)return validDate(+m[3],+m[2],+m[1]);
 const d=new Date(s);return isNaN(d)?null:d.toISOString().slice(0,10);
}
function validDate(y,m,d){const dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?dt.toISOString().slice(0,10):null;}
function inferType(raw,amount,income,expense,debt){const t=norm(raw);
 if(/مبيع|بيع|دخل|إيراد|ايراد|راتب|sale|income|revenue/.test(t))return'income';
 if(/دين|مستحق|آجل|اجل|debt|due|receivable|payable/.test(t))return'debt';
 if(/مصروف|شراء|تكلفة|إيجار|ايجار|expense|cost|purchase/.test(t))return'expense';
 if(income>0&&!(expense>0))return'income'; if(debt>0&&!(amount>0))return'debt'; return amount<0?'expense':'income';
}
function normalizeRows(rows,mapping){
 const headers=(rows[0]||[]).map(x=>String(x==null?'':x).trim()); const map=mapping||detectMapping(headers);
 const records=[],errors=[],seen=new Map();
 for(let r=1;r<rows.length;r++){
  const row=rows[r]||[]; if(!row.some(x=>String(x==null?'':x).trim()!==''))continue;
  const get=f=>map[f]==null?'':row[map[f]];
  const date=parseDate(get('date')), dueDate=parseDate(get('dueDate'));
  const description=String(get('description')||get('product')||'').trim();
  const category=String(get('category')||'غير مصنف').trim()||'غير مصنف';
  const product=String(get('product')||description).trim();
  let amount=parseNumber(get('amount'));const income=parseNumber(get('income')),expense=parseNumber(get('expense')),debt=parseNumber(get('debt'));
  if(!Number.isFinite(amount)){if(Number.isFinite(income))amount=income;else if(Number.isFinite(expense))amount=-Math.abs(expense);else if(Number.isFinite(debt))amount=debt;}
  const qty=parseNumber(get('quantity')),unit=parseNumber(get('unitPrice'));
  if(!Number.isFinite(amount)&&Number.isFinite(qty)&&Number.isFinite(unit))amount=qty*unit;
  const rowErrors=[];
  if(!date)rowErrors.push('تاريخ غير صالح أو ناقص');
  if(!description)rowErrors.push('وصف ناقص');
  if(!Number.isFinite(amount))rowErrors.push('مبلغ غير صالح أو ناقص');
  if(get('dueDate')&&!dueDate)rowErrors.push('تاريخ استحقاق غير صالح');
  const key=[date,description,category,product,amount].join('|');
  if(seen.has(key))rowErrors.push('مكرر للصف '+seen.get(key)); else seen.set(key,r+1);
  if(rowErrors.length){errors.push({row:r+1,reasons:rowErrors,values:row});continue;}
  const type=inferType(get('type'),amount,income,expense,debt);
  const abs=Math.abs(amount);
  records.push({row:r+1,date,dueDate,description,category,product,type,amount:abs,signedAmount:type==='expense'?-abs:abs,
   income:type==='income'?abs:(Number.isFinite(income)?Math.abs(income):0),
   expense:type==='expense'?abs:(Number.isFinite(expense)?Math.abs(expense):0),
   debt:type==='debt'?abs:(Number.isFinite(debt)?Math.abs(debt):0),quantity:Number.isFinite(qty)?qty:null});
 }
 return{headers,mapping:map,records,errors,totalRows:Math.max(0,rows.length-1)};
}
function sumBy(records,key,value){const o={};records.forEach(r=>{const k=typeof key==='function'?key(r):r[key];o[k]=(o[k]||0)+(value?value(r):r.amount);});return Object.entries(o).map(([name,total])=>({name,total})).sort((a,b)=>b.total-a.total);}
function analyze(records,opts){
 opts=opts||{};const today=opts.today||new Date().toISOString().slice(0,10);const salaryDate=opts.salaryDate||null;
 const income=records.reduce((s,r)=>s+(r.income||0),0),expense=records.reduce((s,r)=>s+(r.expense||0),0),debt=records.reduce((s,r)=>s+(r.debt||0),0);
 const months={};records.forEach(r=>{const m=r.date.slice(0,7);months[m]=months[m]||{month:m,income:0,expense:0,debt:0,profit:0};months[m].income+=r.income||0;months[m].expense+=r.expense||0;months[m].debt+=r.debt||0;});
 Object.values(months).forEach(m=>m.profit=m.income-m.expense);
 const commitments=salaryDate?records.filter(r=>r.dueDate&&r.dueDate>=today&&r.dueDate<=salaryDate&&(r.debt>0||r.expense>0)).reduce((s,r)=>s+(r.debt||r.expense||0),0):null;
 return{count:records.length,income,expense,profit:income-expense,debt,commitmentsBeforeSalary:commitments,
  byCategory:sumBy(records.filter(r=>r.expense>0),'category',r=>r.expense),
  byProduct:sumBy(records.filter(r=>r.income>0),'product',r=>r.income),
  months:Object.values(months).sort((a,b)=>a.month.localeCompare(b.month))};
}
function filterRecords(records,f){f=f||{};return records.filter(r=>(!f.type||r.type===f.type)&&(!f.category||r.category===f.category)&&(!f.month||r.date.startsWith(f.month))&&(!f.search||norm(r.description+' '+r.product+' '+r.category).includes(norm(f.search))));}
function xmlEsc(s){return String(s==null?'':s).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));}
function spreadsheetXml(sheets){
 const sheetXml=sheets.map(sh=>'<Worksheet ss:Name="'+xmlEsc(sh.name.slice(0,31))+'"><Table>'+sh.rows.map(row=>'<Row>'+row.map(c=>'<Cell><Data ss:Type="'+(typeof c==='number'&&Number.isFinite(c)?'Number':'String')+'">'+xmlEsc(c)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet>').join('');
 return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+sheetXml+'</Workbook>';
}
async function inflate(bytes){
 if(typeof DecompressionStream==='undefined')throw new Error('متصفحك لا يدعم فك ملف Excel؛ احفظه CSV وحاول مجددًا');
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
 return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(buffer){
 const b=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer),dv=new DataView(b.buffer,b.byteOffset,b.byteLength);let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-66000);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}}
 if(eocd<0)throw new Error('ملف Excel غير صالح');
 const count=dv.getUint16(eocd+10,true);let off=dv.getUint32(eocd+16,true);const files={};
 for(let n=0;n<count;n++){
  if(dv.getUint32(off,true)!==0x02014b50)break;
  const method=dv.getUint16(off+10,true),size=dv.getUint32(off+20,true),nameLen=dv.getUint16(off+28,true),extraLen=dv.getUint16(off+30,true),commentLen=dv.getUint16(off+32,true),local=dv.getUint32(off+42,true);
  const name=new TextDecoder().decode(b.slice(off+46,off+46+nameLen));
  const lName=dv.getUint16(local+26,true),lExtra=dv.getUint16(local+28,true),start=local+30+lName+lExtra;
  const raw=b.slice(start,start+size);files[name]=method===0?raw:method===8?await inflate(raw):null;
  off+=46+nameLen+extraLen+commentLen;
 }return files;
}
function xmlText(s){return String(s||'').replace(/&#x([0-9a-fA-F]+);/g,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(Number(d))).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');}
function colIndex(ref){let n=0;for(const c of ref.replace(/\d/g,''))n=n*26+(c.charCodeAt(0)-64);return n-1;}
async function parseXLSX(buffer){
 const files=await unzip(buffer);const dec=new TextDecoder();
 const shared=[];const ss=files['xl/sharedStrings.xml']?dec.decode(files['xl/sharedStrings.xml']):'';
 for(const m of ss.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/g)){shared.push([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>xmlText(x[1])).join(''));}
 const sheetName=Object.keys(files).find(n=>/^xl\/worksheets\/sheet1\.xml$/.test(n))||Object.keys(files).find(n=>/^xl\/worksheets\/[^/]+\.xml$/.test(n));
 if(!sheetName||!files[sheetName])throw new Error('لا توجد ورقة بيانات في ملف Excel');
 const xml=dec.decode(files[sheetName]),rows=[];
 for(const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)){
  const row=[];
  for(const cm of rm[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)){
   const attrs=cm[1]||cm[3]||'',body=cm[2]||'';const ref=(attrs.match(/\br="([A-Z]+\d+)"/)||[])[1];if(!ref)continue;
   const idx=colIndex(ref),type=(attrs.match(/\bt="([^"]+)"/)||[])[1];
   let val='';const v=(body.match(/<v>([\s\S]*?)<\/v>/)||[])[1];const inline=[...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>xmlText(x[1])).join('');
   if(type==='s')val=shared[Number(v)]||'';else if(type==='inlineStr'||inline)val=inline;else if(v!=null&&v!=='')val=Number(v);else val='';
   row[idx]=val;
  }
  rows.push(row);
 }
 return rows;
}
function createWorkspace(ownerUid,email,mode,name){
 return{id:ownerUid,ownerUid,mode:mode==='shop'?'shop':'family',name:name||(mode==='shop'?'محلي الصغير':'عائلتي'),
  members:{[String(email||'').toLowerCase()]:'owner'},createdAt:new Date().toISOString(),
  state:{users:{},currentUsername:ownerUid,preferences:{theme:'dark',calendar:'gregorian'},userFinancials:{}}};
}
function roleOf(workspace,email){return workspace&&workspace.members?workspace.members[String(email||'').toLowerCase()]||null:null;}
function canAccess(workspace,email){return !!roleOf(workspace,email);}
function canWrite(workspace,email){return ['owner','employee'].includes(roleOf(workspace,email));}
function summarizeShop(shop){
 shop=shop||{};const sales=shop.sales||[],expenses=shop.expenses||[],customerDebts=shop.customerDebts||[],supplierDues=shop.supplierDues||[],inventory=shop.inventory||[];
 const salesTotal=sales.reduce((s,x)=>s+(+x.amount||0),0),expenseTotal=expenses.reduce((s,x)=>s+(+x.amount||0),0);
 return{sales:salesTotal,expenses:expenseTotal,profit:salesTotal-expenseTotal,
  customerDebt:customerDebts.filter(x=>!x.settled).reduce((s,x)=>s+(+x.amount||0),0),
  supplierDue:supplierDues.filter(x=>!x.settled).reduce((s,x)=>s+(+x.amount||0),0),
  lowStock:inventory.filter(x=>(+x.quantity||0)<=(+x.minQuantity||0))};
}
function upcomingReminders(reminders,today,days){
 const end=new Date((today||new Date().toISOString().slice(0,10))+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+(days==null?30:days));
 return (reminders||[]).filter(r=>r.date&&r.date<=(end.toISOString().slice(0,10))).sort((a,b)=>a.date.localeCompare(b.date));
}
const api={FIELDS,parseCSV,detectMapping,parseNumber,parseDate,normalizeRows,analyze,filterRecords,spreadsheetXml,parseXLSX,createWorkspace,roleOf,canAccess,canWrite,summarizeShop,upcomingReminders};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.FinanceAnalysis=api;
})(typeof window!=='undefined'?window:globalThis);
