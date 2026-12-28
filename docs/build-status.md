# وضعیت ساخت Playground

[قرارداد اجرا](implementation-plan.md) · [شروع](start-here.md)

| گام | وضعیت | فرمان | نتیجه | مانع | اقدام بعدی |
|---|---|---|---|---|---|
| 00 پایه | verified | git branch -avv، git remote get-url origin، git ls-files، npm ci، npm test | نصب موفق، ۲ از ۲ آزمون موفق | ندارد | 01 |
| 01 توسعه | verified | `npm.cmd ci --cache .playground/npm`، `node --test tests/target.test.mjs`، `npm.cmd test`، `npm.cmd run target -- <path>` | ۴ از ۴ هدفمند و ۶ از ۶ کل، [تفکیک مسیر و تحویل تغییر](features/01-target.md) موفق | ندارد | 02 داده |
| 02 داده | verified | `node --test tests/data.test.mjs`، `npm.cmd run dashboard`، `npm.cmd run validate`، `npm.cmd run check` | ۹ از ۹ هدفمند و ۱۵ از ۱۵ کل، [قراردادها و نماها](features/02-data.md) موفق | ندارد | 03 ساخت دوره |
| 03 ساخت دوره | verified | `node --test tests/create-course.test.mjs`، `npm.cmd run check`، فرمان‌های `course:*` در کپی موقت | ۶ از ۶ هدفمند و ۲۱ از ۲۱ کل، [نصب دو نوع و کنترل نسخه](features/03-create-course.md) موفق | ندارد | 04 تداوم |
| 04 تداوم | verified | `node --test tests/session.test.mjs`، `npm.cmd run check`، `checkpoint` و `resume` در محیط موقت | ۹ از ۹ هدفمند و ۳۰ از ۳۰ کل، [بازیابی تمرین از ریشه و زیرپوشه](features/04-continuity.md) موفق | ندارد | 05 آموزش |
| 05 آموزش | verified | `node --test tests/teaching.test.mjs`، `npm.cmd run check`، دو اجرای `npm.cmd run dashboard` در کپی موقت | ۷ از ۷ هدفمند و ۳۷ از ۳۷ کل، [درس دوجلسه‌ای، نشانگر مطالعه، تمرین کوتاه و پروژهٔ مرحله‌ای](features/05-teaching.md) موفق | ندارد | 06 ارزیابی |
| 06 ارزیابی | verified | `node --test tests/assessment.test.mjs`، `npm.cmd run check`، دو اجرای `npm.cmd run dashboard` در کپی موقت | ۸ از ۸ هدفمند و ۴۵ از ۴۵ کل، [حل با کمک، تلاش مستقل، شکست و بازآزمون با شواهد جدا](features/06-assessment.md) موفق | ندارد | 07 تغییر دوره |
| 07 تغییر دوره | verified | `node --test tests/management.test.mjs`، `npm.cmd run check`، دو اجرای `npm.cmd run dashboard` در کپی موقت | ۶ از ۶ هدفمند و ۵۱ از ۵۱ کل، اعتبارسنجی رسمی هر دو مهارت و [انتقال با تاریخچه، حافظه، ارجاع و بازگشت](features/07-management.md) موفق، داشبورد بدون تغییر | ندارد | 08 Git |
| 08 Git | verified | `node --test tests/sync.test.mjs`، `npm.cmd run check`، دو بازسازی داشبورد در کپی موقت | ۶ از ۶ هدفمند و ۵۷ از ۵۷ کل، [ارسال و بازیابی با مقصد محلی](features/08-sync.md) و بررسی سه مهارت موفق، داشبورد بدون تغییر | ندارد | 09 ارزیابی مسیریابی |
| 09 ارزیابی مسیریابی | verified | `codex exec --ephemeral`، `node --test tests/routing.test.mjs tests/doctor.test.mjs`، `npm.cmd run check`، دو اجرای داشبورد در کپی موقت | [۴۰ گفت‌وگوی مستقل](routing-evals.md)، ۴ نقش، ۴ آزمون هدفمند و ۶۱ از ۶۱ کل موفق | مانع پذیرش ندارد. بالادست محلی تنظیم نشده است. | 10 تحویل |
| 10 تحویل | pending | — | اجرا نشده | — | در همین Session نسخهٔ شامل گام ۰۹ را در clone تمیز Windows بررسی کن. |

## شواهد گام ۰۰

