import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';

interface TypeScaleToken {
  token: string;
  group: 'title' | 'body' | 'mono';
  role: string;
  fontFamily: 'Farhang' | 'Vazirmatn' | 'JetBrains Mono / Vazirmatn';
  fontStack: string;
  fontSize: string;
  fontWeight: string;
  weightLabel: string;
  fontStretch: 'normal';
  fontSizeAdjust: 'from-font';
  fontVariantNumeric?: 'tabular-nums';
  fontFeatureSettings?: string;
  lineHeight: string;
  letterSpacing: string;
  sampleFa: string;
  sampleEn: string;
  usage: string;
}

const FARHANG_STACK = "'Farhang', 'Vazirmatn', sans-serif";
const VAZIRMATN_STACK =
  "'Vazirmatn', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
const MONO_NUMBERS_STACK = "'JetBrains Mono', 'Vazirmatn', monospace";

const TYPOGRAPHY_SCALES: TypeScaleToken[] = [
  {
    token: 'display-lg',
    group: 'title',
    role: 'Hero Display (Desktop / h1)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '48px',
    fontWeight: '900',
    weightLabel: '900 · Black (Farhang2-Black.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '60px',
    letterSpacing: '0em',
    sampleFa: 'بایگانی هنر، تاریخ و یادداشت‌های پژوهشی',
    sampleEn: 'Nocturne Archive — Editorial Workspace',
    usage: 'Page heroes, primary monograph titles (≥ 640px).',
  },
  {
    token: 'display-lg-mobile',
    group: 'title',
    role: 'Hero Display (Mobile < 640px)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '32px',
    fontWeight: '900',
    weightLabel: '900 · Black (Farhang2-Black.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '40px',
    letterSpacing: '0em',
    sampleFa: 'بایگانی هنر، تاریخ و یادداشت‌های پژوهشی',
    sampleEn: 'Nocturne Archive — Mobile Hero',
    usage: 'Responsive step-down for display-lg on viewports < 640px.',
  },
  {
    token: 'headline-lg',
    group: 'title',
    role: 'Section Headline (Desktop / h2)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '36px',
    fontWeight: '800',
    weightLabel: '800 · ExtraBold (Farhang2-ExtraBold.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '47px',
    letterSpacing: '0em',
    sampleFa: 'ساختار دانش، پیوندهای متنی و تک‌نگاری‌ها',
    sampleEn: 'Structured Knowledge & Monographs',
    usage: 'Major editorial section headers and view headings (≥ 640px).',
  },
  {
    token: 'headline-lg-mobile',
    group: 'title',
    role: 'Section Headline (Mobile < 640px)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '28px',
    fontWeight: '800',
    weightLabel: '800 · ExtraBold (Farhang2-ExtraBold.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '36px',
    letterSpacing: '0em',
    sampleFa: 'ساختار دانش، پیوندهای متنی و تک‌نگاری‌ها',
    sampleEn: 'Section Headline Mobile',
    usage: 'Responsive step-down for headline-lg on viewports < 640px.',
  },
  {
    token: 'headline-md',
    group: 'title',
    role: 'Subsection Headline (h3)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '24px',
    fontWeight: '700',
    weightLabel: '700 · Bold (Farhang2-Bold.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '32px',
    letterSpacing: '0em',
    sampleFa: 'فهرست پیوندهای معکوس و منابع ارجاعی',
    sampleEn: 'Backlinks & Reference Archive',
    usage: 'Article subheadings, drawer headers, and modal titles.',
  },
  {
    token: 'headline-sm',
    group: 'title',
    role: 'Card / Group Headline (h4)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '20px',
    fontWeight: '700',
    weightLabel: '700 · Bold (Farhang2-Bold.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '28px',
    letterSpacing: '0em',
    sampleFa: 'یادداشت‌های برگزیده در مجموعه معماری',
    sampleEn: 'Featured Notes in Architecture',
    usage: 'Featured card titles, sidebar group headings (.font-subtitle).',
  },
  {
    token: 'title-lg',
    group: 'title',
    role: 'Component Title Large (h5)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '18px',
    fontWeight: '600',
    weightLabel: '600 · DemiBold (Farhang2-DemiBold.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '26px',
    letterSpacing: '0em',
    sampleFa: 'مجموعه اسناد و نسخه‌های خطی برگزیده',
    sampleEn: 'Curated Manuscripts & Documents',
    usage: 'Card headers, dialog titles, navigation panel headings.',
  },
  {
    token: 'title-md',
    group: 'title',
    role: 'Component Title Medium (h6)',
    fontFamily: 'Farhang',
    fontStack: FARHANG_STACK,
    fontSize: '16px',
    fontWeight: '600',
    weightLabel: '600 · DemiBold (Farhang2-DemiBold.woff2)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '24px',
    letterSpacing: '0em',
    sampleFa: 'جزئیات فراداده و نمایه‌سازی برچسب‌ها',
    sampleEn: 'Metadata & Tag Indexing (.font-sub-subtitle)',
    usage: 'Compact card titles, panel subheadings, list group titles.',
  },
  {
    token: 'body-lg',
    group: 'body',
    role: 'Long-Form Reading Prose',
    fontFamily: 'Vazirmatn',
    fontStack: VAZIRMATN_STACK,
    fontSize: '16px',
    fontWeight: '400',
    weightLabel: '400 · Regular (Vazirmatn)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '28px',
    letterSpacing: '0em',
    sampleFa:
      'این فضا برای مطالعه عمیق، پژوهش پیوسته و نگارش یادداشت‌های تحلیلی با آرامش بصری و سلسله‌مراتب روشن طراحی شده است.',
    sampleEn:
      'Built for focused reading, structured knowledge, and calm visual depth across light and dark archival surfaces.',
    usage: 'Article paragraphs, lead summaries, and reading panes.',
  },
  {
    token: 'body-md',
    group: 'body',
    role: 'Standard UI & Description Copy',
    fontFamily: 'Vazirmatn',
    fontStack: VAZIRMATN_STACK,
    fontSize: '14px',
    fontWeight: '400',
    weightLabel: '400 · Regular (Vazirmatn)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '24px',
    letterSpacing: '0em',
    sampleFa:
      'متن استاندارد رابط کاربری برای کارت‌ها، توضیحات فرم‌ها، نتایج جست‌وجو و پنل‌های جانبی.',
    sampleEn: 'Default UI body text for cards, form helper copy, and search items.',
    usage: 'Default interface copy, card excerpts, inputs, and dialogs.',
  },
  {
    token: 'body-sm',
    group: 'body',
    role: 'Secondary & Dense Metadata',
    fontFamily: 'Vazirmatn',
    fontStack: VAZIRMATN_STACK,
    fontSize: '13px',
    fontWeight: '400',
    weightLabel: '400 · Regular (Vazirmatn)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '22px',
    letterSpacing: '0em',
    sampleFa: 'آخرین ویرایش: ۲۸ آذر ۱۴۰۴ • زمان مطالعه حدود ۶ دقیقه',
    sampleEn: 'Updated Dec 19, 2026 • ~6 min read',
    usage: 'Timestamps, helper hints, footnotes, and compact list items.',
  },
  {
    token: 'label-lg',
    group: 'body',
    role: 'Controls, Buttons & Tabs',
    fontFamily: 'Vazirmatn',
    fontStack: VAZIRMATN_STACK,
    fontSize: '13px',
    fontWeight: '500',
    weightLabel: '500 · Medium (Vazirmatn)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '20px',
    letterSpacing: '0em',
    sampleFa: 'ذخیره پیش‌نویس • جست‌وجو در بایگانی • فیلتر برچسب‌ها',
    sampleEn: 'Save Draft • Search Archive • Filter Tags',
    usage: 'Primary/secondary buttons, tab triggers, form labels, navigation links.',
  },
  {
    token: 'label-sm',
    group: 'body',
    role: 'Badges, Chips & Micro-Labels',
    fontFamily: 'Vazirmatn',
    fontStack: VAZIRMATN_STACK,
    fontSize: '11px',
    fontWeight: '600',
    weightLabel: '600 · SemiBold (Vazirmatn)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    lineHeight: '16px',
    letterSpacing: '0em',
    sampleFa: 'جدید • پژوهش برگزیده • نسخه بایگانی',
    sampleEn: 'NEW • FEATURED ARCHIVE • V2.4',
    usage: 'Status pills, category chips, keycaps, and section eyebrows.',
  },
  {
    token: 'mono-numbers',
    group: 'mono',
    role: 'Monospace Numbers (ss03 + tabular-nums)',
    fontFamily: 'JetBrains Mono / Vazirmatn',
    fontStack: MONO_NUMBERS_STACK,
    fontSize: '13px',
    fontWeight: '400',
    weightLabel: '400 · Regular (.font-mono-numbers)',
    fontStretch: 'normal',
    fontSizeAdjust: 'from-font',
    fontVariantNumeric: 'tabular-nums',
    fontFeatureSettings: '"tnum" 1, "ss03" 1',
    lineHeight: '20px',
    letterSpacing: '0em',
    sampleFa: '۰۱۲۳۴۵۶۷۸۹ • ۱۴۰۴/۰۹/۲۸ • ۱۴:۳۵:۰۸ • ۲,۴۸۰ سند',
    sampleEn: '0123456789 • 2026-12-19 • 00:35:02 • 2,480 records',
    usage: 'Counters, timestamps, indexes, pagination, and tabular figures with ss03.',
  },
];

