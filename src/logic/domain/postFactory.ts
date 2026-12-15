import type { CreatePostPayload } from '../../architecture/ports';
import { t } from '../../lib/i18n';

/**
 * LAYER 2 (LOGIC / DOMAIN) — MONOGRAPH DRAFT FACTORY
 *
 * Pure builder for new editorial post drafts. Accepts optional timestamp/date
 * overrides for deterministic unit testing.
 */
export function createDefaultMonographPayload(
  now: Date = new Date()
): CreatePostPayload {
  return {
    title: t('app.new_post.default_title'),
    coverImage: '/src/assets/images/cool_editorial_library_archive_1794840018426.jpg',
    status: 'DRAFT',
    direction: 'RTL',
    justifyParagraphs: true,
    contentBlocks: [
      {
        id: `blk-${now.getTime()}`,
        type: 'paragraph',
        content: t('app.new_post.default_paragraph'),
        direction: 'RTL',
        justify: true,
      },
    ],
    rawMarkdown: t('app.new_post.default_markdown'),
    fields: {
      subtitle: t('app.new_post.default_subtitle'),
      type: t('app.new_post.default_type'),
      subSubtitle: t('app.new_post.default_subsubtitle'),
      abstract: t('app.new_post.default_abstract'),
      description: t('app.new_post.default_abstract'),
      resources: t('app.new_post.default_resources'),
      readingTime: 4,
      issueDate: now.toISOString().slice(0, 10),
    },
    tags: [t('app.new_post.tag_monograph'), t('app.new_post.tag_architecture')],
  };
}
