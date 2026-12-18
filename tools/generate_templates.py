#!/usr/bin/env python3
"""Generate polished, protected Arabic Excel templates (20 example records each).

Formula cells are locked and hidden, input cells are unlocked. The sheet
protection password is intentionally not printed or stored in this repo.
"""
import base64, json, secrets
from datetime import date
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side, Protection
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule, FormulaRule

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'templates'
OUT.mkdir(exist_ok=True)
PASSWORD = secrets.token_urlsafe(24)  # not persisted; templates are for use, not editing formulas
NAVY='0B2A4A'; TEAL='0E7C7B'; GOLD='F59E0B'; LIGHT='EAF2F8'; INPUT='FFF7D6'; CALC='E8F5E9'; WHITE='FFFFFF'; GREY='F2F4F7'
thin=Side(style='thin',color='CBD5E1'); border=Border(left=thin,right=thin,top=thin,bottom=thin)
title_font=Font(name='Calibri',size=18,bold=True,color=WHITE)
sub_font=Font(name='Calibri',size=11,color='334155')
head_font=Font(name='Calibri',size=11,bold=True,color=WHITE)
bold=Font(name='Calibri',size=11,bold=True,color='0F172A')
normal=Font(name='Calibri',size=11,color='0F172A')
money='#,##0.00" ر.س"'; qty='#,##0.00'; pct='0.0%'; dt='yyyy-mm-dd'

def style_range(ws, row, cols, fill, font=normal, alignment=None, number_format=None):
    for c in range(1, cols+1):
        cell=ws.cell(row=row,column=c); cell.fill=PatternFill('solid',fgColor=fill); cell.font=font; cell.border=border
        cell.alignment=alignment or Alignment(horizontal='center',vertical='center',wrap_text=True)
        if number_format: cell.number_format=number_format

def setup(ws,title,subtitle,headers,widths,summary):
    ws.sheet_view.rightToLeft=True
    ws.sheet_properties.pageSetUpPr.fitToPage=True
    ws.page_setup.orientation='landscape'; ws.page_setup.paperSize=ws.PAPERSIZE_A4; ws.page_setup.fitToWidth=1; ws.page_setup.fitToHeight=1
    ws.page_margins.left=ws.page_margins.right=.35; ws.page_margins.top=.45; ws.page_margins.bottom=.45
    ws.print_title_rows='1:8'; ws.oddHeader.center.text=title; ws.oddFooter.center.text='صفحة &P من &N'
    cols=len(headers)
    for i,w in enumerate(widths,1): ws.column_dimensions[get_column_letter(i)].width=w
    ws.merge_cells(start_row=1,start_column=1,end_row=1,end_column=cols)
    c=ws.cell(row=1,column=1,value=title); c.font=title_font; c.fill=PatternFill('solid',fgColor=NAVY); c.alignment=Alignment(horizontal='center',vertical='center')
    ws.row_dimensions[1].height=34
    ws.merge_cells(start_row=2,start_column=1,end_row=2,end_column=cols)
    c=ws.cell(row=2,column=1,value=subtitle); c.font=sub_font; c.fill=PatternFill('solid',fgColor=LIGHT); c.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
    ws.row_dimensions[2].height=30
    ws.merge_cells(start_row=3,start_column=1,end_row=3,end_column=cols)
    c=ws.cell(row=3,column=1,value='الخلايا الصفراء للإدخال فقط • الخلايا الخضراء حسابات جاهزة مقفلة ولا تظهر معادلاتها • الأمثلة التوضيحية 20 سجلًا ويمكن استبدالها ببياناتك')
    c.font=Font(name='Calibri',size=10,bold=True,color='7C2D12'); c.fill=PatternFill('solid',fgColor='FEF3C7'); c.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
    ws.row_dimensions[3].height=26
    # summary rows 4-6, pairs across columns
    for idx,(label,value,fmt,is_input) in enumerate(summary):
        col=1+idx*2
        if col+1>cols: break
        a=ws.cell(row=5,column=col,value=label); b=ws.cell(row=5,column=col+1,value=value)
        for cell in (a,b):
            cell.border=border; cell.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
        a.font=bold; a.fill=PatternFill('solid',fgColor=LIGHT)
        b.font=Font(name='Calibri',size=12,bold=True,color=NAVY); b.number_format=fmt
        b.fill=PatternFill('solid',fgColor=INPUT if is_input else CALC)
        b.protection=Protection(locked=not is_input, hidden=not is_input)
    ws.row_dimensions[5].height=38
    ws.merge_cells(start_row=6,start_column=1,end_row=6,end_column=cols)
    ws.cell(row=6,column=1,value='ملخص تلقائي — يتحدث فور تغيير الخلايا الصفراء').font=Font(name='Calibri',size=10,italic=True,color='475569')
    ws.cell(row=6,column=1).alignment=Alignment(horizontal='center')
    # header row 8
    for i,h in enumerate(headers,1):
        c=ws.cell(row=8,column=i,value=h); c.font=head_font; c.fill=PatternFill('solid',fgColor=TEAL); c.border=border; c.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
    ws.row_dimensions[8].height=36
    ws.freeze_panes='A9'
    ws.auto_filter.ref=f"A8:{get_column_letter(cols)}28"
    ws.sheet_properties.pageSetUpPr.fitToPage=True
    return cols