const FARHANG_WEIGHTS = [
  {
    weight: '500',
    name: 'Medium',
    file: '/Farhang2-Medium.woff2',
    note: 'Mapped to 400 & 500 in src/index.css',
  },
  {
    weight: '600',
    name: 'DemiBold',
    file: '/Farhang2-DemiBold.woff2',
    note: 'h5, h6, title-lg, title-md, .font-sub-subtitle',
  },
  {
    weight: '700',
    name: 'Bold',
    file: '/Farhang2-Bold.woff2',
    note: 'h3, h4, headline-md, headline-sm, .font-subtitle',
  },
  {
    weight: '800',
    name: 'ExtraBold',
    file: '/Farhang2-ExtraBold.woff2',
    note: 'h2, headline-lg, headline-lg-mobile',
  },
  {
    weight: '900',
    name: 'Black',
    file: '/Farhang2-Black.woff2',
    note: 'h1, display-lg, display-lg-mobile',
  },
] as const;

const VAZIRMATN_WEIGHTS = [
  { weight: '300', name: 'Light' },
  { weight: '400', name: 'Regular' },
  { weight: '500', name: 'Medium' },
  { weight: '600', name: 'SemiBold' },
  { weight: '700', name: 'Bold' },
  { weight: '800', name: 'ExtraBold' },
  { weight: '900', name: 'Black' },
] as const;

