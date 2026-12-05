# آوند | Avand-V3

نسخهٔ سروری سامانهٔ مدیریت پروژه، وظایف و همکاری دفتر معماری پرگار. رابط فارسی و راست‌به‌چپ، تم روشن و تاریک و تقویم شمسی.

این مخزن **هیچ عضو، پروژه، تسک، پیام، پیوست، اطلاعات گوگل‌شیت، پایگاه داده یا دادهٔ نمونهٔ شرکت** ندارد. هنگام اولین اجرا فقط حساب مدیر تعیین‌شده در تنظیمات و پیکربندی پایهٔ تیم‌ها، وضعیت‌ها و قواعد ساخته می‌شود. تاریخچهٔ مخزن نیز از همین نسخهٔ پاک شروع شده است.

## امکانات

- پروژه‌ها، مسئولیت‌ها، Phase / Stage / Doc Type / Task / Sub Task و WBS
- نماهای Kanban، List، Calendar و Gantt؛ رنگ Status بر اساس تیم و پیشرفت
- Mind Map قابل ویرایش، شاخه‌های منحنی، چیدمان خودکار، رنگ و شکل، اتصال‌ها و بازگشت تغییرات
- نظارت کارگاهی و گردش تأیید قابل تنظیم، بازدیدها، زمان واقعی شروع و پایان
- کاربران و نقش‌ها، کارهای شخصی، یادداشت، یادآوری، چت و اعلان
- چت پروژه با مدیریت اعضا، پاسخ، ویرایش، سنجاق، واکنش، پیوست و پیام صوتی؛ ضبط مستقیم صدا در مرورگر نیازمند HTTPS یا localhost است.
- چند مدیر برای گروه‌های SD، CD و DD و گزارش فعالیت بر اساس سطح دسترسی گروه
- تایم‌شیت، درخواست‌های اداری، گزارش امتیاز، فضای مالی و اداری
- اسناد و پیوندها؛ اتصال اختیاری به Google Sheets برای MDR

## معماری

React 19 + TypeScript + Tailwind/Radix در `src/`؛ Node.js HTTP و PostgreSQL در `server/`. منطق دامنه و مجوزها مشترک است و سرور درخواست‌ها را مجدداً اعتبارسنجی می‌کند. وضعیت در PostgreSQL، فایل‌ها در جداول پایگاه داده و تغییرات زنده با SSE نگهداری می‌شوند. ورود با رمز هش‌شدهٔ scrypt و نشست HttpOnly است. نسخهٔ مخزن همیشه به API سرور متصل می‌شود؛ حالت ورود نمایشی حذف شده است.

## Reliability, daily backup and activity logging

- The server checks every minute and creates an encrypted, authenticated portable `.avandbackup` at startup and once per 24 hours since the last success. Failures retry after five minutes. The backup uses a repeatable-read database snapshot and verifies by rereading, decrypting and validating the saved archive before publishing it. The existing CEO-only Backup & Restore screen accepts these files; the legacy format remains accepted.
- `AVAND_BACKUP_DIR` defaults to `<server account home>/Avand-Backups/<database>`, outside the installation. Set a dedicated local disk or service-account-accessible network share. Configure `AVAND_BACKUP_RETENTION_DAYS` (default 30). A successful backup triggers retention of only scheduler-generated files. Exclude this directory from deployment and ensure its ACL allows only the server/service administrator. `AVAND_BACKUP_PASSPHRASE` is recommended; when absent a random key is created in `.backup-key` in the backup directory. Securely escrow that key separately; losing it makes portable archives unrecoverable. Do not copy it to GitHub. `AVAND_BACKUP_SCHEDULE=off` disables scheduling.
- Portable backups contain all application entities, credential hashes, uploaded files, database metadata and structured activity logs; active sessions and host configuration are excluded intentionally. Native PostgreSQL tools are automatically detected at standard installation paths for the server major version. If not detected, configure `AVAND_PG_DUMP` and `AVAND_PG_RESTORE` with absolute official tool paths matching the database major version for full backups (including beyond the 128 MB portable limit). The native custom archive includes every table, is verified via pg_restore decoding and SHA-256, and is **not encrypted by Avand**; restrict the directory and use encrypted storage. Restore native archives only into an isolated empty database with the official PostgreSQL tools, validate the restored data and revoke old sessions before switching the application. Do not upload `.dump` files to the portable restore screen. Database/host credentials and TLS keys should be backed up separately using secure administrator procedures.
- `activity_log` is append-only during ordinary operation; the authoritative state transaction records changed entity fields, actor, related IDs, timestamp and result. Auth and backup operations record separate structured events. Credential-like keys, embedded binary data and large values are redacted or summarized. CEO can browse records in pages of 200 in Admin → AuditLog; existing role-filtered history remains unchanged. CEO-confirmed restoration transfers the source history and records the restore event; the destination history is preserved in the encrypted pre-restore recovery archive rather than exposed to the incoming company. No ordinary user API can edit the audit log. PostgreSQL administrators retain database-level authority. A Docker Compose installation stores scheduled backups in the independent `avandbackups` volume.
- Whiteboard uses LAN-compatible UUIDs, bounded save/state requests, revision reconciliation on failed saves, lightweight scene version comparison, and a loading/error retry boundary. Existing scene data and optimistic concurrency checks remain intact. Unsaved conflicting drafts can be exported before reopening; editing is not live co-editing.

