import sanitizeHtml from 'sanitize-html';
import {
  addHeadingIdsAndExtractToc,
  isExternalHref,
  isHtmlContent,
  legacyTextToHtml,
  type BlogTocItem,
} from '@/lib/utils/blogContent';

export type ProcessedBlogContent = {
  html: string;
  toc: BlogTocItem[];
  isLegacyPlainText: boolean;
};

/**
 * Converts legacy plain-text/Markdown if needed, sanitizes HTML safely,
 * downgrades any body <h1> to <h2>, enforces target="_blank" rel="noopener noreferrer"
 * on external links, sets loading="lazy" on inline images, wraps tables for mobile
 * horizontal scrolling, and builds an H2 Table of Contents with unique anchor IDs.
 */
export function processBlogContentForRender(rawContent: string): ProcessedBlogContent {
  const raw = (rawContent || '').trim();
  if (!raw) {
    return { html: '', toc: [], isLegacyPlainText: false };
  }

  const isLegacyPlainText = !isHtmlContent(raw);
  const workingHtml = isLegacyPlainText ? legacyTextToHtml(raw) : raw;

  const sanitized = sanitizeHtml(workingHtml, {
    allowedTags: [
      'h2',
      'h3',
      'h4',
      'p',
      'br',
      'strong',
      'em',
      'u',
      's',
      'ul',
      'ol',
      'li',
      'a',
      'img',
      'figure',
      'figcaption',
      'blockquote',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'code',
      'pre',
      'hr',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'title'],
      img: ['src', 'alt', 'title', 'loading', 'width', 'height'],
      figure: ['class'],
      h2: ['id'],
      h3: ['id'],
      h4: ['id'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
    },
    allowProtocolRelative: false,
    transformTags: {
      h1: 'h2',
      b: 'strong',
      i: 'em',
      a: (tagName, attribs) => {
        const href = (attribs.href || '').trim();
        const nextAttribs: Record<string, string> = {};
        if (href) nextAttribs.href = href;
        if (attribs.title) nextAttribs.title = attribs.title;

        if (isExternalHref(href)) {
          nextAttribs.target = '_blank';
          nextAttribs.rel = 'noopener noreferrer';
        } else if (attribs.target === '_blank') {
          nextAttribs.target = '_blank';
          nextAttribs.rel = 'noopener noreferrer';
        }

        return { tagName, attribs: nextAttribs };
      },
      img: (tagName, attribs) => {
        const src = (attribs.src || '').trim();
        return {
          tagName,
          attribs: {
            src,
            alt: attribs.alt ?? '',
            ...(attribs.title ? { title: attribs.title } : {}),
            ...(attribs.width ? { width: attribs.width } : {}),
            ...(attribs.height ? { height: attribs.height } : {}),
            loading: 'lazy',
          },
        };
      },
      figure: (tagName) => ({
        tagName,
        attribs: { class: 'blog-figure' },
      }),
    },
    exclusiveFilter: (frame) => {
      // Remove empty img tags without a src
      if (frame.tag === 'img' && !frame.attribs.src) return true;
      // Remove empty paragraphs containing only whitespace
      if (frame.tag === 'p' && !frame.text.trim() && frame.mediaChildren.length === 0) return false;
      return false;
    },
  });

  const { html: htmlWithIds, toc } = addHeadingIdsAndExtractToc(sanitized);

  // Wrap tables in a responsive horizontally scrollable container
  const responsiveHtml = htmlWithIds.replace(
    /<table([\s\S]*?)<\/table>/gi,
    '<div class="blog-table-wrap"><table$1</table></div>'
  );

  return {
    html: responsiveHtml,
    toc,
    isLegacyPlainText,
  };
}