interface TypographyShowcaseProps {
  showEnglishSamples: boolean;
  customSampleText: string;
}

const ScaleRow: React.FC<{
  item: TypeScaleToken;
  showEnglishSamples: boolean;
  customSampleText: string;
}> = ({ item, showEnglishSamples, customSampleText }) => {
  const displayText = customSampleText.trim()
    ? customSampleText
    : item.sampleFa;

  return (
    <div className="rounded-lg border border-outline-variant bg-surface-container-low p-5 transition-colors hover:border-outline">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-sm bg-primary-container/35 px-2 py-0.5 text-xs font-semibold text-on-primary-container dark:bg-primary-container/20 dark:text-primary">
            {item.token}
          </code>
          <span className="text-xs font-medium text-on-surface">{item.role}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-on-surface-variant">
          <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-0.5 font-medium">
            {item.fontFamily}
          </span>
          <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-0.5">
            {item.fontSize} / {item.lineHeight}
          </span>
          <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-0.5">
            weight {item.fontWeight}
          </span>
          <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-0.5">
            stretch {item.fontStretch}
          </span>
          <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-0.5">
            tracking {item.letterSpacing}
          </span>
          {item.fontFeatureSettings && (
            <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-0.5 font-mono">
              {item.fontFeatureSettings}
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          fontFamily: item.fontStack,
          fontSize: item.fontSize,
          fontWeight: Number(item.fontWeight),
          fontStretch: item.fontStretch,
          fontSizeAdjust: item.fontSizeAdjust,
          fontVariantNumeric: item.fontVariantNumeric,
          fontFeatureSettings: item.fontFeatureSettings,
          lineHeight: item.lineHeight,
          letterSpacing: item.letterSpacing,
        }}
        className="text-on-surface break-words"
      >
        {displayText}
      </div>

      {showEnglishSamples && (
        <div
          dir="ltr"
          style={{
            fontFamily: item.fontStack,
            fontSize: item.fontSize,
            fontWeight: Number(item.fontWeight),
            fontStretch: item.fontStretch,
            fontSizeAdjust: item.fontSizeAdjust,
            fontVariantNumeric: item.fontVariantNumeric,
            fontFeatureSettings: item.fontFeatureSettings,
            lineHeight: item.lineHeight,
            letterSpacing: item.letterSpacing,
          }}
          className="mt-2 text-left text-on-surface-variant/90 break-words"
        >
          {item.sampleEn}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-on-surface-variant">
        <span>{item.usage}</span>
        <span className="font-mono text-[11px] opacity-80">
          {item.weightLabel} · font-size-adjust: {item.fontSizeAdjust}
        </span>
      </div>
    </div>
  );
};

const TypographyAllScales: React.FC<TypographyShowcaseProps> = ({
  showEnglishSamples,
  customSampleText,
}) => {
  const titleScales = TYPOGRAPHY_SCALES.filter((s) => s.group === 'title');
  const bodyScales = TYPOGRAPHY_SCALES.filter((s) => s.group === 'body');
  const monoScales = TYPOGRAPHY_SCALES.filter((s) => s.group === 'mono');

  return (
    <div className="mx-auto max-w-5xl space-y-10 p-6">
      <header className="rounded-xl border border-outline-variant bg-surface-container p-6">
        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-primary-container/40 px-3 py-1 text-[11px] font-semibold text-on-primary-container dark:bg-primary-container/20 dark:text-primary">
          Nocturne Archive · design.md Typography
        </div>
        <h1 className="mt-1 text-3xl text-on-surface">
          نظام تایپوگرافی: فرهنگ و وزیرمتن
        </h1>
        <p className="mt-2 text-sm text-on-surface-variant">
          تمامی ۱۴ مقیاس تایپوگرافی تعریف‌شده در <code>design.md</code> و{' '}
          <code>src/index.css</code> — خانواده <strong>Farhang</strong> برای
          تیترها و نمایشگرها (وزن‌های ۶۰۰ تا ۹۰۰)، خانواده{' '}
          <strong>Vazirmatn</strong> برای متن‌ها و برچسب‌ها، و سبک{' '}
          <code>.font-mono-numbers</code> با ویژگی <code>ss03</code> برای
          اعداد تک‌عرض.
        </p>
      </header>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between border-b border-outline-variant pb-2">
          <h2 className="text-xl text-on-surface">
            Title &amp; Display Scales — Farhang ({titleScales.length})
          </h2>
          <code className="text-xs text-on-surface-variant">
            font-family: &apos;Farhang&apos;, &apos;Vazirmatn&apos;, sans-serif
          </code>
        </div>
        <div className="space-y-4">
          {titleScales.map((item) => (
            <ScaleRow
              key={item.token}
              item={item}
              showEnglishSamples={showEnglishSamples}
              customSampleText={customSampleText}
            />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between border-b border-outline-variant pb-2">
          <h2 className="text-xl text-on-surface">
            Body &amp; Label Scales — Vazirmatn ({bodyScales.length})
          </h2>
          <code className="text-xs text-on-surface-variant">
            font-family: &apos;Vazirmatn&apos;, sans-serif
          </code>
        </div>
        <div className="space-y-4">
          {bodyScales.map((item) => (
            <ScaleRow
              key={item.token}
              item={item}
              showEnglishSamples={showEnglishSamples}
              customSampleText={customSampleText}
            />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between border-b border-outline-variant pb-2">
          <h2 className="text-xl text-on-surface">
            Monospace Numbers (ss03) — .font-mono-numbers ({monoScales.length})
          </h2>
          <code className="text-xs text-on-surface-variant">
            font-feature-settings: &quot;tnum&quot; 1, &quot;ss03&quot; 1
          </code>
        </div>
        <div className="space-y-4">
          {monoScales.map((item) => (
            <ScaleRow
              key={item.token}
              item={item}
              showEnglishSamples={showEnglishSamples}
              customSampleText={customSampleText}
            />
          ))}
        </div>
      </section>
    </div>
  );
};

const meta = {
  title: 'Typography',
  component: TypographyAllScales,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Complete Nocturne Archive typography specification from `design.md` and `src/index.css`: **Farhang** for all display/headline/title scales and **Vazirmatn** for all body and label scales.',
      },
    },
  },
  argTypes: {
    showEnglishSamples: {
      control: 'boolean',
      description: 'Show secondary LTR English specimen below each Persian sample',
    },
    customSampleText: {
      control: 'text',
      description: 'Override Persian specimen copy across all scales',
    },
  },
  args: {
    showEnglishSamples: true,
    customSampleText: '',
  },
} satisfies Meta<typeof TypographyAllScales>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllScales: Story = {};

export const TitleScalesFarhang: Story = {
  name: 'Title & Heading Scales (Farhang)',
  render: ({ showEnglishSamples, customSampleText }) => (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      {TYPOGRAPHY_SCALES.filter((s) => s.group === 'title').map((item) => (
        <ScaleRow
          key={item.token}
          item={item}
          showEnglishSamples={showEnglishSamples}
          customSampleText={customSampleText}
        />
      ))}
    </div>
  ),
};

export const BodyAndLabelScalesVazirmatn: Story = {
  name: 'Body & Label Scales (Vazirmatn)',
  render: ({ showEnglishSamples, customSampleText }) => (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      {TYPOGRAPHY_SCALES.filter((s) => s.group === 'body').map((item) => (
        <ScaleRow
          key={item.token}
          item={item}
          showEnglishSamples={showEnglishSamples}
          customSampleText={customSampleText}
        />
      ))}
    </div>
  ),
};

export const FontWeightsAndProse: Story = {
  name: 'Font Weights & Editorial Prose',
  render: () => (
    <div className="mx-auto max-w-5xl space-y-8 p-6">
      <section className="rounded-xl border border-outline-variant bg-surface-container-low p-6">
        <h2 className="mb-4 text-xl text-on-surface">
          Farhang WOFF2 Weights (public/Farhang2-*.woff2)
        </h2>
        <div className="divide-y divide-outline-variant/60">
          {FARHANG_WEIGHTS.map((w) => (
            <div
              key={w.weight}
              className="flex flex-wrap items-baseline justify-between gap-4 py-3"
            >
              <div
                style={{
                  fontFamily: FARHANG_STACK,
                  fontWeight: Number(w.weight),
                  fontStretch: 'normal',
                  fontSizeAdjust: 'from-font',
                }}
                className="text-2xl text-on-surface"
              >
                فولیو — نشریه هنر، تاریخ و فرهنگ ({w.name})
              </div>
              <div className="text-xs text-on-surface-variant">
                <code>{w.weight}</code> · <code>{w.file}</code> · {w.note}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-outline-variant bg-surface-container-low p-6">
        <h2 className="mb-4 text-xl text-on-surface">
          Vazirmatn Weights (300 – 900)
        </h2>
        <div className="divide-y divide-outline-variant/60">
          {VAZIRMATN_WEIGHTS.map((w) => (
            <div
              key={w.weight}
              className="flex flex-wrap items-baseline justify-between gap-4 py-2.5"
            >
              <div
                style={{
                  fontFamily: VAZIRMATN_STACK,
                  fontWeight: Number(w.weight),
                  fontStretch: 'normal',
                  fontSizeAdjust: 'from-font',
                }}
                className="text-base text-on-surface"
              >
                متن فارسی خوانا با اعداد فارسی ۰۱۲۳۴۵۶۷۸۹ — وزن {w.name}
              </div>
              <code className="text-xs text-on-surface-variant">
                font-weight: {w.weight}
              </code>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-outline-variant bg-surface-container-low p-6">
        <h2 className="mb-3 text-xl text-on-surface">
          Monospace Numbers with Stylistic Alternates (ss03)
        </h2>
        <div className="space-y-2 text-sm text-on-surface">
          <div className="font-mono-numbers text-lg">
            ۰۱۲۳۴۵۶۷۸۹ — ۱۴۰۴/۰۹/۲۸ — ۲,۴۸۰,۱۹۵
          </div>
          <div dir="ltr" className="font-mono-numbers text-left text-lg text-on-surface-variant">
            0123456789 — 2026-12-19 — 00:35:02 — #104892
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-outline-variant bg-surface-container-low p-6">
        <h2 className="mb-3 text-xl text-on-surface">
          Editorial Prose (.editorial-prose)
        </h2>
        <article className="editorial-prose font-vazirmatn text-on-surface">
          <h1>سرآغاز بایگانی دیجیتال و تک‌نگاری‌های تحریریه</h1>
          <p>
            در این چیدمان تحریریه، تیترها با فونت فرهنگ و وزن‌های پله‌ای نمایش
            داده می‌شوند تا تمایز میان بخش‌های اصلی و زیربخش‌ها کاملاً ملموس
            باشد. بدنه متن با فونت وزیرمتن و ارتفاع خط گشوده تنظیم شده است تا
            مطالعه طولانی‌مدت بدون خستگی چشم انجام شود.
          </p>
          <h2>ساختار ارجاع و پیوندهای میان‌متنی</h2>
          <p>
            پاراگراف‌های تحریریه از تراز راست‌به‌چپ، فاصله حروف طبیعی و
            نسبت‌های خوانا بهره می‌برند تا در حالت روشن و تاریک یکپارچگی بصری
            حفظ شود.
          </p>
        </article>
      </section>
    </div>
  ),
};
