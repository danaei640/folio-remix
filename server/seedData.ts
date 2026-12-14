import crypto from "crypto";
import fs from "fs";
import path from "path";
import { db, ensureTeamSettingsSeeded } from "./db";
import { hashPassword, logAudit } from "./auth";
import type { PlateBlock } from "../src/types/folio";

export function ensureSystemDefaults() {
  ensureTeamSettingsSeeded();

  const now = new Date().toISOString();

  // 1. Ensure Dynamic Field Definitions (Persian canonical metadata fields)
  const insertField = db.prepare(`
    INSERT OR IGNORE INTO field_definitions (id, name, label, type, is_default, is_required, options, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const fieldSubtitleId = 'fld-subtitle';
  const fieldTypeId = 'fld-type';
  const fieldSubSubtitleId = 'fld-sub-subtitle';
  const fieldAbstractId = 'fld-abstract';
  const fieldResourcesId = 'fld-resources';
  const fieldDescId = 'fld-description';
  const fieldReadingTimeId = 'fld-reading-time';
  const fieldIssueDateId = 'fld-issue-date';
  const fieldEditionNumberId = 'fld-edition-number';

  insertField.run(fieldSubtitleId, 'subtitle', 'زیرعنوان', 'STRING', 1, 1, null, now);
  insertField.run(
    fieldTypeId,
    'type',
    'قالب اثر',
    'KEYWORD',
    1,
    1,
    JSON.stringify(['رساله پژوهشی', 'جستار تحلیلی', 'یادداشت میدانی', 'مطالعه آرشیوی', 'سندپژوهی', 'ترجمه و تصحیح']),
    now
  );
  insertField.run(fieldSubSubtitleId, 'subSubtitle', 'زیرعنوان فرعی (اختیاری)', 'STRING', 1, 0, null, now);
  insertField.run(fieldAbstractId, 'abstract', 'چکیده پژوهش', 'STRING', 1, 1, null, now);
  insertField.run(fieldResourcesId, 'resources', 'منابع و ارجاعات (اختیاری)', 'STRING', 1, 0, null, now);
  insertField.run(fieldDescId, 'description', 'توضیحات تکمیلی', 'STRING', 1, 0, null, now);
  insertField.run(fieldReadingTimeId, 'readingTime', 'زمان مطالعه (دقیقه)', 'NUMBER', 0, 0, null, now);
  insertField.run(fieldIssueDateId, 'issueDate', 'تاریخ انتشار', 'DATE', 0, 0, null, now);
  insertField.run(fieldEditionNumberId, 'issueNumber', 'شماره نشریه', 'NUMBER', 0, 0, null, now);

  // 2. Ensure primary Admin User exists (only 1 admin, no mock editors in fresh mode)
  const adminRow = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get();
  if (!adminRow) {
    const adminId = 'usr-admin-01';
    const insertUser = db.prepare(`
      INSERT INTO users (id, username, display_name, password_hash, role, is_active, created_at)
      VALUES (?, ?, ?, ?, 'ADMIN', 1, ?)
    `);
    insertUser.run(
      adminId,
      'admin',
      'آرشام میرزایی (سردبیر ارشد)',
      hashPassword(process.env.FOLIO_ADMIN_PASSWORD || 'admin123'),
      now
    );
    logAudit(adminId, 'admin', 'SYSTEM_BOOTSTRAP', 'راه‌اندازی اولیه سامانه فولیو و ایجاد حساب مدیر ارشد');
  }

  ensureCanonicalPostMetadata();
}

export interface SeedHooks {
  onAfterSeed?: () => void;
}

export function seedMockData(force = false, hooks?: SeedHooks) {
  ensureSystemDefaults();

  const releasedCount = (
    db.prepare("SELECT COUNT(*) as c FROM posts WHERE status = 'RELEASED'").get() as { c: number }
  ).c;
  if (!force && releasedCount > 0) return;

  const now = new Date().toISOString();

  const adminRow = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get() as
    | { id: string }
    | undefined;
  const adminId = adminRow?.id || 'usr-admin-01';

  // 1. Seed Mock Editor Users (elena & darius)
  const editorElenaId = 'usr-editor-02';
  const editorDariusId = 'usr-editor-03';

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `);
  insertUser.run(editorElenaId, 'elena', 'سهراب اخوان (پژوهشگر هنر و معماری)', hashPassword('editor123'), 'EDITOR', now);
  insertUser.run(editorDariusId, 'darius', 'پروانه رضوانی (متخصص نسخ خطی)', hashPassword('editor123'), 'EDITOR', now);

  logAudit(editorElenaId, 'elena', 'SYSTEM_SEED', 'ایجاد حساب‌های اولیه اعضای هیئت تحریریه در پایگاه داده');

  // 2. Seed Tags
  const insertTag = db.prepare(`
    INSERT OR IGNORE INTO tags (id, name, slug, color, created_at) VALUES (?, ?, ?, ?, ?)
  `);
  insertTag.run('tag-1', 'رساله پژوهشی', 'رساله-پژوهشی', '#1E40AF', now);
  insertTag.run('tag-2', 'سفال و سرامیک', 'سفال-و-سرامیک', '#1E40AF', now);
  insertTag.run('tag-3', 'مخزن اسناد ابسیدین', 'مخزن-اسناد-ابسیدین', '#1E40AF', now);
  insertTag.run('tag-4', 'معماری و هندسه', 'معماری-و-هندسه', '#1E40AF', now);
  insertTag.run('tag-5', 'کتاب‌آرایی و تذهیب', 'کتاب‌آرایی-و-تذهیب', '#1E40AF', now);
  insertTag.run('tag-6', 'یادداشت میدانی', 'یادداشت-میدانی', '#1E40AF', now);
  insertTag.run('tag-7', 'مطالعه آرشیوی', 'مطالعه-آرشیوی', '#1E40AF', now);

  // 4. Register Generated Editorial Assets in MinIO Storage Table with Real SHA-256 Deduplication
  const seedAssets = [
    {
      id: 'ast-arch-01',
      file: '/src/assets/images/persian_blue_archival_dome_1794840012968.jpg',
      name: 'گنبد-کاشی-لاجوردی-و-نور.jpg',
      caption: 'تصویر ۱ — هندسه کاشی‌کاری لاجوردی و توازن نور در معماری کلاسیک ایرانی.',
    },
    {
      id: 'ast-cer-02',
      file: '/src/assets/images/persian_cobalt_ceramics_studio_1794840013944.jpg',
      name: 'سفالینه‌های-لعاب-لاجوردی.jpg',
      caption: 'تصویر ۲ — ظروف سفالین لعاب‌دار لاجوردی و خمره‌های دست‌ساز سنتی بر روی میز کارگاه.',
    },
    {
      id: 'ast-bot-03',
      file: '/src/assets/images/lapis_lazuli_manuscript_folio_1794840017369.jpg',
      name: 'نسخه-خطی-لاجورد-و-طلا.jpg',
      caption: 'تصویر ۳ — صفحه‌آرایی نسخه خطی با مرکب لاجورد بدخشان و تذهیب طلایی بر کاغذ دست‌ساز سمرقندی.',
    },
    {
      id: 'ast-lib-04',
      file: '/src/assets/images/cool_editorial_library_archive_1794840018426.jpg',
      name: 'تالار-مطالعه-و-آرشیو.jpg',
      caption: 'تصویر ۴ — فضای آرام تالار مطالعه و آرشیو نسخه‌های پژوهشی با نورپردازی متوازن.',
    },
    {
      id: 'ast-int-05',
      file: '/src/assets/images/editorial_minimalist_interior_1794299351804.jpg',
      name: 'خلوت-پژوهش-تحریریه.jpg',
      caption: 'تصویر ۵ — میز پژوهش و مطالعه عمیق در فضای تحریریه با ترکیب نور سرد و روشنایی کهربایی.',
    },
  ];

  const insertAsset = db.prepare(`
    INSERT OR IGNORE INTO media_assets (id, sha256_hash, original_name, mime_type, size_bytes, storage_key, public_url, uploaded_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of seedAssets) {
    const absPath = path.join(process.cwd(), item.file.replace(/^\//, ''));
    let buf: Buffer;
    if (fs.existsSync(absPath)) {
      buf = fs.readFileSync(absPath);
    } else {
      buf = Buffer.from(item.file);
    }
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const storageKey = `folio-media-vault/${sha256.slice(0, 16)}-${item.name}`;
    insertAsset.run(
      item.id,
      sha256,
      item.name,
      'image/jpeg',
      buf.byteLength,
      storageKey,
      item.file,
      'admin',
      now
    );
  }

  // 5. Seed Posts with Rich Persian Art & History Blocks, Media Groups, WikiLinks, Callouts, Math & Mermaid
  const post1Blocks = [
    {
      id: 'blk-101',
      type: 'paragraph',
      content:
        'در سنت معماری اصیل کویر مرکزی ایران، نور و سایه هرگز اموری تصادفی نبوده‌اند. معماران کهن با تراش حجم‌ها، چرخش ایوان‌ها و هندسه مقرنس، سایه را به ماده‌ای بنیادین بدل می‌ساختند—ماده‌ای که گذر تدریجی زمان خورشیدی را بر سطح آجرهای ختایی و سنگ‌های تیشه‌ای روایت می‌کند.',
      direction: 'RTL',
      justify: true,
    },
    {
      id: 'blk-102',
      type: 'callout',
      calloutVariant: 'note',
      calloutTitle: 'اصالت مخزن اسناد',
      content:
        'این جستار از پوشه مخزن ابسیدین `۰۱-معماری-سکوت/` استخراج شده و ۵ عکس میدانی پیوسته در شبکه نگارخانه زیر به نمایش درآمده‌اند. ارجاعات پیوندی مانند [[کیمیای سفال و سرامیک زرین‌فام نیشابور و کاشان]] و [[شاهنامه‌نگاری مکتب هرات و بایسنقری: رنگدانه‌ها و کتاب‌آرایی]] را دنبال کنید.',
      direction: 'RTL',
    },
    {
      id: 'blk-103',
      type: 'h2',
      content: '۰۱. گزارش تصویری و لوح‌های پیوسته میدانی (نگارخانه پنج‌گانه)',
      direction: 'RTL',
    },
    {
      id: 'blk-104',
      type: 'media-group',
      content: '۵ پیوست چندرسانه‌ای',
      mediaItems: seedAssets.map((a) => ({
        id: `mitem-${a.id}`,
        mediaAssetId: a.id,
        url: a.file,
        caption: a.caption,
        alt: a.name,
        originalName: a.name,
        mimeType: 'image/jpeg',
      })),
    },
    {
      id: 'blk-105',
      type: 'h2',
      content: '۰۲. آکوستیک، بازتاب صدا و تخلخل مصالح بومی',
      direction: 'RTL',
    },
    {
      id: 'blk-106',
      type: 'paragraph',
      content:
        'هنگامی که آجر قزاقی سنتی با ملات گچ نیم‌کوب و اندود کاه‌گل همراه می‌شود، زمان طنین آکوستیک در فضاهای گنبددار به آرامشی شگرف می‌رسد. با بهره‌گیری از رابطه سابین (Sabine)، آستانه جذب صوت در ایوان‌ها و حیاط‌های مرکزی قابل محاسبه است:',
      direction: 'RTL',
      justify: true,
    },
    {
      id: 'blk-107',
      type: 'math',
      content: 'RT_{60} = \\frac{0.161 \\cdot V}{\\sum_{i=1}^{n} S_i \\alpha_i} \\approx 0.48\\text{ ثانیه}',
    },
    {
      id: 'blk-108',
      type: 'table',
      content: '',
      tableRows: [
        ['پوشش سطح و مصالح', 'خاستگاه / کارگاه بومی', 'ضریب جذب صوت (۵۰۰ هرتز)', 'میزان بازتاب نور (Luminance)'],
        ['آجر ختایی سنتی دست‌ساز', 'کوره‌های دوشان‌تپه و یزد', '۰.۰۴', '۶۲٪ (اخرایی ملایم)'],
        ['اندود کاه‌گل نرم صاف‌شده', 'کارگاه‌های نایین و میبد', '۰.۳۸', '۵۴٪ (کاهی طبیعی)'],
        ['چوب چنار کهنسال اشباع', 'درودگری‌های سنتی اصفهان', '۰.۱۹', '۴۶٪ (عسلی گرم)'],
        ['گچبری دندان‌موشی و مقرنس', 'هنرمندان نطنز و ری', '۰.۱۱', '۷۸٪ (سفید شیری)'],
      ],
    },
    {
      id: 'blk-109',
      type: 'blockquote',
      content:
        '«معماری در جایی آغاز می‌شود که دو عنصر ساختمانی بدون هیچ تظاهر اضافی به هم می‌پیوندند و نور خورشید صداقت بافتار آنها را آشکار می‌سازد.»',
      direction: 'RTL',
    },
    {
      id: 'blk-110',
      type: 'mermaid',
      content:
        'graph LR\n  A[پوشه مخزن ابسیدین] -->|هش SHA-256| B(حذف داده‌های تکراری MinIO)\n  B --> C{آیا رسانه‌ها متوالی‌اند؟}\n  C -->|بله: ۲ یا بیشتر| D[نگارخانه مشبک ۴بخشی + لایت‌باکس]\n  C -->|تک‌تصویر| E[بخش تصویر تراز شده]',
    },
  ];

  const post2Blocks = [
    {
      id: 'blk-201',
      type: 'paragraph',
      content:
        'پیش از آنکه کیمیای لعاب زرین‌فام در کوره احیا بازتاب رنگین‌کمانی به خود بگیرد، گِل ورزداده رسوب رودخانه‌ای حافظه کانی‌های کهن را در خود نگه می‌دارد. در کارگاه‌های سنتی کاشان و سفالینه‌های سده چهارم نیشابور، چرخ سفالگری و کتیبه‌نگاری‌های پیرامون لبه ظروف با نظم کوفی، هویتی قدسی و متین خلق می‌کردند.',
      direction: 'RTL',
      justify: true,
    },
    {
      id: 'blk-202',
      type: 'media',
      content: seedAssets[1].caption,
      mediaUrl: seedAssets[1].file,
      mediaCaption: seedAssets[1].caption,
      mediaAlt: seedAssets[1].name,
      mediaAssetId: seedAssets[1].id,
      mediaWidth: 85,
      mediaAlign: 'center',
    },
    {
      id: 'blk-203',
      type: 'callout',
      calloutVariant: 'tip',
      calloutTitle: 'ارجاع درون‌متنی آرشیو',
      content:
        'دمای پخت کوره و ترکیب اکسید مس و نقره در این لعاب‌ها را با تخلخل سنگ در [[معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی]] و ساخت کاغذ در [[شاهنامه‌نگاری مکتب هرات و بایسنقری: رنگدانه‌ها و کتاب‌آرایی]] مقایسه کنید.',
      direction: 'RTL',
    },
    {
      id: 'blk-204',
      type: 'h2',
      content: 'اتمسفر کوره و یادداشت‌های فرایند کاهش اکسیژن (Reduction Firing)',
      direction: 'RTL',
    },
    {
      id: 'blk-205',
      type: 'ul',
      content: '',
      listItems: [
        { text: 'الک کردن گِل رس سرخ رودخانه‌ای از توری ۶۰ مِش فسفر برنز', checked: true },
        { text: 'پخت بیسکویت اولیه در دمای ۹۶۰ درجه سانتیگراد طی ۱۴ ساعت با کشش طبیعی هوا', checked: true },
        { text: 'پوشش لعاب قلع و اکسید نقره و اعمال شوک دودزا در کوره احیا', checked: false },
      ],
    },
  ];

  const post3Blocks = [
    {
      id: 'blk-301',
      type: 'paragraph',
      content:
        'برای سده‌های متمادی، کارگاه‌های کتاب‌آرایی هرات و تبریز با تکیه بر کاغذهای دست‌ساز سمرقندی و رنگدانه‌های طبیعی کانی‌ها نظیر لاجورد بدخشان، شنگرف و زر ناب، آثاری بی‌بدیل خلق نمودند. شیوه‌های آهارمهره کردن با نشاسته و سفیده تخم‌مرغ سبب می‌شد تا قلم موی موی گربه مویان بدون کوچک‌ترین لرزش بر صفحه جاری شود.',
      direction: 'RTL',
      justify: true,
    },
    {
      id: 'blk-302',
      type: 'media-group',
      content: '۳ پیوست تصویری',
      mediaItems: [seedAssets[2], seedAssets[3], seedAssets[4]].map((a) => ({
        id: `mitem-p3-${a.id}`,
        mediaAssetId: a.id,
        url: a.file,
        caption: a.caption,
        alt: a.name,
        originalName: a.name,
        mimeType: 'image/jpeg',
      })),
    },
    {
      id: 'blk-303',
      type: 'h2',
      content: 'شناسنامه نسخه‌شناسی و نگهداری اسناد آرشیوی',
      direction: 'RTL',
    },
    {
      id: 'blk-304',
      type: 'paragraph',
      content:
        'در مکتب هرات به هدایت کمال‌الدین بهزاد، ترکیب‌بندی فضایی از سطوح هندسی دقیق پیروی می‌کند که چشم بیننده را در مداری حلزونی میان پیکره‌ها و کتیبه‌های نستعلیق به حرکت درمی‌آورد. تناسب حاشیه‌ها و تعادل میان فضای منفی و زرنگاری، آرامش بصری کم‌نظیری ایجاد می‌کند.',
      direction: 'RTL',
      justify: true,
    },
    {
      id: 'blk-305',
      type: 'paragraph',
      content:
        'خوانندگان می‌توانند جهت نوشتار را از نوار بالایی متن بین راست‌به‌چپ و چپ‌به‌راست تغییر داده یا تراز متن پاراگراف‌ها را تنظیم کنند.',
      direction: 'RTL',
    },
  ];

  const post4Blocks = [
    {
      id: 'blk-401',
      type: 'paragraph',
      content:
        'این پیش‌نویس به واکاوی نحوه تولید الگوهای شبه‌بلوری (Quasicrystal) در گره‌چینی‌های سده پانزدهم مقبره درب امام اصفهان می‌پردازد؛ الگوهایی که پانصد سال پیش از کشف ریاضی پنروز (Penrose tiling) در غرب، توسط معماران و هندسه‌دانان ایرانی ترسیم شده بودند. برای مقایسه صوتی و نوری ر.ک به [[معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی]].',
      direction: 'RTL',
      justify: false,
    },
    {
      id: 'blk-402',
      type: 'media',
      content: seedAssets[4].caption,
      mediaUrl: seedAssets[4].file,
      mediaCaption: seedAssets[4].caption,
      mediaAlt: seedAssets[4].name,
      mediaAssetId: seedAssets[4].id,
      mediaWidth: 100,
      mediaAlign: 'center',
    },
  ];

  const insertPost = db.prepare(`
    INSERT OR IGNORE INTO posts (
      id, slug, title, cover_image, status, direction, justify_paragraphs,
      content_blocks, raw_markdown, obsidian_folder, author_id, created_at, updated_at, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertPost.run(
    'post-architecture-silence',
    'معماری-سکوت-هندسه-نور-سایه-مقرنس',
    'معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی',
    seedAssets[0].file,
    'RELEASED',
    'RTL',
    1,
    JSON.stringify(post1Blocks),
    '# معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی\n\nوارد شده از پوشه ابسیدین `۰۱-معماری-سکوت`.',
    '۰۱-معماری-سکوت',
    adminId,
    '2026-10-18T10:00:00.000Z',
    '2026-11-08T14:30:00.000Z',
    '2026-10-20T09:00:00.000Z'
  );

  insertPost.run(
    'post-tactile-clay',
    'کیمیای-سفال-و-سرامیک-زرین‌فام-نیشابور-کاشان',
    'کیمیای سفال و سرامیک زرین‌فام نیشابور و کاشان',
    seedAssets[1].file,
    'RELEASED',
    'RTL',
    1,
    JSON.stringify(post2Blocks),
    '# کیمیای سفال و سرامیک زرین‌فام نیشابور و کاشان\n\nوارد شده از پوشه ابسیدین `۰۲-سفال-و-لعاب`.',
    '۰۲-سفال-و-لعاب',
    editorElenaId,
    '2026-10-25T11:20:00.000Z',
    '2026-11-09T08:15:00.000Z',
    '2026-10-28T09:00:00.000Z'
  );

  insertPost.run(
    'post-botanical-herbarium',
    'شاهنامه‌نگاری-مکتب-هرات-بایسنقری-رنگدانه‌ها',
    'شاهنامه‌نگاری مکتب هرات و بایسنقری: رنگدانه‌ها و کتاب‌آرایی',
    seedAssets[2].file,
    'RELEASED',
    'RTL',
    1,
    JSON.stringify(post3Blocks),
    '# شاهنامه‌نگاری مکتب هرات و بایسنقری: رنگدانه‌ها و کتاب‌آرایی\n\nوارد شده از پوشه ابسیدین `۰۳-نگارگری-و-نسخ-خطی`.',
    '۰۳-نگارگری-و-نسخ-خطی',
    editorDariusId,
    '2026-11-01T15:00:00.000Z',
    '2026-11-09T18:45:00.000Z',
    '2026-11-03T12:00:00.000Z'
  );

  insertPost.run(
    'post-kyoto-alcove-draft',
    'هندسه-نقوش-اسلیمی-گره‌چینی-ریاضیات-عرفان',
    'هندسه نقوش اسلیمی و گره‌چینی: پیوند ریاضیات و عرفان در هنر ایرانی',
    seedAssets[4].file,
    'DRAFT',
    'RTL',
    0,
    JSON.stringify(post4Blocks),
    '# هندسه نقوش اسلیمی و گره‌چینی: پیوند ریاضیات و عرفان در هنر ایرانی\n\nپیش‌نویس در دست تحریریه.',
    '۰۴-پیش‌نویس-هندسه-مقدس',
    editorElenaId,
    '2026-11-09T20:00:00.000Z',
    now,
    null
  );

  // 7. Seed Post Media Links
  const insertLink = db.prepare(`
    INSERT OR IGNORE INTO post_media_links (id, post_id, media_asset_id, usage_context, caption)
    VALUES (?, ?, ?, ?, ?)
  `);
  seedAssets.forEach((a, idx) => {
    insertLink.run(`lnk-p1-${idx}`, 'post-architecture-silence', a.id, idx === 0 ? 'cover & media-group' : 'media-group', a.caption);
  });
  insertLink.run('lnk-p2-1', 'post-tactile-clay', seedAssets[1].id, 'cover & inline-figure', seedAssets[1].caption);
  insertLink.run('lnk-p3-1', 'post-botanical-herbarium', seedAssets[2].id, 'cover & media-group', seedAssets[2].caption);
  insertLink.run('lnk-p3-2', 'post-botanical-herbarium', seedAssets[3].id, 'media-group', seedAssets[3].caption);
  insertLink.run('lnk-p3-3', 'post-botanical-herbarium', seedAssets[4].id, 'media-group', seedAssets[4].caption);
  insertLink.run('lnk-p4-1', 'post-kyoto-alcove-draft', seedAssets[4].id, 'cover & inline-figure', seedAssets[4].caption);

  // 8. Seed Post Tags
  const insertPostTag = db.prepare(`INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)`);
  insertPostTag.run('post-architecture-silence', 'tag-1');
  insertPostTag.run('post-architecture-silence', 'tag-3');
  insertPostTag.run('post-architecture-silence', 'tag-4');
  insertPostTag.run('post-tactile-clay', 'tag-2');
  insertPostTag.run('post-botanical-herbarium', 'tag-1');
  insertPostTag.run('post-botanical-herbarium', 'tag-5');
  insertPostTag.run('post-kyoto-alcove-draft', 'tag-3');
  insertPostTag.run('post-kyoto-alcove-draft', 'tag-4');

  // 9. Seed active editor lock on the draft post
  const lockExpires = new Date(Date.now() + 1000 * 60 * 15).toISOString();
  db.prepare(`
    INSERT OR REPLACE INTO document_locks (post_id, user_id, username, display_name, acquired_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'post-kyoto-alcove-draft',
    editorElenaId,
    'elena',
    'سهراب اخوان',
    now,
    lockExpires
  );

  ensureCanonicalPostMetadata();
  seedVisitorAnalyticsIfNeeded();
  hooks?.onAfterSeed?.();
  logAudit('usr-admin-01', 'admin', 'SYSTEM_MOCK_SEEDED', 'بارگذاری موفق داده‌های آزمایشی و نمونه برای محیط توسعه');
}

/**
 * Idempotent schema & metadata migration that ensures existing SQLite databases have
 * the canonical post metadata fields (subtitle, type, subSubtitle, abstract, resources)
 * and populates them on seeded posts.
 */
function ensureCanonicalPostMetadata() {
  const now = new Date().toISOString();
  const canonicalFields: {
    id: string;
    name: string;
    label: string;
    type: 'STRING' | 'NUMBER' | 'DATE' | 'KEYWORD';
    isDefault: number;
    isRequired: number;
    options: string[] | null;
  }[] = [
    {
      id: 'fld-subtitle',
      name: 'subtitle',
      label: 'زیرعنوان',
      type: 'STRING',
      isDefault: 1,
      isRequired: 1,
      options: null,
    },
    {
      id: 'fld-type',
      name: 'type',
      label: 'قالب اثر',
      type: 'KEYWORD',
      isDefault: 1,
      isRequired: 1,
      options: ['رساله پژوهشی', 'جستار تحلیلی', 'یادداشت میدانی', 'مطالعه آرشیوی', 'سندپژوهی', 'ترجمه و تصحیح'],
    },
    {
      id: 'fld-sub-subtitle',
      name: 'subSubtitle',
      label: 'زیرعنوان فرعی (اختیاری)',
      type: 'STRING',
      isDefault: 1,
      isRequired: 0,
      options: null,
    },
    {
      id: 'fld-abstract',
      name: 'abstract',
      label: 'چکیده پژوهش',
      type: 'STRING',
      isDefault: 1,
      isRequired: 1,
      options: null,
    },
    {
      id: 'fld-resources',
      name: 'resources',
      label: 'منابع و ارجاعات (اختیاری)',
      type: 'STRING',
      isDefault: 1,
      isRequired: 0,
      options: null,
    },
    {
      id: 'fld-description',
      name: 'description',
      label: 'توضیحات تکمیلی',
      type: 'STRING',
      isDefault: 1,
      isRequired: 0,
      options: null,
    },
  ];

  const fieldIdMap: Record<string, string> = {};
  for (const cf of canonicalFields) {
    const existing = db
      .prepare('SELECT id FROM field_definitions WHERE LOWER(name) = LOWER(?)')
      .get(cf.name) as { id: string } | undefined;
    if (existing) {
      fieldIdMap[cf.name] = existing.id;
      db.prepare(
        `UPDATE field_definitions SET label = ?, type = ?, is_default = ?, is_required = ?, options = COALESCE(?, options) WHERE id = ?`
      ).run(
        cf.label,
        cf.type,
        cf.isDefault,
        cf.isRequired,
        cf.options ? JSON.stringify(cf.options) : null,
        existing.id
      );
    } else {
      db.prepare(
        `INSERT INTO field_definitions (id, name, label, type, is_default, is_required, options, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        cf.id,
        cf.name,
        cf.label,
        cf.type,
        cf.isDefault,
        cf.isRequired,
        cf.options ? JSON.stringify(cf.options) : null,
        now
      );
      fieldIdMap[cf.name] = cf.id;
    }
  }

  // Remove deprecated "discipline" field definition if present in existing SQLite DB
  db.prepare(`DELETE FROM field_definitions WHERE LOWER(name) = 'discipline'`).run();

  // Migrate existing posts cover_image, inline media blocks, media_assets, and tag colors to Cool Persian Blue theme
  const imageMigrationMap: Record<string, string> = {
    '/src/assets/images/editorial_archival_architecture_1794299346633.jpg':
      '/src/assets/images/persian_blue_archival_dome_1794840012968.jpg',
    '/src/assets/images/editorial_ceramic_studio_1794299348172.jpg':
      '/src/assets/images/persian_cobalt_ceramics_studio_1794840013944.jpg',
    '/src/assets/images/editorial_botanical_herbarium_1794299349663.jpg':
      '/src/assets/images/lapis_lazuli_manuscript_folio_1794840017369.jpg',
    '/src/assets/images/editorial_library_monograph_1794299350507.jpg':
      '/src/assets/images/cool_editorial_library_archive_1794840018426.jpg',
    '/src/assets/images/editorial_minimalist_interior_1794299351804.jpg':
      '/src/assets/images/cool_editorial_library_archive_1794840018426.jpg',
  };

  const existingPostsForImg = db.prepare('SELECT id, cover_image, content_blocks FROM posts').all() as {
    id: string;
    cover_image: string | null;
    content_blocks: string;
  }[];
  const updatePostImg = db.prepare('UPDATE posts SET cover_image = ?, content_blocks = ? WHERE id = ?');
  for (const row of existingPostsForImg) {
    let nextCover = row.cover_image;
    let nextBlocks = row.content_blocks || '[]';
    let modified = false;
    for (const [oldImg, newImg] of Object.entries(imageMigrationMap)) {
      if (nextCover === oldImg) {
        nextCover = newImg;
        modified = true;
      }
      if (nextBlocks.includes(oldImg)) {
        nextBlocks = nextBlocks.split(oldImg).join(newImg);
        modified = true;
      }
    }
    if (modified) {
      updatePostImg.run(nextCover, nextBlocks, row.id);
    }
  }

  const updateAssetFile = db.prepare('UPDATE media_assets SET public_url = ? WHERE public_url = ?');
  for (const [oldImg, newImg] of Object.entries(imageMigrationMap)) {
    updateAssetFile.run(newImg, oldImg);
  }

  db.prepare(`UPDATE tags SET color = '#1E40AF'`).run();

  // Also ensure extra field definitions exist
  for (const fName of ['readingTime', 'issueDate', 'issueNumber']) {
    const row = db
      .prepare('SELECT id FROM field_definitions WHERE LOWER(name) = LOWER(?)')
      .get(fName) as { id: string } | undefined;
    if (row) fieldIdMap[fName] = row.id;
  }

  const upsertVal = (
    postId: string,
    fieldName: string,
    val: string | number,
    isKeyword = false,
    isNumber = false,
    isDate = false
  ) => {
    const fid = fieldIdMap[fieldName];
    if (!fid) return;
    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) return;
    db.prepare(
      `INSERT INTO post_field_values (id, post_id, field_definition_id, string_value, number_value, date_value, keyword_value)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(post_id, field_definition_id) DO UPDATE SET
         string_value = excluded.string_value,
         number_value = excluded.number_value,
         date_value = excluded.date_value,
         keyword_value = excluded.keyword_value`
    ).run(
      `pfv-${crypto.randomUUID().slice(0, 8)}`,
      postId,
      fid,
      !isKeyword && !isNumber && !isDate ? String(val) : null,
      isNumber ? Number(val) : null,
      isDate ? String(val) : null,
      isKeyword ? String(val) : null
    );
  };

  // Seed canonical metadata for the 4 initial posts
  upsertVal(
    'post-architecture-silence',
    'subtitle',
    'چگونگی دگرگونی نور خورشید به عنصری ساختاری توسط ایوان‌ها و روزن‌های کویری'
  );
  upsertVal('post-architecture-silence', 'type', 'رساله پژوهشی', true);
  upsertVal(
    'post-architecture-silence',
    'subSubtitle',
    'مجموعه پژوهش‌های معماری ایرانی و اقلیم کویر • سالنامه فولیو شماره ۱۴'
  );
  upsertVal(
    'post-architecture-silence',
    'abstract',
    'رساله‌ای جامع در باب بازشناسی نقش نور خورشید، آجرکاری ختایی و مقرنس در ساختار فضایی مساجد و کاروانسراهای کویری، همراه با سنجش تخلخل آکوستیک مصالح بر مبنای فرمول سابین.'
  );
  upsertVal(
    'post-architecture-silence',
    'resources',
    'پیرنیا، محمدکریم (۱۳۸۲). سبک‌شناسی معماری ایرانی — نشر سروش دانش\nسابین، والاس کلمنت (۱۹۲۲). مقالات برگزیده آکوستیک — انتشارات دانشگاه هاروارد\n[[کیمیای سفال و سرامیک زرین‌فام نیشابور و کاشان]] — داده‌های مقایسه‌ای تخلخل کانی‌ها\n[[شاهنامه‌نگاری مکتب هرات و بایسنقری: رنگدانه‌ها و کتاب‌آرایی]] — پایداری رنگدانه‌ها در برابر پرتو فرابنفش'
  );
  upsertVal(
    'post-architecture-silence',
    'description',
    'جستاری در باب بازشناسی نقش نور خورشید و مقرنس در ساختار فضایی مساجد و کاروانسراهای کویر مرکزی ایران.'
  );
  upsertVal('post-architecture-silence', 'readingTime', 7, false, true);
  upsertVal('post-architecture-silence', 'issueDate', '2026-10-20', false, false, true);
  upsertVal('post-architecture-silence', 'issueNumber', 14, false, true);

  upsertVal(
    'post-tactile-clay',
    'subtitle',
    'گِل سرخ رسوبی، لعاب‌های خاکستر و آهنگ آرام چرخ سفالگری در کارگاه‌های سنتی'
  );
  upsertVal('post-tactile-clay', 'type', 'جستار تحلیلی', true);
  upsertVal(
    'post-tactile-clay',
    'subSubtitle',
    'فرهنگ مادی و مردم‌نگاری کوره • یادداشت‌های پخت پاییزه'
  );
  upsertVal(
    'post-tactile-clay',
    'abstract',
    'کاوشی در کارگاه‌های کهن سفالگری کاشان و نیشابور که در آن گِل رسوبی، الک‌های فسفر برنز ۶۰ مِش، لعاب‌های زرین‌فام و اتمسفر کوره احیا، آثاری جاودان با کتیبه‌نگاری‌های کوفی پدید می‌آورند.'
  );
  upsertVal(
    'post-tactile-clay',
    'resources',
    'لیچ، برنارد (۱۹۴۰). کتاب سفالگر — ویرایش آرشیوی\nیاناگی، سوئه‌تسو (۱۹۷۲). صنعتگر ناشناخته: نگرشی به زیبایی‌شناسی شرق\n[[معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی]] — ترکیب معدنی سنگ‌ها'
  );
  upsertVal(
    'post-tactile-clay',
    'description',
    'کاوشی در کارگاه‌های سفالگری کاشان و نیشابور و ثبت هنر زرین‌فام در کوره احیا.'
  );
  upsertVal('post-tactile-clay', 'readingTime', 5, false, true);
  upsertVal('post-tactile-clay', 'issueDate', '2026-10-28', false, false, true);
  upsertVal('post-tactile-clay', 'issueNumber', 14, false, true);

  upsertVal(
    'post-botanical-herbarium',
    'subtitle',
    'کتاب‌آرایی با لاجورد و شنگرف بر بستر کاغذهای دست‌ساز ۳۰۰ گرمی سمرقندی'
  );
  upsertVal('post-botanical-herbarium', 'type', 'مطالعه آرشیوی', true);
  upsertVal(
    'post-botanical-herbarium',
    'subSubtitle',
    'لوح نسخه‌شناسی و نگارگری تیموری • شاهکار بایسنقری'
  );
  upsertVal(
    'post-botanical-herbarium',
    'abstract',
    'بررسی موشکافانه شیوه‌های تولید رنگدانه‌های کانی، آهارمهره کردن کاغذ کتان سمرقندی و ترکیب‌بندی هندسی در نگاره‌های شاهنامه بایسنقری مکتب هرات تحت نظارت کمال‌الدین بهزاد.'
  );
  upsertVal(
    'post-botanical-herbarium',
    'resources',
    'پژوهشکده حفاظت و مرمت آثار تاریخی — دستورالعمل نگهداری نسخ خطی کهن\nبررسی ماندگاری الیاف کتان در کاغذ سمرقندی (پژوهش آرشیوی هرات)\n[[معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی]] — آستانه نور محیطی مخازن'
  );
  upsertVal(
    'post-botanical-herbarium',
    'description',
    'بررسی شیوه‌های تولید رنگدانه‌های کانی و آهارمهره کردن کاغذ سمرقندی در شاهنامه بایسنقری مکتب هرات.'
  );
  upsertVal('post-botanical-herbarium', 'readingTime', 6, false, true);
  upsertVal('post-botanical-herbarium', 'issueDate', '2026-11-03', false, false, true);
  upsertVal('post-botanical-herbarium', 'issueNumber', 15, false, true);

  upsertVal(
    'post-kyoto-alcove-draft',
    'subtitle',
    'تحلیل ساختار شبه‌بلوری در گره پنج و ده درب امام اصفهان و پیوند آن با ریاضیات مدرن'
  );
  upsertVal('post-kyoto-alcove-draft', 'type', 'یادداشت میدانی', true);
  upsertVal(
    'post-kyoto-alcove-draft',
    'subSubtitle',
    'پیش‌نویس کارگاهی • بررسی میدانی کتیبه‌ها و تزیینات هندسی اصفهان'
  );
  upsertVal(
    'post-kyoto-alcove-draft',
    'abstract',
    'یادداشت‌های میدانی پیرامون ترسیم گره‌چینی‌های پیشرفته در بناهای تاریخی اصفهان و انطباق حیرت‌انگیز آنها با هندسه فرکتال و الگوهای کاشی‌کاری شبه‌بلوری روجر پنروز.'
  );
  upsertVal(
    'post-kyoto-alcove-draft',
    'resources',
    'لو، پیتر و استینهارت، پل (۲۰۰۷). هندسه شبه‌بلوری در معماری دوران اسلامی — مجله ساینس\n[[معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی]] — پیوندهای هندسی و نوری'
  );
  upsertVal(
    'post-kyoto-alcove-draft',
    'description',
    'یادداشت‌های میدانی در باب هندسه گره‌چینی در معماری ایران و انطباق آن با الگوهای شبه‌بلوری.'
  );
  upsertVal('post-kyoto-alcove-draft', 'readingTime', 4, false, true);
  upsertVal('post-kyoto-alcove-draft', 'issueDate', '2026-11-10', false, false, true);
  upsertVal('post-kyoto-alcove-draft', 'issueNumber', 15, false, true);

  // 10. Ensure `description` column exists on `tags` table and seed scholarly descriptions
  const tagCols = db.prepare(`PRAGMA table_info(tags)`).all() as { name: string }[];
  if (!tagCols.some((c) => c.name === 'description')) {
    db.prepare(`ALTER TABLE tags ADD COLUMN description TEXT NOT NULL DEFAULT ''`).run();
  }

  const canonicalTagDescriptions: Record<string, string> = {
    'رساله پژوهشی':
      'مجموعه تک‌نگاری‌ها و جستارهای بنیادین فولیو که با رویکرد تحلیلی، مستندات آزمایشگاهی و ارجاعات متقابل به بررسی عمیق یک پدیده در تاریخ هنر، معماری و تمدن ایرانی می‌پردازند.',
    'سفال و سرامیک':
      'پژوهش در دانش کانی‌شناسی گِل‌های رسوبی، شیمی لعاب‌های قلیایی و زرین‌فام، و فن‌آوری پخت در کوره‌های احیا از کارگاه‌های نیشابور و ری تا کاشان و میبد.',
    'مخزن اسناد ابسیدین':
      'یادداشت‌های شبکه‌ای و پرونده‌های واردشده از مخزن دانش ابسیدین (Obsidian Vault) که با پیوندهای دوطرفه [[WikiLinks]]، هش ضدتکرار SHA-256 و فراداده‌های استاندارد YAML سازماندهی شده‌اند.',
    'معماری و هندسه':
      'مطالعه تناسبات طلایی، هندسه مقرنس و گره‌چینی، رفتار آکوستیکی گنبدها و کارکرد سازه‌ای نور و سایه در بناهای تاریخی و اقلیم کویری ایران.',
    'کتاب‌آرایی و تذهیب':
      'واکاوی فنون سنتی صفحه‌آرایی نسخ خطی، ساخت کاغذهای دست‌ساز آهارمهره‌شده سمرقندی، استخراج رنگدانه‌های معدنی لاجورد و شنگرف، و هندسه نگارگری در مکاتب هرات، تبریز و شیراز.',
    'یادداشت میدانی':
      'مشاهدات مستقیم، برداشت‌های معمارانه، ثبت لایه‌های آسیب‌نگاری و مستندنگاری‌های حضوری پژوهشگران در کارگاه‌های سنتی و محوطه‌های تاریخی.',
    'مطالعه آرشیوی':
      'بررسی تطبیقی اسناد تاریخی، نسخ خطی کهن، وقف‌نامه‌ها و گزارش‌های آزمایشگاهی حفاظت و مرمت در مخازن موزه‌ای و کتابخانه‌های تخصصی.',
  };

  const updateTagDescStmt = db.prepare(
    `UPDATE tags SET description = ? WHERE name = ? AND (description IS NULL OR TRIM(description) = '')`
  );
  for (const [tagName, desc] of Object.entries(canonicalTagDescriptions)) {
    updateTagDescStmt.run(desc, tagName);
  }

  // Ensure seeded posts contain rich paragraphs explicitly mentioning the seeded tag phrases
  // so every Tag Page (/tags/:tag) synthesizes a multi-paragraph article across posts.
  const ensureParagraphOnPost = (
    postId: string,
    blockId: string,
    paragraphText: string,
    tagIdsToAttach: string[]
  ) => {
    const row = db
      .prepare('SELECT content_blocks FROM posts WHERE id = ?')
      .get(postId) as { content_blocks: string } | undefined;
    if (!row) return;
    try {
      const blocks = JSON.parse(row.content_blocks) as PlateBlock[];
      if (!blocks.some((b) => b.id === blockId)) {
        blocks.push({
          id: blockId,
          type: 'paragraph',
          content: paragraphText,
          direction: 'RTL',
          justify: true,
        });
        db.prepare('UPDATE posts SET content_blocks = ? WHERE id = ?').run(
          JSON.stringify(blocks),
          postId
        );
      }
      const attachStmt = db.prepare(
        'INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)'
      );
      for (const tid of tagIdsToAttach) {
        attachStmt.run(postId, tid);
      }
    } catch {
      // ignore malformed JSON
    }
  };

  ensureParagraphOnPost(
    'post-architecture-silence',
    'blk-111-tag-synth',
    'در چارچوب این رساله پژوهشی، پیوند میان معماری و هندسه تنها به جنبه‌های بصری محدود نمی‌شود؛ بلکه هر یادداشت میدانی ثبت‌شده از ایوان‌های کویری نشان می‌دهد که تناسبات طاق‌ها با ویژگی‌های فیزیکی سفال و سرامیک و آجرهای لعاب‌دار هم‌افزایی دارد و تمامی این یافته‌ها در مخزن اسناد ابسیدین به صورت یک مطالعه آرشیوی یکپارچه مستند شده‌اند.',
    ['tag-1', 'tag-3', 'tag-4', 'tag-6', 'tag-7']
  );

  ensureParagraphOnPost(
    'post-tactile-clay',
    'blk-206-tag-synth',
    'بررسی‌های آزمایشگاهی در این رساله پژوهشی ثابت می‌کند که هنر سفال و سرامیک زرین‌فام کاشان، ریشه در درک عمیق استادکاران از معماری و هندسه نقوش کوفی و اسلیمی دارد. هر یادداشت میدانی از کوره‌های سنتی که در مخزن اسناد ابسیدین بایگانی شده، مکمل یک مطالعه آرشیوی درباره اشتراک رنگدانه‌های لعاب با هنر کتاب‌آرایی و تذهیب است.',
    ['tag-1', 'tag-2', 'tag-3', 'tag-4', 'tag-5', 'tag-6', 'tag-7']
  );

  ensureParagraphOnPost(
    'post-botanical-herbarium',
    'blk-306-tag-synth',
    'در این مطالعه آرشیوی و رساله پژوهشی پیرامون شاهنامه بایسنقری، سنت کتاب‌آرایی و تذهیب مکتب هرات به عنوان بازتابی مینیاتوری از معماری و هندسه بناهای تیموری تحلیل شده است. همچنین مقایسه طیف‌سنجی لاجورد و شنگرف با لعاب‌های سفال و سرامیک و ثبت مشاهدات در قالب یادداشت میدانی در مخزن اسناد ابسیدین، پیوستگی دانش مواد در تمدن ایرانی را آشکار می‌سازد.',
    ['tag-1', 'tag-2', 'tag-3', 'tag-4', 'tag-5', 'tag-6', 'tag-7']
  );
}