مبنای محلی master در 1342bfc با origin/master یکسان بود. مقصد تنظیم‌شده origin برای Ali-Rooholamini/Playground.git است. دسترسی شبکه و خصوصی بودن مقصد بررسی نشده‌اند. تنها فایل ردیابی‌شده README.md بود. سند اولیه از docs/Playground-Implementation.md به مسیر قرارداد منتقل شد.

در Windows با افزودن موقت مسیر نصب Node 24.24.0 به PATH و npm.cmd نسخه 11.21.3 آزمون انجام شد. نسخه پیش‌فرض nvm تنظیم نشده بود. فایل‌های .nvmrc، package.json و package-lock.json محیط ریشه را مشخص می‌کنند. tests/bootstrap.test.mjs قواعد .gitignore را در مخزن موقت در ریشه و عمق سه بررسی کرد. راهنما در README.md و docs/start-here.md است. فهرست خالی است.

## شواهد گام ۰۱ و پایان Session اول

در `2026-12-27T15:25:15+03:30` روی `master` در `1342bfc`، [قواعد ریشه](../AGENTS.md)، [مهارت implement-feature](../.agents/skills/implement-feature/SKILL.md) با فراداده و سه راهنمای `references/`، [راهنمای توسعه](development.md) و [قالب ثبت تغییر](../templates/feature.md) آماده شدند. راهنمای شروع به توسعه لینک دارد. اعتبارسنج رسمی `quick_validate.py .agents/skills/implement-feature` با PyYAML موقت موفق بود.