## نصب در Windows CMD

پیش‌نیاز: Node.js 22.12+ (نسخهٔ 24 آزموده شده)، pnpm و PostgreSQL 16+.

```bat
git clone https://github.com/Mr-pixle/Avand-V3.git
cd Avand-V3
corepack enable
pnpm install --frozen-lockfile
copy .env.example .env
notepad .env
```

یک پایگاه داده و کاربر مختص آوند در PostgreSQL بسازید. سپس در `.env`، `DATABASE_URL` و نام/رمز مدیر اولیه را با مقادیر خودتان تنظیم کنید. رمزهای الگو را حتماً جایگزین کنید؛ نام کاربری مدیر باید ۳ تا ۲۴ نویسهٔ انگلیسی کوچک، عدد، نقطه، خط‌تیره یا زیرخط باشد. برای رمز از مقدار یکتا و طولانی استفاده کنید. کاراکترهای خاص رمز در URL اتصال باید URL-encode شوند.

```bat
pnpm run build
pnpm test
pnpm start
```

یا پس از ساخت:

```bat
node --env-file=.env server-dist/main.mjs
```

آدرس پیش‌فرض `http://localhost:8082` است. برای شبکه `HOST=0.0.0.0` تنظیم شده؛ سایر دستگاه‌ها آدرس `http://IP-OF-SERVER:8082` را باز می‌کنند. در فایروال تنها پورت برنامه را برای شبکهٔ موردنظر مجاز کنید؛ PostgreSQL لازم نیست در شبکه عمومی باز باشد. با Ctrl+C سرور متوقف می‌شود؛ اجرای دوباره اطلاعات پایگاه داده را پاک نمی‌کند.

## Docker Compose

Docker Engine/Desktop و Compose موردنیازند. `.env.example` را به `.env` کپی و مقادیر رمزها را تنظیم کنید. Compose از `POSTGRES_PASSWORD` برای دیتابیس استفاده می‌کند؛ در این روش از رمز URL-safe استفاده کنید.

```bat
docker compose up -d --build
docker compose logs -f app
docker compose stop
docker compose start
```

داده‌ها در volume پایدار `pgdata` باقی می‌مانند. **`docker compose down -v` داده‌ها را حذف می‌کند؛ برای توقف عادی استفاده نکنید.** اتصال گوگل برای راه‌اندازی لازم نیست. Dockerfile ارائه شده است؛ آزمون اجرایی Docker در محیط توسعه انجام نشده است.

## تنظیمات

| متغیر | کاربرد |
|---|---|
| `DATABASE_URL` | اتصال PostgreSQL در اجرای مستقیم |
| `HOST`, `PORT` | رابط شبکه و پورت؛ پیش‌فرض نمونه 0.0.0.0:8082 |
| `TARAZ_ADMIN_USERNAME/PASSWORD/NAME` | فقط ساخت مدیر در پایگاه دادهٔ خالی؛ تغییر بعدی این مقادیر رمز موجود را عوض نمی‌کند |
| `TARAZ_COOKIE_SECURE` | روی HTTPS برابر 1؛ برای HTTP شبکهٔ محلی 0 |
| `TARAZ_SYNC_SCHEDULE` | پیش‌فرض off؛ پس از تنظیم اتصال گوگل می‌توان on کرد |
| `GOOGLE_SERVICE_ACCOUNT_FILE` | مسیر مطلق فایل محرمانهٔ service account؛ هرگز در Git قرار ندهید |
| `TARAZ_SYNC_EVERY_HOURS`, `TARAZ_SYNC_HOURS` | دوره و بازهٔ زمانی Sync |
| `TARAZ_WRITEBACK_DELAY_SEC` | تأخیر ثبت تغییرات در Sheets |
| `TARAZ_STATIC_DIR` | اختیاری؛ پیش‌فرض web-dist کنار server-dist |

