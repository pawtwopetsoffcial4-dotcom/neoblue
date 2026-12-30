export type BlogTocItem = {
  id: string;
  text: string;
  level: 2 | 3;
};

export const BLOG_CATEGORY_PRESETS = [
  'Buying Guide',
  'Fish Care',
  'Beginner Guide',
  'Tank Setup',
  'Shrimps & Snails',
  'Plants',
] as const;

export function slugifyHeading(value: string): string {
  return value
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

export function isHtmlContent(raw: string): boolean {
  if (!raw) return false;
  return /<\s*(h[1-6]|p|ul|ol|li|div|blockquote|figure|figcaption|table|thead|tbody|tr|th|td|strong|b|em|i|u|a|img|hr|br|pre|code)\b[^>]*>/i.test(
    raw
  );
}

export function isExternalHref(href: string): boolean {
  const trimmed = (href || '').trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:')
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host !== 'neoblue.in' && host !== 'www.neoblue.in';
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(rawLine: string): string {
  let line = escapeHtml(rawLine);

  // Inline images: ![alt](url)
  line = line.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g,
    (_, alt, url) =>
      `<img src="${url}" alt="${alt}" loading="lazy" />`
  );

  // Inline links: [label](url)
  line = line.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+|#[^\s)]+)\)/g,
    (_, label, url) => {
      const ext = isExternalHref(url);
      const attrs = ext ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${url}"${attrs}>${label}</a>`;
    }
  );

  // Inline code
  line = line.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold
  line = line.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  line = line.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');

  return line;
}

const KNOWN_H2_TITLES = new Set([
  'introduction',
  'key takeaways',
  'conclusion',
  'frequently asked questions',
  'summary',
  'final thoughts',
  'faq',
  'faqs',
]);

function isMetadataLine(line: string): boolean {
  return /^(meta title|meta description|slug|title|keywords)\s*:/i.test(line);
}

function detectPlainHeadingLevel(
  line: string,
  prevLine: string | null,
  nextLine: string | null,
  insideFaq: boolean
): 2 | 3 | null {
  if (!line || isMetadataLine(line)) return null;
  if (line.length < 3 || line.length > 78) return null;
  if (/^\d+[.)]\s/.test(line) || /^[-*•]\s/.test(line)) return null;
  if (/[.,;]$/.test(line)) return null;
  if (/https?:\/\//i.test(line)) return null;
  if (!/^[A-Z]/.test(line)) return null;

  const lower = line.toLowerCase();
  const wordCount = line.split(/\s+/).length;
  if (wordCount > 12) return null;

  // FAQ questions under "Frequently Asked Questions" become H3
  if (insideFaq && line.endsWith('?')) {
    return 3;
  }

  if (KNOWN_H2_TITLES.has(lower)) {
    return 2;
  }

  // Step N: ... always H3
  if (/^step\s+\d+\s*:/i.test(line)) {
    return 3;
  }

  // Skip short standalone line when it ends with '?' outside FAQ unless it is a title-case section header
  const startsWithTitleWord = (word: string) =>
    /^(I|A|An|The|And|Or|Of|To|In|For|On|With|By|At|From|Into|Is|It|How|What|When|Where|Why|Can|Do|Best|Ready|Common|Live|Dead|Cash|Step)$/.test(word) ||
    /^[A-Z]/.test(word);

  const words = line.replace(/[?:()]/g, ' ').split(/\s+/).filter(Boolean);
  const isTitleCase = words.length >= 2 && words.filter(startsWithTitleWord).length / words.length >= 0.72;

  const isShortItem =
    line.length <= 42 &&
    !line.endsWith('?') &&
    (prevLine === '' || prevLine === null || nextLine === '' || nextLine === null);

  if (isTitleCase && (line.includes(':') || line.endsWith('?') || wordCount <= 8)) {
    // Heuristic: single short line following another short heading is a subheading
    if (prevLine && prevLine.length <= 65 && !/[.?!]$/.test(prevLine) && wordCount <= 5) {
      return 3;
    }
    return 2;
  }

  // Sentence-case short subheading (no trailing period, <= 7 words, has following paragraph)
  if (isShortItem && wordCount <= 7 && nextLine !== null) {
    return 3;
  }

  return null;
}