مهارت را در همین گفت‌وگو مستقیماً برای [تغییر 01-target](features/01-target.md) به کار بردیم. [فرمان تازه](../scripts/target.mjs) در `package.json` ثبت شد. اجرای نمونه‌های [راهنما](development.md#بررسی-مسیر-فایل) برای ابزار مشترک `development` و برای پروژهٔ دوره `learning` داد. [آزمون‌ها](../tests/target.test.mjs) حفظ پاسخ و رد مسیر نامعتبر و پیوند را هم پوشش دادند. بررسی `git diff --check`، `git diff --cached --check` و بازبینی فایل‌های جدید موفق بود. تغییری stage، commit یا push نشد. هیچ دورهٔ واقعی ساخته نشد.

در پایان جلسهٔ اول گام‌های ۰۰ و ۰۱ کامل بودند. تشخیص ضمنی در گفت‌وگوهای تازهٔ Codex در گام ۰۹ سنجیده می‌شود.

## شواهد گام ۰۲

در `2026-12-27T15:41:33+03:30` روی `master` در `1342bfc`، [قرارداد داده](data.md)، [schemaهای نسخهٔ ۱](../schemas)، [قالب‌ها](../templates)، [توابع مشترک](../scripts/lib)، [فرمان‌های ریشه](../scripts/data.mjs) و [آزمون‌ها](../tests/data.test.mjs) آماده شدند. وابستگی‌های `yaml`، `ajv` و `ajv-formats` در بسته و lockfile ثبت شدند.

در Windows با Node 24.24.0 و npm 11.21.3 فرمان `npm.cmd ci --cache .playground/npm --offline --no-audit --no-fund` موفق بود. `npm.cmd run check` اعتبارسنجی و هر ۱۵ آزمون را گذراند. [پروندهٔ تغییر](features/02-data.md) شواهد رد شناسهٔ تکراری، ارجاع نامعتبر و خروج از مسیر و حفظ دادهٔ دستی را دارد. همهٔ نمونه‌ها در مسیر موقت بودند. دو اجرای پیاپی `npm.cmd run dashboard` هش README و [فهرست خالی](../learning/catalog.yaml) را تغییر ندادند. `git diff --check`، `git diff --cached --check` و بازبینی فایل‌های تازه موفق بود. دورهٔ واقعی، رویداد آموزشی، stage، commit و push انجام نشد.

## شواهد گام ۰۳ و پایان Session دوم

در `2026-12-27T15:52:25+03:30` روی `master` در `1342bfc`، [مهارت create-course](../.agents/skills/create-course/SKILL.md)، [نقش course-generator](../.codex/agents/course-generator.toml) با `gpt-6.3-astra` و `high`، [قرارداد طرح و تصمیم](data.md#طرح-و-نصب)، [فرمان‌ها](../scripts/create-course.mjs)، [نصب‌کننده](../scripts/lib/creation.mjs)، [راهنما](create-course.md) و [آزمون‌ها](../tests/create-course.test.mjs) آماده شدند. اعتبارسنج رسمی مهارت و بررسی ساختاری TOML موفق بودند. تشخیص خودکار مهارت و اجرای نقش در گفت‌وگوی تازه در گام ۰۹ سنجیده می‌شوند.

در Windows با Node 24.24.0 و npm 11.21.3 در کپی موقت پس از نصب تمیز آفلاین، دو دورهٔ هم‌عنوان `project` و `book` با شناسه‌های مستقل نصب شدند. تنها درس اول هر دوره آماده شد. تأیید و نصب تکراری فایل‌ها را تغییر ندادند. رد و اصلاح طرح، تغییر قالب و دست‌کاری نسخهٔ بازبینی با تأیید قبلی به نصب نرسیدند. دو اجرای `npm run dashboard` بدون تغییر و `npm run validate` موفق بودند. [پروندهٔ تغییر](features/03-create-course.md) جزئیات آزمون و بازگشت را دارد. هش README و [فهرست خالی](../learning/catalog.yaml) ثابت ماند. هیچ دورهٔ واقعی، رویداد آموزشی، stage، commit یا push ایجاد نشد.

گام‌های ۰۲ و ۰۳ در Session دوم تکمیل شدند. نخستین کار Session بعدی گام ۰۴ است. ابتدا قرارداد وضعیت و رویداد و ثبت checkpoint با قفل و کنترل revision را پیاده کن. سپس بازیابی همان مرحله و پاسخ را پس از توقف وسط تمرین از ریشه و زیرپوشه، فقط در محیط موقت بررسی کن.

## شواهد گام ۰۴ و پایان Session سوم

در `2026-12-27T18:06:29+03:30` روی `master` در `12b3418`، [مهارت شروع جلسه](../.agents/skills/start-session/SKILL.md)، [بازگشت پس از وقفه](../.agents/skills/resume-after-break/SKILL.md)، [قراردادها و راهنما](context-management.md)، [فرمان‌ها](../scripts/session.mjs)، [ثبت با قفل و کنترل نسخه](../scripts/lib/session.mjs)، [بازیابی از رویداد](../scripts/lib/session-log.mjs) و [آزمون‌های تداوم](../tests/session.test.mjs) آماده شدند. اعتبارسنج رسمی هر دو مهارت موفق بود.

با خروج فرایند ثبت وسط تمرین، بدون توقف یا پایان صریح، اجرای تازه از ریشه و زیرپوشهٔ تمرین همان مرحله، سؤال و پاسخ ذخیره‌شده را بازیابی کرد. این آزمون در فرایندهای مستقل Node و npm اجرا شد. مسیریابی زبانی در گفت‌وگوهای تازهٔ Codex در گام ۰۹ سنجیده می‌شود. در Windows با Node 24.24.0 و npm 11.21.3 پس از نصب آفلاین در کپی موقت، اعتبارسنجی و ۳۰ آزمون موفق بودند. دو اجرای داشبورد بدون تغییر ماندند. [پروندهٔ تغییر](features/04-continuity.md) شواهد هم‌زمانی، خرابی نما، حفظ پاسخ، بازگشت و روش برگشت تغییرها را دارد. فهرست واقعی خالی ماند. هیچ دوره یا رویداد واقعی، stage، commit یا push ایجاد نشد.

Session سوم با گام ۰۴ کامل شد. اولین کار بعدی گام ۰۵ است. تدریس یک درس چندجلسه‌ای را با ثبت بخش‌های واقعی و حفظ یادداشت کاربر به همین مسیر تداوم وصل کن. سپس مطالعه با نشانگر صفحه، تمرین سریع و پروژهٔ مرحله‌ای با حفظ مالکیت کاربر را در محیط موقت بررسی کن.

## شواهد گام ۰۵

در `2026-12-27T18:19:58+03:30` روی `master` در `12b3418`، با حفظ تغییرهای ثبت‌نشدهٔ گام ۰۴، [پروتکل آموزش](learning-protocol.md)، [تدریس](../.agents/skills/teach-lesson/SKILL.md)، [مطالعه](../.agents/skills/study-resource/SKILL.md)، [تمرین کوتاه](../.agents/skills/quick-practice/SKILL.md)، [پروژه](../.agents/skills/project-checkpoint/SKILL.md) و [نقش پژوهش](../.codex/agents/research-assistant.toml) آماده شدند. [فعالیت آموزشی](../schemas/activity.v1.json) به مسیر ثبت و بازیابی گام ۰۴ متصل شد. [قواعد انتقال](../scripts/lib/teaching.mjs) و [نماهای محتوا](../scripts/lib/teaching-views.mjs) از همان رویداد استفاده می‌کنند.

[آزمون‌های گام](../tests/teaching.test.mjs) ثبت دو بخش در دو جلسه، حفظ یادداشت و پاسخ، بازگشت از تمرین کوتاه به تأیید معلق، حفظ نشانگر چاپی ۴۲ و PDF ۵۰ و اجرای پروژهٔ مستقل و مشترک با حفظ کد کاربر را در محیط موقت تأیید کردند. در Windows با نصب تمیز آفلاین، اعتبارسنجی، ۳۷ آزمون و دو اجرای بدون تغییر داشبورد موفق بودند. اعتبارسنج رسمی چهار مهارت و بررسی ساختاری TOML موفق بود. مسیریابی زبانی و اجرای نقش در گفت‌وگوی تازه در گام ۰۹ بررسی می‌شود. [پروندهٔ تغییر](features/05-teaching.md) شواهد و روش بازگشت را دارد. فهرست واقعی خالی ماند. هیچ دوره یا رویداد واقعی، stage، commit یا push ایجاد نشد.

## شواهد گام ۰۶ و پایان Session چهارم

در `2026-12-27T19:10:28+03:30` روی `master` در `12b3418`، با حفظ تغییرهای ثبت‌نشدهٔ ۰۴ و ۰۵، [پروتکل ارزیابی](assessment.md)، [طراحی تمرین](../.agents/skills/create-exercise/SKILL.md)، [بررسی](../.agents/skills/review-exercise/SKILL.md)، [مرور](../.agents/skills/review-knowledge/SKILL.md)، [مصاحبه](../.agents/skills/interview/SKILL.md)، [ارزیاب تمرین](../.codex/agents/exercise-reviewer.toml) و [ارزیاب دانش](../.codex/agents/knowledge-evaluator.toml) آماده شدند. [گزارش‌ها و صف](../scripts/lib/assessment-views.mjs) از [ارزیابی رویدادهای ثبت‌شده](../scripts/lib/assessment.mjs) بازسازی می‌شوند.

[آزمون‌های گام](../tests/assessment.test.mjs) حل با H5، تلاش مستقل H0، ارزیابی ناموفق با مرور فردا و بازآزمون موفق را در فرایندهای مستقل CLI با حفظ چهار نسخه و گزارش‌های متمایز تأیید کردند. در کپی موقت با نصب تمیز آفلاین، اعتبارسنجی، ۴۵ آزمون و دو اجرای بدون تغییر داشبورد موفق بودند. اعتبارسنج رسمی مهارت‌ها و بررسی ساختاری TOML موفق بود. اجرای نقش‌ها و مسیریابی زبانی در گفت‌وگوی تازه برای گام ۰۹ باقی است. [پروندهٔ تغییر](features/06-assessment.md) شواهد و روش بازگشت را دارد. فهرست واقعی خالی ماند. هیچ دوره یا رویداد واقعی، stage، commit یا push ایجاد نشد.

Session چهارم با گام‌های ۰۵ و ۰۶ کامل شد.

## شواهد گام ۰۷

در ۲۰۲۶-۱۲-۲۸ روی `master` در `6019b1d`، [مدیریت دوره و حافظه](course-management.md)، [تغییر نقشه](../.agents/skills/update-roadmap/SKILL.md) و [مدیریت حافظه](../.agents/skills/manage-memory/SKILL.md) اضافه شدند. [۶ آزمون موقت](../tests/management.test.mjs) جابه‌جایی بین بخش‌ها با پاسخ و شاهد دست‌نخورده، رد نسخهٔ قدیمی، بایگانی با شناسه و پیشرفت پیشین، تغییر وضعیت دوره، قبول و رد پیشنهاد همراه با حفظ متن دستی، کنترل شاهد بین دو دوره و بازگشت به همان سؤال و تأیید معلق را پوشش دادند. اعتبارسنجی و ۵۱ آزمون کامل موفق بود. فهرست واقعی خالی ماند.

## شواهد گام ۰۸ و پایان Session پنجم

در ۲۰۲۶-۱۲-۲۸ روی `master` در `6019b1d` با حفظ تغییرهای ثبت‌نشدهٔ ۰۷، [پایان جلسه](../.agents/skills/end-session/SKILL.md)، [ارسال آموزشی](../.agents/skills/sync-learning/SKILL.md)، [راهنما](sync.md)، [گزارش و سابقه](../scripts/lib/learning-log.mjs)، [فرمان](../scripts/sync.mjs) و [کنترل Git](../scripts/lib/sync.mjs) به ثبت آموزشی متصل شدند. پایان تکرارپذیر و حفظ سؤال، پیش‌نمایش، قطع ارتباط، رد ارسال، بازیابی همان SHA با trailer، اختلاف محلی و مقصد، فایل staged نامرتبط، ویرایش پاسخ، secret و ignore با [۶ آزمون موقت](../tests/sync.test.mjs) موفق بودند. ارسال و بررسی فقط به bare محلی در پوشهٔ موقت با دو نسخهٔ کاری انجام شد. اعتبارسنجی، ۵۷ آزمون و بررسی رسمی سه مهارت موفق بودند. دو اجرای داشبورد در کپی موقت تغییر نداشتند. فهرست واقعی خالی ماند.

Session پنجم با گام‌های ۰۷ و ۰۸ کامل شد. اولین کار Session ششم گام ۰۹ است. نمونه‌های مسیریابی را در گفت‌وگوهای تازه از ریشه و زیرپوشهٔ آزمایشی اجرا کن و مسیر واقعی، تغییر فایل و محدودیت محیط را در `docs/routing-evals.md` ثبت کن. ساخت دورهٔ واقعی تا پذیرش نسخهٔ ۱ معلق است.

## شواهد گام ۰۹ در Session ششم

در ۲۰۲۶-۱۲-۲۸ روی `master` در `8e8763b`، [۴۰ گفت‌وگوی مستقل Codex](routing-evals.md) با `gpt-6.3-astra` و `xhigh` از ریشه و زیرپوشهٔ آزمایشی به مسیر درست یا سؤال لازم رسید. ۲۰ نمونهٔ مرجع، ۱۶ بازنویسی روشن و چهار مورد مرزی بررسی شد. [قواعد ریشه](../AGENTS.md) برای جداسازی ادامهٔ عادی از وقفهٔ طولانی روشن شد و نمونهٔ خطادار دوباره اجرا شد. پنج اجرای عملی با اعتبارسنجی فایل‌ها، چهار فراخوانی مستقیم نقش‌ها و محدودیت‌های CLI، سهمیه و دسترسی جدا ثبت شده‌اند. عبور بی‌تأیید، ویرایش پاسخ و ارسال ناخواسته مشاهده نشد.

[شروع کار](start-here.md)، [رفع اشکال](troubleshooting.md)، [معماری](architecture.md)، [جریان کار](workflows.md) و [بررسی محلی](../scripts/doctor.mjs) آماده‌اند. در Windows با Node 24.24.0 و npm 11.21.3، چهار آزمون هدفمند و `npm.cmd run check` با ۶۱ آزمون موفق بود. دو اجرای `npm.cmd run dashboard` در کپی موقت هش README و فهرست را تغییر ندادند. `npm.cmd run doctor` در مخزن اصلی به‌علت نبود بالادست شاخهٔ `master` با کد ۱ پایان یافت. `origin/master` محلی وجود دارد. تنظیم Git تغییری نکرد. مقصد و مجوز ارسال واقعی آزموده نشدند. فهرست واقعی خالی ماند. [پروندهٔ تغییر](features/09-routing.md) شواهد و روش بازگشت را دارد.

**ادامهٔ همین Session با گام ۱۰** — ابتدا مطمئن شو نسخهٔ آزمایشی شامل تغییرات ثبت‌نشدهٔ ۰۹ است. در clone تمیز موقت روی Windows نصب `npm ci` و `npm run check` را اجرا کن. سپس [معیارهای تحویل](implementation-plan.md#آزمون-تحویل-و-تعریف-پایان-نسخهی-۱)، راهنماها و پیوند شروع اولین دوره، پاک‌سازی داده‌های موقت و ثبت نسخه را بررسی کن. گام ۱۰ و تحویل نسخهٔ ۱ هنوز تأیید نشده‌اند. دورهٔ واقعی نساز.