شناسه‌های `TARAZ_*` برای سازگاری حفظ شده‌اند. `TARAZ_SEED=demo` در این توزیع غیرفعال است.

## بهره‌برداری و پشتیبان

برای اینترنت از reverse proxy با HTTPS استفاده کنید و `TARAZ_COOKIE_SECURE=1` بگذارید. پراکسی باید اتصال SSE را بدون buffering عبور دهد. endpoint سلامت `/api/health` است. برای اجرای دائمی، فرآیند Node را زیر سرویس Windows یا سرویس مدیر فرآیند سیستم‌عامل اجرا کنید.

### پشتیبان‌گیری و بازیابی از رابط آوند

با حساب CEO وارد شوید و از `Administration → Settings → Backup & Restore` (یا `Settings`) استفاده کنید. رمز فعلی حساب و یک عبارت عبور مستقل (حداقل ۱۲ نویسه) وارد کنید تا فایل رمزگذاری‌شده `.avandbackup` دانلود شود. فایل شامل داده‌های شرکت، تنظیمات داخلی، هش رمز حساب‌ها، تاریخچه و فایل‌های پیوست است؛ نشست‌های ورود، `.env`، رمز PostgreSQL و کلید اتصال گوگل منتقل نمی‌شوند.

برای انتقال به سرور دیگر ابتدا نسخهٔ سازگار آوند را راه‌اندازی کنید. از مقصد پشتیبان جداگانه بگیرید؛ سپس در همان بخش فایل و عبارت عبور آن را وارد کرده، `Validate and preview` را بزنید و تعداد رکوردها را بررسی کنید. یک عبارت عبور جدا برای نسخهٔ بازیابی مقصد تعیین کنید و با نوشتن `RESTORE` جایگزینی کامل را تأیید کنید. در صورت خطا تراکنش برگشت داده می‌شود. بعد از موفقیت، همهٔ کاربران باید با حساب و رمز نسخهٔ بازیابی‌شده وارد شوند. آخرین پشتیبان خودکار مقصد از `Download recovery copy` قابل دریافت است. هنگام انتقال شرکت به سرور جدید، نسخهٔ قدیمی را متوقف کنید و پیش از ادامهٔ اتصال MDR تنظیمات مقصد را بررسی کنید. عبارت‌های عبور را جدا از فایل‌ها نگه دارید؛ بدون آن‌ها بازیابی ممکن نیست. سقف فایل انتقال داخلی ۱۲۸ مگابایت است.

### پشتیبان مستقیم PostgreSQL

```bat
pg_dump -Fc -h localhost -U avand -d avand -f avand-backup.dump
pg_restore -h localhost -U avand -d avand_restore avand-backup.dump
```

پشتیبان شامل پیوست‌ها نیز هست. ابتدا بازگردانی را روی یک پایگاه جدا آزمایش کنید. پیش از ارتقا پشتیبان بگیرید؛ نسخهٔ قبلی برنامه و پشتیبان سازگار را برای بازگشت نگه دارید. هیچ فایل `.env`، کلید، خروجی دیتابیس یا CSV/XLSX سازمانی را commit نکنید.

## توسعه و آزمون

برای توسعهٔ رابط، سرور Node و PostgreSQL را مطابق راهنمای نصب اجرا کنید و در پنجرهٔ دیگری `pnpm dev` بزنید. Vite درخواست‌های `/api` از جمله ورود و رویدادهای زنده را به پورت `PORT` سرور در `.env` می‌فرستد (در فایل نمونه 8082). اگر سرور آدرس دیگری دارد، `AVAND_DEV_API_TARGET` را در محیط توسعه روی آدرس کامل آن تنظیم کنید.

`pnpm run check` بررسی TypeScript، `pnpm run build` ساخت فرانت و سرور، `pnpm test` آزمون شروع خالی است. `src/lib/brand.ts` رنگ‌های تیم و پیشرفت را متمرکز می‌کند؛ `src/index.css` رنگ تم و یادداشت‌ها را نگهداری می‌کند. تغییرات رفتار مشترک را در دامنه و کنترل مجوز سمت سرور هماهنگ کنید.

مجوز متن‌باز تعیین نشده است؛ انتشار یا واگذاری حقوق کد نیازمند تصمیم مالک پروژه است.
