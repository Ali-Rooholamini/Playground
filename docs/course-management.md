# مدیریت دوره و حافظه

[راهنمای توسعه](development.md) · [ثبت و بازیابی](context-management.md) · [آزمون موقت](../tests/management.test.mjs)

## «این فصل رو جابه‌جا کنیم»

شناسهٔ دوره و موقعیت را با `npm run resume -- --course <id>` بررسی کن. برای «فعلاً بیشتر دربارهٔ همین نکته حرف بزنیم» از بحث جانبی استفاده کن.

از `courses/<id>/roadmap.yaml` فقط `schema_version`، `modules` و `resources` را در `.playground/drafts/<id>/roadmap.yaml` آماده کن. شناسهٔ هر درس را ثابت بگذار. عنوان، تمرین، مرحلهٔ پروژه، ترتیب درس و بخش را در این نسخه پیشنهاد بده. دستور اول فقط پیش‌نمایش می‌دهد.

```sh
npm run course:change -- --course <id>
npm run course:change -- --course <id> --revision <revision>
```

تغییرهای `impact.diff`، درس جاری و مبدأ بازگشت، تمرین باز، مراحل پروژه، منابع و فهرست حذف‌ها را با کاربر مرور کن. فرمان دوم را فقط با تأیید صریح همان اثر و شناسه اجرا کن. تغییر نسخه یا رویداد تازه پیش‌نمایش تازه می‌خواهد. مسیر پیشین فایل با `storage_module` حفظ می‌شود. در جابه‌جایی، مسیر واقعی را از resume بگیر. درس حذف‌شده در `archive` می‌ماند و در مخرج پیشرفت فعال نمی‌آید. ابتدا درس جاری و مبدأ موقت را تعیین تکلیف کن. شناسهٔ بایگانی قابل استفادهٔ دوباره نیست. برای اهداف یا منابع دارای سابقه، اصل را نگه دار و هدف مستقل جدید را به درس تازه منتقل کن.

برای توقف کل دوره، فعال‌سازی، تکمیل یا بایگانی همان دو فرمان را با همان `--status paused`، `active`، `completed` یا `archived` تکرار کن. هنگام توقف جلسه از checkpoint استفاده کن. وضعیت دوره به‌تنهایی رویداد آموزشی ایجاد نمی‌کند. پس از خطای تولید نما با `resume` برای دورهٔ دارای جلسه و سپس `npm run dashboard` و `npm run validate` بازسازی را بررسی کن.

## بحث جانبی و ارجاع

به ورودی معمول [checkpoint](context-management.md) یکی از بخش‌های زیر را همراه نتیجهٔ دقیق اضافه کن. برای ورود فوری به بحث از `action: enter` و برای ذخیره در صف از `action: checkpoint` استفاده کن.

```yaml
side_topic:
  topic: مقایسهٔ روش‌ها
  reason: درخواست صریح برای بررسی عمیق‌تر
  depth: L4
  priority: 2
```

در `context/backlog.md` درس، سؤال، مرحله و اقدام بعدی مبدأ را ببین. هنگام بازگشت `action: return` را به‌تنهایی بده. تأیید عبور معلق و مسیر پاسخ بازیابی می‌شوند. برای شاخهٔ دوم ابتدا به مبدأ برگرد.

برای ارجاع از `action: checkpoint` و `reference: {course_id: other, lesson_id: one, event_id: proof-2}` با شناسه‌های واقعی همان رویداد پاسخ استفاده کن. دلیل را در `result` بنویس. `context/decisions.md` شاهد را مشخص می‌کند. فایل نسخهٔ تلاش با SHA-256 کنترل می‌شود. سنجش مهارت مقصد به تلاش و معیارهای همان درس نیاز دارد.

## «پیشنهادهای مربوط به روش یادگیری‌مو ببینیم»

```sh
npm run memory -- list
npm run memory -- propose --input .playground/memory/example.yaml
npm run memory -- decide --input .playground/memory/choice.yaml
```

پروندهٔ پیشنهاد در مسیر محلی فرمان دوم چنین ساختاری دارد.

```yaml
id: examples
scope: preferences
text: ابتدا مسئله را با یک مثال کوتاه توضیح بده
evidence: {course_id: learn, event_id: step-1}
```

دامنه یکی از `preferences`، `goals` یا `profile` است. پیشنهاد تکراری با شاهد قبلی ادغام می‌شود. پس از رد، پیشنهاد دوباره به شناسه و رویداد تازه نیاز دارد. صندوق `learning/memory-inbox.md` مرجع تصمیم‌هاست. ابتدا متن و شاهد را نشان بده. فقط پس از انتخاب صریح کاربر، ورودی فرمان سوم را با همان شناسه بساز.

```yaml
id: examples
status: accepted
confirmed: true
correction: اول مثال کوتاه بزن و بعد تعریف را بگو
```

برای پذیرش عین متن، `correction` را حذف کن. برای رد، همان شناسه را با `status: rejected` و `confirmed: true` بده. تصمیم پذیرفته‌شده در `learning/<scope>.md` میان نشانه‌های `memory:start` و `memory:end` دیده می‌شود. یادداشت دستی را بیرون این بخش نگه دار. اگر نوشتن مقصد پس از ثبت تصمیم قطع شد، پس از رفع مانع `npm run memory -- rebuild` و `npm run validate` را اجرا کن.