def finish(ws, cols, total_row=29):
    ws.cell(row=total_row,column=1,value='الإجمالي').font=bold
    style_range(ws,total_row,cols,'DBEAFE',bold)
    ws.row_dimensions[total_row].height=28
    # protect everything by default; input cells were unlocked explicitly
    for row in ws.iter_rows(min_row=1,max_row=total_row,max_col=cols):
        for cell in row:
            if cell.protection.locked is False:
                cell.protection=Protection(locked=False,hidden=False)
            else:
                # hide formulas in locked calc cells
                cell.protection=Protection(locked=True,hidden=isinstance(cell.value,str) and cell.value.startswith('='))
    ws.protection.sheet=True
    ws.protection.password=PASSWORD
    ws.protection.enable()
    ws.protection.formatCells=True; ws.protection.formatColumns=True; ws.protection.formatRows=True
    ws.protection.insertRows=True; ws.protection.deleteRows=True; ws.protection.sort=True; ws.protection.autoFilter=True
    ws.protection.selectLockedCells=False; ws.protection.selectUnlockedCells=False

def add_instructions(wb, title, lines):
    ws=wb.create_sheet('تعليمات',0); ws.sheet_view.rightToLeft=True
    ws.column_dimensions['A'].width=110
    ws.merge_cells('A1:A1'); c=ws['A1']; c.value=title; c.font=title_font; c.fill=PatternFill('solid',fgColor=NAVY); c.alignment=Alignment(horizontal='center',vertical='center'); ws.row_dimensions[1].height=36
    for i,line in enumerate(lines,3):
        c=ws.cell(row=i,column=1,value=line); c.font=normal; c.alignment=Alignment(horizontal='right',vertical='center',wrap_text=True); ws.row_dimensions[i].height=28
        if i%2==1: c.fill=PatternFill('solid',fgColor=GREY)
    ws.sheet_properties.pageSetUpPr.fitToPage=True; ws.page_setup.orientation='portrait'; ws.page_setup.fitToWidth=1; ws.page_setup.fitToHeight=1
    ws.protection.sheet=True; ws.protection.password=PASSWORD; ws.protection.enable(); ws.protection.selectLockedCells=False

