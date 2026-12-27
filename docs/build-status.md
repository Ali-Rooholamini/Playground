# وضعیت ساخت Playground

[قرارداد اجرا](implementation-plan.md) · [شروع](start-here.md)

| گام | وضعیت | فرمان | نتیجه | مانع | اقدام بعدی |
|---|---|---|---|---|---|
| 00 پایه | verified | git branch -avv، git remote get-url origin، git ls-files، npm ci، npm test | نصب موفق، ۲ از ۲ آزمون موفق | ندارد | 01 |
| 01 توسعه | verified | `npm.cmd ci --cache .playground/npm`، `node --test tests/target.test.mjs`، `npm.cmd test`، `npm.cmd run target -- <path>` | ۴ از ۴ هدفمند و ۶ از ۶ کل، [تفکیک مسیر و تحویل تغییر](features/01-target.md) موفق | ندارد | 02 داده |
| 02 داده | verified | `node --test tests/data.test.mjs`، `npm.cmd run dashboard`، `npm.cmd run validate`، `npm.cmd run check` | ۹ از ۹ هدفمند و ۱۵ از ۱۵ کل، [قراردادها و نماها](features/02-data.md) موفق | ندارد | 03 ساخت دوره |
| 03 ساخت دوره | verified | `node --test tests/create-course.test.mjs`، `npm.cmd run check`، فرمان‌های `course:*` در کپی موقت | ۶ از ۶ هدفمند و ۲۱ از ۲۱ کل، [نصب دو نوع و کنترل نسخه](features/03-create-course.md) موفق | ندارد | 04 تداوم |
| 04 تداوم | pending | — | اجرا نشده | — | پس از 03 طبق جدول پذیرش |
| 05 آموزش | pending | — | اجرا نشده | — | پس از 04 طبق جدول پذیرش |
| 06 ارزیابی | pending | — | اجرا نشده | — | پس از 05 طبق جدول پذیرش |
| 07 تغییر دوره | pending | — | اجرا نشده | — | پس از 06 طبق جدول پذیرش |
| 08 Git | pending | — | اجرا نشده | — | پس از 07 طبق جدول پذیرش |
| 09 ارزیابی مسیریابی | pending | — | اجرا نشده | — | پس از 08 طبق جدول پذیرش |
| 10 تحویل | pending | — | اجرا نشده | — | پس از 09 طبق جدول پذیرش |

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