export function runInitialSeedIfNeeded(hooks?: SeedHooks): void {
  ensureSystemDefaults();

  const releasedPostCount = (
    db.prepare("SELECT COUNT(*) as c FROM posts WHERE status = 'RELEASED'").get() as { c: number }
  ).c;

  const shouldSeed =
    process.env.FOLIO_DISABLE_AUTO_SEED !== 'true' &&
    (releasedPostCount === 0 ||
      process.env.FOLIO_MOCK_DATA === 'true' ||
      process.env.FOLIO_LOAD_MOCK_DATA === 'true' ||
      process.env.SEED_MOCK_DATA === 'true' ||
      process.env.SEED_TEST_DATA === 'true' ||
      process.argv.includes('--mock') ||
      process.argv.includes('--seed'));

  if (shouldSeed) {
    console.log('🌱 Seeding development test and mock data into SQLite...');
    seedMockData(false, hooks);
    console.log('✓ Development test and mock data loaded successfully.');
  } else {
    hooks?.onAfterSeed?.();
  }

  if (process.argv.includes('--seed-only')) {
    console.log('✨ Seed-only operation completed. Exiting.');
    process.exit(0);
  }
}

export function seedVisitorAnalyticsIfNeeded() {
  const visitorCount = (
    db.prepare('SELECT COUNT(*) as c FROM visitor_profiles').get() as { c: number }
  ).c;
  if (visitorCount > 0) return;

  const releasedPostRows = db
    .prepare("SELECT id, title FROM posts WHERE status = 'RELEASED'")
    .all() as { id: string; title: string }[];
  if (releasedPostRows.length === 0) return;

  const p0 = releasedPostRows[0]?.id;
  const p1 = releasedPostRows[1]?.id || p0;
  const p2 = releasedPostRows[2]?.id || p0;
  const p3 = releasedPostRows[3]?.id || p1;

  const nowMs = Date.now();
  const isoAgo = (minsAgo: number) => new Date(nowMs - minsAgo * 60000).toISOString();

  const sampleVisitors = [
    {
      hash: 'fl_8a4e91c2b703d5f1',
      consent: 1,
      consentAt: isoAgo(420),
      prefs: { darkMode: false, readerDirection: 'RTL', readerJustify: true },
      affinity: { 'معماری و هندسه': 12.5, 'رساله پژوهشی': 9.0, 'هندسه نقوش': 7.5 },
      firstSeen: isoAgo(430),
      lastSeen: isoAgo(18),
    },
    {
      hash: 'fl_3c9b04e8a16d72f9',
      consent: 1,
      consentAt: isoAgo(310),
      prefs: { darkMode: true, readerDirection: 'RTL', readerJustify: true },
      affinity: { 'کتاب‌آرایی و تذهیب': 14.0, 'سفال و سرامیک': 8.5, 'مطالعه آرشیوی': 6.0 },
      firstSeen: isoAgo(315),
      lastSeen: isoAgo(45),
    },
    {
      hash: 'fl_f17d62a940c8e3b5',
      consent: 1,
      consentAt: isoAgo(190),
      prefs: { darkMode: false, readerDirection: 'RTL', readerJustify: false },
      affinity: { 'سفال و سرامیک': 11.0, 'معماری و هندسه': 6.5, 'یادداشت میدانی': 5.5 },
      firstSeen: isoAgo(195),
      lastSeen: isoAgo(62),
    },
    {
      hash: 'fl_5e2a89d4c17b30a6',
      consent: 1,
      consentAt: isoAgo(95),
      prefs: { darkMode: true, readerDirection: 'RTL', readerJustify: true },
      affinity: { 'معماری و هندسه': 9.5, 'کتاب‌آرایی و تذهیب': 7.0 },
      firstSeen: isoAgo(98),
      lastSeen: isoAgo(12),
    },
  ];

  const insertProfile = db.prepare(`
    INSERT OR IGNORE INTO visitor_profiles (
      cookie_hash, consent_accepted, consent_accepted_at, preferences_json, tag_affinity_json, first_seen_at, last_seen_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const v of sampleVisitors) {
    insertProfile.run(
      v.hash,
      v.consent,
      v.consentAt,
      JSON.stringify(v.prefs),
      JSON.stringify(v.affinity),
      v.firstSeen,
      v.lastSeen
    );
  }

  const insertHistory = db.prepare(`
    INSERT OR IGNORE INTO visitor_reading_history (
      cookie_hash, post_id, view_count, total_dwell_seconds, max_scroll_pct, is_liked, first_read_at, last_read_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  if (p0) {
    insertHistory.run('fl_8a4e91c2b703d5f1', p0, 3, 215, 96, 1, isoAgo(400), isoAgo(25));
    insertHistory.run('fl_3c9b04e8a16d72f9', p0, 1, 95, 72, 1, isoAgo(280), isoAgo(280));
    insertHistory.run('fl_5e2a89d4c17b30a6', p0, 2, 140, 88, 1, isoAgo(90), isoAgo(15));
  }
  if (p1) {
    insertHistory.run('fl_8a4e91c2b703d5f1', p1, 2, 165, 84, 1, isoAgo(350), isoAgo(40));
    insertHistory.run('fl_3c9b04e8a16d72f9', p1, 3, 260, 100, 1, isoAgo(300), isoAgo(50));
    insertHistory.run('fl_f17d62a940c8e3b5', p1, 1, 78, 65, 0, isoAgo(180), isoAgo(180));
  }
  if (p2) {
    insertHistory.run('fl_3c9b04e8a16d72f9', p2, 2, 185, 92, 1, isoAgo(260), isoAgo(60));
    insertHistory.run('fl_f17d62a940c8e3b5', p2, 2, 150, 90, 1, isoAgo(170), isoAgo(65));
  }
  if (p3) {
    insertHistory.run('fl_5e2a89d4c17b30a6', p3, 1, 112, 78, 0, isoAgo(80), isoAgo(20));
    insertHistory.run('fl_f17d62a940c8e3b5', p3, 1, 94, 70, 1, isoAgo(150), isoAgo(70));
  }

  const insertEvent = db.prepare(`
    INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const seededEvents: Array<[string, string, string, string | null, Record<string, unknown>, number]> = [
    ['fl_8a4e91c2b703d5f1', 'FEATURE_USE', 'hero_search_query', null, { query: '«هندسه نور» و معماری', results: 4 }, 380],
    ['fl_8a4e91c2b703d5f1', 'FEATURE_USE', 'hero_operator_chip', 'EXACT', { operator: 'EXACT' }, 379],
    ['fl_8a4e91c2b703d5f1', 'FEATURE_USE', 'filter_menu_open', null, { screen: 'desktop' }, 340],
    ['fl_8a4e91c2b703d5f1', 'FEATURE_USE', 'filter_applied', 'type', { value: 'رساله پژوهشی' }, 338],
    ['fl_8a4e91c2b703d5f1', 'GRAPH_INTERACTION', 'graph_node_drag', p0 || 'post', { physicsAlpha: 0.75 }, 310],
    ['fl_8a4e91c2b703d5f1', 'GRAPH_INTERACTION', 'graph_hover_card_inspect', p1 || 'post', { nodeType: 'post' }, 308],
    ['fl_8a4e91c2b703d5f1', 'GRAPH_INTERACTION', 'graph_node_click', p1 || 'post', { navigated: true }, 307],
    ['fl_8a4e91c2b703d5f1', 'POST_ENGAGEMENT', 'post_recommendation_click', p1 || 'post', { source: 'posts_index_rail' }, 120],
    ['fl_3c9b04e8a16d72f9', 'FEATURE_USE', 'tag_article_view', 'کتاب‌آرایی و تذهیب', { tag: 'کتاب‌آرایی و تذهیب' }, 290],
    ['fl_3c9b04e8a16d72f9', 'GRAPH_INTERACTION', 'graph_hop_depth_change', '2', { hopDepth: 2 }, 275],
    ['fl_3c9b04e8a16d72f9', 'GRAPH_INTERACTION', 'graph_tag_nodes_toggle', 'true', { includeTagNodes: true }, 274],
    ['fl_3c9b04e8a16d72f9', 'GRAPH_INTERACTION', 'graph_hover_card_inspect', 'tag::معماری و هندسه', { nodeType: 'tag' }, 270],
    ['fl_3c9b04e8a16d72f9', 'FEATURE_USE', 'reader_preference_change', 'darkMode', { darkMode: true }, 260],
    ['fl_f17d62a940c8e3b5', 'FEATURE_USE', 'hero_search_query', null, { query: 'سفال یا تذهیب -میدانی', results: 3 }, 175],
    ['fl_f17d62a940c8e3b5', 'FEATURE_USE', 'hero_operator_chip', 'NOT', { operator: 'NOT' }, 174],
    ['fl_f17d62a940c8e3b5', 'GRAPH_INTERACTION', 'graph_reheat_physics', null, { action: 'reenergize' }, 160],
    ['fl_f17d62a940c8e3b5', 'GRAPH_INTERACTION', 'graph_filter_mode_change', 'wikilinks', { mode: 'wikilinks' }, 158],
    ['fl_5e2a89d4c17b30a6', 'FEATURE_USE', 'filter_menu_open', null, { screen: 'desktop' }, 85],
    ['fl_5e2a89d4c17b30a6', 'FEATURE_USE', 'tag_article_view', 'معماری و هندسه', { tag: 'معماری و هندسه' }, 75],
    ['fl_5e2a89d4c17b30a6', 'GRAPH_INTERACTION', 'graph_node_drag', p0 || 'post', { physicsAlpha: 0.75 }, 55],
    ['fl_5e2a89d4c17b30a6', 'POST_ENGAGEMENT', 'post_recommendation_click', p0 || 'post', { source: 'article_footer' }, 30],
  ];

  for (const [hash, category, action, targetId, meta, minsAgo] of seededEvents) {
    insertEvent.run(
      `evt-${crypto.randomUUID().slice(0, 8)}`,
      hash,
      category,
      action,
      targetId,
      JSON.stringify(meta),
      isoAgo(minsAgo)
    );
  }
}