def family():
    wb=Workbook(); ws=wb.active; ws.title='مصروفات العائلة'
    headers=['التاريخ','الوصف','الفئة','النوع','المبلغ','الحالة','دخل محسوب','مصروف محسوب','المتبقي التراكمي']
    summary=[('إجمالي الدخل','=SUM(G9:G28)',money,False),('إجمالي المصروفات','=SUM(H9:H28)',money,False),('المتبقي','=B5-D5',money,False),('غير مدفوع','=SUMIFS(E9:E28,F9:F28,"غير مدفوع")',money,False)]
    cols=setup(ws,'قالب مصروفات العائلة — 20 سجلًا مثالًا','راتب والتزامات ومصروفات ومتبقٍ تلقائي. غيّر الخلايا الصفراء فقط، والحسابات جاهزة ومقفلة.',headers,[15,28,17,13,16,15,16,16,18],summary)
    rows=[
    ('2026-12-01','راتب شهري','راتب','دخل',15000,'مدفوع'),('2026-12-01','إيجار المنزل','سكن','مصروف',2500,'مدفوع'),
    ('2026-12-02','مقاضي أسبوعية','منزل','مصروف',650,'مدفوع'),('2026-12-03','فاتورة كهرباء','فواتير','مصروف',420,'مدفوع'),
    ('2026-12-04','بنزين السيارة','سيارة','مصروف',250,'مدفوع'),('2026-12-05','قسط سيارة','التزامات','مصروف',1266,'مدفوع'),
    ('2026-12-06','اشتراك إنترنت','اشتراكات','مصروف',287,'مدفوع'),('2026-12-07','مصروف أبناء','عائلة','مصروف',500,'مدفوع'),
    ('2026-12-08','دخل إضافي','دخل آخر','دخل',800,'مدفوع'),('2026-12-09','صيانة منزل','منزل','مصروف',350,'مدفوع'),
    ('2026-12-10','فاتورة جوال','فواتير','مصروف',161,'مدفوع'),('2026-12-11','مقاضي أسبوعية','منزل','مصروف',580,'مدفوع'),
    ('2026-12-12','تأمين سيارة','سيارة','مصروف',900,'غير مدفوع'),('2026-12-13','رسوم مدرسة','عائلة','مصروف',1200,'غير مدفوع'),
    ('2026-12-14','مطعم عائلي','ترفيه','مصروف',300,'مدفوع'),('2026-12-15','ادخار شهري','ادخار','مصروف',1000,'مدفوع'),
    ('2026-12-16','فاتورة ماء','فواتير','مصروف',95,'مدفوع'),('2026-12-17','هدية عائلية','عائلة','مصروف',250,'مدفوع'),
    ('2026-12-18','اشتراك ترفيهي','اشتراكات','مصروف',60,'غير مدفوع'),('2026-12-19','مقاضي أسبوعية','منزل','مصروف',620,'مدفوع')]
    for r,row in enumerate(rows,9):
        vals=[date.fromisoformat(row[0]),row[1],row[2],row[3],row[4],row[5],f'=IF(D{r}="دخل",E{r},0)',f'=IF(D{r}="مصروف",E{r},0)',f'=SUM($G$9:G{r})-SUM($H$9:H{r})']
        for c,v in enumerate(vals,1):
            cell=ws.cell(row=r,column=c,value=v); cell.font=normal; cell.border=border; cell.alignment=Alignment(horizontal='center' if c!=2 else 'right',vertical='center')
            cell.fill=PatternFill('solid',fgColor=INPUT if c<=6 else CALC)
            cell.protection=Protection(locked=c>6,hidden=c>6)
        ws.cell(row=r,column=1).number_format=dt
        for c in (5,7,8,9): ws.cell(row=r,column=c).number_format=money
        ws.row_dimensions[r].height=22
        if r%2==0:
            for c in range(1,7): ws.cell(row=r,column=c).fill=PatternFill('solid',fgColor='FFF3C4')
    for c,formula in [(5,'=SUM(E9:E28)'),(7,'=SUM(G9:G28)'),(8,'=SUM(H9:H28)'),(9,'=I28')]:
        cell=ws.cell(row=29,column=c,value=formula); cell.number_format=money
    dv=DataValidation(type='list',formula1='"دخل,مصروف"',allow_blank=True); ws.add_data_validation(dv); dv.add('D9:D28')
    dv2=DataValidation(type='list',formula1='"مدفوع,غير مدفوع"',allow_blank=True); ws.add_data_validation(dv2); dv2.add('F9:F28')
    ws.conditional_formatting.add('I9:I28',CellIsRule(operator='lessThan',formula=['0'],fill=PatternFill('solid',fgColor='FECACA'),font=Font(color='991B1B',bold=True)))
    ws.conditional_formatting.add('F9:F28',FormulaRule(formula=['$F9="غير مدفوع"'],fill=PatternFill('solid',fgColor='FEF3C7')))
    ws.print_area='A1:I29'; finish(ws,cols)
    add_instructions(wb,'تعليمات قالب مصروفات العائلة',['1) عدّل السجلات في الخلايا الصفراء فقط، واجعل الراتب سجل دخل كما في المثال.','2) اختر النوع دخل أو مصروف، وستحسب الخلايا الخضراء الدخل والمصروف والمتبقي التراكمي تلقائيًا.','3) المعادلات مقفلة ومخفية حتى لا تتغير الحسابات بالخطأ.','4) الأمثلة العشرون توضيحية؛ استبدلها ببياناتك قبل الاستيراد إلى النظام.','5) حد الرفع التجريبي في الموقع 512 كيلوبايت، وهذا القالب أصغر منه بكثير.'])
    path=OUT/'قالب-مصروفات-العائلة-20-سجل.xlsx'; wb.save(path); return path