/**
 * Converts legacy plain-text or Markdown blog content into clean semantic HTML.
 * Already-HTML strings are returned as-is (caller sanitizes before rendering).
 */
export function legacyTextToHtml(raw: string): string {
  const normalized = (raw || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';
  if (isHtmlContent(normalized)) return normalized;

  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let listItems: string[] = [];
  let quoteLines: string[] = [];
  let insideFaq = false;

  const flushList = () => {
    if (listType && listItems.length > 0) {
      blocks.push(`<${listType}>${listItems.map((i) => `<li>${i}</li>`).join('')}</${listType}>`);
    }
    listType = null;
    listItems = [];
  };

  const flushQuote = () => {
    if (quoteLines.length > 0) {
      blocks.push(`<blockquote><p>${quoteLines.join('<br />')}</p></blockquote>`);
      quoteLines = [];
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const line = rawLine.trim();

    if (!line) {
      flushList();
      flushQuote();
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushList();
      flushQuote();
      blocks.push('<hr />');
      continue;
    }

    // Markdown headings (downgrade # to h2)
    const mdHeading = line.match(/^(#{1,6})\s+(.+)$/);
    if (mdHeading) {
      flushList();
      flushQuote();
      const rawLevel = mdHeading[1].length;
      const level = rawLevel <= 2 ? 2 : rawLevel === 3 ? 3 : 4;
      const headingText = mdHeading[2].trim();
      if (/frequently asked questions|\bfaq\b/i.test(headingText)) {
        insideFaq = true;
      }
      blocks.push(`<h${level}>${formatInlineMarkdown(headingText)}</h${level}>`);
      continue;
    }

    // Blockquote
    const mdQuote = line.match(/^>\s*(.*)$/);
    if (mdQuote) {
      flushList();
      quoteLines.push(formatInlineMarkdown(mdQuote[1]));
      continue;
    } else {
      flushQuote();
    }

    // Ordered list item
    const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
      }
      listItems.push(formatInlineMarkdown(olMatch[1]));
      continue;
    }

    // Unordered list item
    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
      }
      listItems.push(formatInlineMarkdown(ulMatch[1]));
      continue;
    }

    flushList();

    const prevLine = idx > 0 ? lines[idx - 1].trim() : null;
    const nextLine = idx < lines.length - 1 ? lines[idx + 1].trim() : null;
    const headingLevel = detectPlainHeadingLevel(line, prevLine, nextLine, insideFaq);

    if (headingLevel) {
      if (/frequently asked questions|\bfaq\b/i.test(line)) {
        insideFaq = true;
      }
      blocks.push(`<h${headingLevel}>${formatInlineMarkdown(line)}</h${headingLevel}>`);
      continue;
    }

    blocks.push(`<p>${formatInlineMarkdown(line)}</p>`);
  }

  flushList();
  flushQuote();

  return blocks.join('\n');
}

/**
 * Extracts H2 headings and assigns unique id attributes (pure regex, safe on client & server).
 */
export function addHeadingIdsAndExtractToc(html: string): { html: string; toc: BlogTocItem[] } {
  const toc: BlogTocItem[] = [];
  const usedIds = new Map<string, number>();

  const updatedHtml = html.replace(
    /<(h[23])([^>]*)>([\s\S]*?)<\/\1>/gi,
    (match, tag, attrs, inner) => {
      const lowerTag = tag.toLowerCase() as 'h2' | 'h3';
      const plainText = inner.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      if (!plainText) return match;

      const existingIdMatch = String(attrs).match(/\bid\s*=\s*["']([^"']+)["']/i);
      let id = existingIdMatch ? existingIdMatch[1] : slugifyHeading(plainText);

      const count = usedIds.get(id) || 0;
      usedIds.set(id, count + 1);
      if (count > 0) {
        id = `${id}-${count + 1}`;
      }

      if (lowerTag === 'h2') {
        toc.push({ id, text: plainText, level: 2 });
      }

      const cleanedAttrs = String(attrs).replace(/\s*\bid\s*=\s*["'][^"']*["']/gi, '');
      return `<${lowerTag}${cleanedAttrs} id="${escapeHtml(id)}">${inner}</${lowerTag}>`;
    }
  );

  return { html: updatedHtml, toc };
}