def shop():
    wb=Workbook(); ws=wb.active; ws.title='مبيعات المحل'
    headers=['التاريخ','المنتج','الفئة','الكمية','سعر البيع','تكلفة الوحدة','إجمالي المبيعات','إجمالي التكلفة','الربح','المدفوع','المتبقي دينًا']
    summary=[('إجمالي المبيعات','=SUM(G9:G28)',money,False),('إجمالي التكلفة','=SUM(H9:H28)',money,False),('صافي الربح','=SUM(I9:I28)',money,False),('ديون متبقية','=SUM(K9:K28)',money,False)]
    cols=setup(ws,'قالب مبيعات المحل الصغير — 20 سجلًا مثالًا','مبيعات وتكلفة وربح وديون تلقائية. غيّر الخلايا الصفراء فقط، والحسابات جاهزة ومقفلة.',headers,[15,27,16,11,14,15,17,17,15,15,16],summary)
    products=[('قهوة مختصة','مشروبات',40,18,9,650),('شاي مغربي','مشروبات',30,12,5,360),('كيك يومي','حلويات',25,22,11,500),('عصير طازج','مشروبات',35,15,7,450),('ساندويتش','وجبات',28,20,10,560),('سلطة','وجبات',18,24,12,432),('معجنات','مخبوزات',60,8,3.5,480),('خبز حرفي','مخبوزات',45,10,4,450),('تمر فاخر','منتجات',16,55,32,700),('عسل طبيعي','منتجات',10,85,55,850),('قهوة مختصة','مشروبات',38,18,9,684),('كيك يومي','حلويات',22,22,11,484),('عصير طازج','مشروبات',30,15,7,300),('ساندويتش','وجبات',32,20,10,640),('معجنات','مخبوزات',55,8,3.5,440),('شاي مغربي','مشروبات',26,12,5,312),('سلطة','وجبات',20,24,12,480),('تمر فاخر','منتجات',12,55,32,500),('عسل طبيعي','منتجات',8,85,55,680),('قهوة مختصة','مشروبات',42,18,9,756)]
    for i,(name,cat,qty_,price,cost,paid) in enumerate(products):
        r=9+i; d=date(2026,12,1+i)
        vals=[d,name,cat,qty_,price,cost,f'=D{r}*E{r}',f'=D{r}*F{r}',f'=G{r}-H{r}',paid,f'=MAX(G{r}-J{r},0)']
        for c,v in enumerate(vals,1):
            cell=ws.cell(row=r,column=c,value=v); cell.font=normal; cell.border=border; cell.alignment=Alignment(horizontal='center' if c!=2 else 'right',vertical='center')
            is_input=c<=6 or c==10
            cell.fill=PatternFill('solid',fgColor=INPUT if is_input else CALC)
            cell.protection=Protection(locked=not is_input,hidden=not is_input)
        ws.cell(row=r,column=1).number_format=dt; ws.cell(row=r,column=4).number_format=qty
        for c in (5,6,7,8,9,10,11): ws.cell(row=r,column=c).number_format=money
        ws.row_dimensions[r].height=22
    for c in (4,7,8,9,10,11):
        col=get_column_letter(c); cell=ws.cell(row=29,column=c,value=f'=SUM({col}9:{col}28)'); cell.number_format=qty if c==4 else money
    ws.conditional_formatting.add('K9:K28',CellIsRule(operator='greaterThan',formula=['0'],fill=PatternFill('solid',fgColor='FEF3C7'),font=Font(color='92400E',bold=True)))
    ws.conditional_formatting.add('I9:I28',CellIsRule(operator='lessThan',formula=['0'],fill=PatternFill('solid',fgColor='FECACA'),font=Font(color='991B1B',bold=True)))
    ws.print_area='A1:K29'; finish(ws,cols)
    add_instructions(wb,'تعليمات قالب مبيعات المحل',['1) عدّل المنتج والكمية وسعر البيع وتكلفة الوحدة والمدفوع في الخلايا الصفراء فقط.','2) الخلايا الخضراء تحسب المبيعات والتكلفة والربح والمتبقي دينًا تلقائيًا.','3) المعادلات مقفلة ومخفية حتى لا تتغير الحسابات بالخطأ.','4) هذا تسجيل داخلي وليس فوترة ضريبية ZATCA.','5) حد الرفع التجريبي في الموقع 512 كيلوبايت، وهذا القالب أصغر منه بكثير.'])
    path=OUT/'قالب-مبيعات-المحل-20-سجل.xlsx'; wb.save(path); return path

def reminders():
    wb=Workbook(); ws=wb.active; ws.title='التذكيرات'
    headers=['الاسم','النوع','تاريخ الانتهاء','أيام متبقية','الحالة','ملاحظة']
    summary=[('كل التذكيرات','=COUNTA(A9:A28)','0',False),('تنتهي خلال 30 يومًا','=COUNTIFS(D9:D28,">=0",D9:D28,"<=30")','0',False),('منتهية','=COUNTIF(D9:D28,"<0")','0',False)]
    cols=setup(ws,'قالب التذكيرات — 20 سجلًا مثالًا','وثائق وفواتير واشتراكات وسيارة. غيّر الخلايا الصفراء فقط، والحالة والأيام حسابات مقفلة.',headers,[30,18,18,16,20,34],summary)
    items=[('هوية رب الأسرة','وثيقة','2027-05-10'),('جواز السفر','وثيقة','2027-01-05'),('استمارة السيارة','سيارة','2026-12-25'),('تأمين السيارة','سيارة','2027-01-15'),('فحص السيارة','سيارة','2026-12-30'),('عقد الإيجار','سكن','2027-03-01'),('اشتراك الإنترنت','اشتراك','2027-01-02'),('اشتراك ترفيهي','اشتراك','2026-12-28'),('فاتورة كهرباء','فاتورة','2026-12-22'),('فاتورة جوال','فاتورة','2026-12-24'),('رخصة قيادة','وثيقة','2027-08-14'),('تأمين طبي','تأمين','2027-02-01'),('اشتراك نادٍ','اشتراك','2027-01-20'),('صيانة سيارة','سيارة','2027-01-10'),('رسوم مدرسة','عائلة','2027-01-08'),('اشتراك تخزين سحابي','اشتراك','2027-04-18'),('تجديد نطاق موقع','عمل','2027-06-01'),('وثيقة عمل حر','عمل','2027-01-01'),('ضمان ثلاجة','منزل','2027-09-12'),('ضمان جوال','منزل','2027-02-20')]
    for i,(name,kind,end) in enumerate(items):
        r=9+i
        vals=[name,kind,date.fromisoformat(end),f'=C{r}-TODAY()',f'=IF(D{r}<0,"منتهي",IF(D{r}<=7,"عاجل",IF(D{r}<=30,"قريب","ساري")))','مثال توضيحي — استبدله ببياناتك']
        for c,v in enumerate(vals,1):
            cell=ws.cell(row=r,column=c,value=v); cell.font=normal; cell.border=border; cell.alignment=Alignment(horizontal='center' if c not in (1,6) else 'right',vertical='center')
            is_input=c in (1,2,3,6); cell.fill=PatternFill('solid',fgColor=INPUT if is_input else CALC); cell.protection=Protection(locked=not is_input,hidden=not is_input)
        ws.cell(row=r,column=3).number_format=dt; ws.cell(row=r,column=4).number_format='0'; ws.row_dimensions[r].height=22
    ws.conditional_formatting.add('E9:E28',FormulaRule(formula=['$E9="عاجل"'],fill=PatternFill('solid',fgColor='FECACA')))
    ws.conditional_formatting.add('E9:E28',FormulaRule(formula=['$E9="قريب"'],fill=PatternFill('solid',fgColor='FEF3C7')))
    ws.print_area='A1:F28'; finish(ws,cols,total_row=28)
    add_instructions(wb,'تعليمات قالب التذكيرات',['1) عدّل الاسم والنوع وتاريخ الانتهاء والملاحظة في الخلايا الصفراء فقط.','2) الأيام المتبقية والحالة تُحسبان تلقائيًا، والمعادلات مقفلة ومخفية.','3) لا تكتب أرقام هوية أو جواز في هذا القالب؛ الاسم والتاريخ يكفيان.','4) حد الرفع التجريبي في الموقع 512 كيلوبايت.'])
    path=OUT/'قالب-التذكيرات-20-سجل.xlsx'; wb.save(path); return path

paths=[family(),shop(),reminders()]
# Embed as base64 JS so the static site can offer real .xlsx downloads.
data={p.name:base64.b64encode(p.read_bytes()).decode() for p in paths}
js='window.EXCEL_TEMPLATES='+json.dumps(data,ensure_ascii=False)+';\n'
(ROOT/'templates-data.js').write_text(js,encoding='utf-8')
for p in paths: print(p.name,p.stat().st_size)
print('templates-data.js',(ROOT/'templates-data.js').stat().st_size)
