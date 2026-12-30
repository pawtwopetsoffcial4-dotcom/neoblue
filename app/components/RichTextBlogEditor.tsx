'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import LinkExtension from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Quote,
  Table as TableIcon,
  Minus,
  Link2,
  Unlink,
  ImagePlus,
  Undo2,
  Redo2,
  Eye,
  PenLine,
  UploadCloud,
  X,
  Plus,
  Trash2,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import ImageKitUploadWidget from '@/app/components/ImageKitUploadWidget';
import {
  addHeadingIdsAndExtractToc,
  isExternalHref,
  legacyTextToHtml,
} from '@/lib/utils/blogContent';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blogImage: {
      setBlogImage: (options: {
        src: string;
        alt: string;
        caption?: string;
        title?: string;
      }) => ReturnType;
    };
  }
}

/**
 * Custom semantic <figure><img alt loading="lazy" /><figcaption>...</figcaption></figure> node.
 * Parses both <figure> blocks and standalone <img> tags cleanly.
 */
const BlogImage = Node.create({
  name: 'blogImage',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
      caption: { default: '' },
      title: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const img = node.querySelector('img');
          if (!img) return false;
          const figcaption = node.querySelector('figcaption');
          return {
            src: img.getAttribute('src'),
            alt: img.getAttribute('alt') || '',
            title: img.getAttribute('title') || null,
            caption: figcaption?.textContent?.trim() || '',
          };
        },
      },
      {
        tag: 'img[src]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          return {
            src: node.getAttribute('src'),
            alt: node.getAttribute('alt') || '',
            title: node.getAttribute('title') || null,
            caption: '',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { src, alt, caption, title } = HTMLAttributes;
    const imgAttrs = mergeAttributes({
      src,
      alt: alt || '',
      loading: 'lazy',
      ...(title ? { title } : {}),
    });

    if (caption && String(caption).trim()) {
      return [
        'figure',
        { class: 'blog-figure' },
        ['img', imgAttrs],
        ['figcaption', {}, String(caption).trim()],
      ];
    }

    return ['figure', { class: 'blog-figure' }, ['img', imgAttrs]];
  },

  addCommands() {
    return {
      setBlogImage:
        (options) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              src: options.src,
              alt: options.alt,
              caption: options.caption || '',
              title: options.title || options.alt || null,
            },
          }),
    };
  },
});

interface RichTextBlogEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

const QUICK_INTERNAL_LINKS = [
  { label: 'All Products', href: '/products' },
  { label: 'Categories', href: '/categories' },
  { label: 'Combos', href: '/combos' },
  { label: 'Shipping Policy', href: '/shipping' },
  { label: 'FAQ', href: '/faq' },
];

export default function RichTextBlogEditor({
  value,
  onChange,
  placeholder = 'Write your article here... Use H2/H3 headings, lists, internal product links, and inline images with alt text.',
}: RichTextBlogEditorProps) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');

  // Link dialog state
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkType, setLinkType] = useState<'internal' | 'external'>('internal');
  const [linkError, setLinkError] = useState<string | null>(null);
  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null);

  // Image dialog state
  const [imageOpen, setImageOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  // Track last emitted HTML to avoid cursor reset on controlled updates
  const lastEmittedRef = useRef<string>('');

  const initialHtml = useMemo(() => legacyTextToHtml(value), []); // eslint-disable-line react-hooks/exhaustive-deps

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: false,
        underline: false,
      }),
      Underline,
      LinkExtension.configure({
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {},
        validate: (href) => /^(\/|#|https?:\/\/|mailto:|tel:)/i.test(href),
      }),
      BlogImage,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class:
          'blog-content min-h-[340px] max-h-[540px] overflow-y-auto px-5 py-4 focus:outline-none text-slate-800',
      },
      // Ensure pasted <h1> tags downgrade cleanly to <h2>
      transformPastedHTML(html) {
        return html
          .replace(/<h1(\b[^>]*)>/gi, '<h2$1>')
          .replace(/<\/h1>/gi, '</h2>');
      },
    },
    onUpdate({ editor: instance }) {
      const html = instance.getHTML();
      lastEmittedRef.current = html;
      onChange(html);
    },
  });

  // Sync external resets or loading a different blog into Edit modal
  useEffect(() => {
    if (!editor) return;
    if (value === lastEmittedRef.current) return;

    const normalized = value ? legacyTextToHtml(value) : '';
    const current = editor.getHTML();
    if (normalized !== current && !(normalized === '' && current === '<p></p>')) {
      editor.commands.setContent(normalized || '<p></p>', { emitUpdate: false });
      lastEmittedRef.current = value;
    }
  }, [value, editor]);

  const previewData = useMemo(() => {
    const rawHtml = editor ? editor.getHTML() : legacyTextToHtml(value);
    const { html, toc } = addHeadingIdsAndExtractToc(
      rawHtml.replace(/<table([\s\S]*?)<\/table>/gi, '<div class="blog-table-wrap"><table$1</table></div>')
    );
    return { html, toc };
  }, [editor, mode, value]); // eslint-disable-line react-hooks/exhaustive-deps

  const openLinkModal = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    savedSelectionRef.current = { from, to };
    const selectedText = editor.state.doc.textBetween(from, to, ' ');
    const attrs = editor.getAttributes('link');
    const existingHref = attrs?.href || '';

    setLinkUrl(existingHref);
    setLinkText(selectedText);
    setLinkType(existingHref && isExternalHref(existingHref) ? 'external' : 'internal');
    setLinkError(null);
    setLinkOpen(true);
  };

  const applyLink = () => {
    if (!editor) return;
    const trimmedUrl = linkUrl.trim();
    if (!trimmedUrl) {
      setLinkError('Please enter a URL (e.g. /products/yellow-pumpkin-shrimp or https://...).');
      return;
    }
    if (!/^(\/|#|https?:\/\/|mailto:|tel:)/i.test(trimmedUrl)) {
      setLinkError('URL must start with /, #, https://, http://, mailto:, or tel:.');
      return;
    }

    const isExternal = linkType === 'external' || isExternalHref(trimmedUrl);
    const linkAttrs = isExternal
      ? { href: trimmedUrl, target: '_blank', rel: 'noopener noreferrer' }
      : { href: trimmedUrl, target: null, rel: null };

    const sel = savedSelectionRef.current;
    if (sel) {
      editor.chain().focus().setTextSelection(sel).run();
    } else {
      editor.chain().focus().run();
    }

    const trimmedText = linkText.trim();
    const hasSelection = sel ? sel.to > sel.from : !editor.state.selection.empty;

    if (trimmedText) {
      const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const escapedHref = trimmedUrl.replace(/"/g, '&quot;');
      const escapedText = trimmedText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      editor
        .chain()
        .focus()
        .insertContent(`<a href="${escapedHref}"${targetAttr}>${escapedText}</a>`)
        .run();
    } else if (hasSelection) {
      editor.chain().focus().extendMarkRange('link').setLink(linkAttrs).run();
    } else {
      const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const escapedHref = trimmedUrl.replace(/"/g, '&quot;');
      editor
        .chain()
        .focus()
        .insertContent(`<a href="${escapedHref}"${targetAttr}>${escapedHref}</a>`)
        .run();
    }

    setLinkOpen(false);
  };

  const removeLink = () => {
    if (!editor) return;
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkOpen(false);
  };

  const openImageModal = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    savedSelectionRef.current = { from, to };
    setImageUrl('');
    setImageAlt('');
    setImageCaption('');
    setImageError(null);
    setImageUploadError(null);
    setImageOpen(true);
  };

  const insertImage = () => {
    if (!editor) return;
    const trimmedUrl = imageUrl.trim();
    const trimmedAlt = imageAlt.trim();

    if (!trimmedUrl) {
      setImageError('Please upload an image or paste an R2/HTTPS image URL.');
      return;
    }
    if (!/^(\/|https?:\/\/)/i.test(trimmedUrl)) {
      setImageError('Image URL must start with https://, http://, or /.');
      return;
    }
    if (!trimmedAlt) {
      setImageError('Alt Text is required for SEO and accessibility.');
      return;
    }

    const sel = savedSelectionRef.current;
    if (sel) {
      editor.chain().focus().setTextSelection(sel.to).run();
    }

    editor
      .chain()
      .focus()
      .setBlogImage({
        src: trimmedUrl,
        alt: trimmedAlt,
        caption: imageCaption.trim(),
      })
      .run();

    setImageOpen(false);
  };

  const btnClass = (active = false) =>
    `h-8 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors border cursor-pointer ${
      active
        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
        : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
    }`;

  const activeHeading = editor?.isActive('heading', { level: 2 })
    ? 'h2'
    : editor?.isActive('heading', { level: 3 })
      ? 'h3'
      : editor?.isActive('heading', { level: 4 })
        ? 'h4'
        : 'p';

  const wordCount = useMemo(() => {
    const text = (editor?.getText() || '').trim();
    return text ? text.split(/\s+/).length : 0;
  }, [value, editor]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden">
      {/* Top Toolbar */}
      <div className="border-b border-blue-100 bg-slate-50/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Heading selector (Paragraph / H2 / H3 / H4 — NO H1) */}
          <select
            aria-label="Text style"
            disabled={mode === 'preview' || !editor}
            value={activeHeading}
            onChange={(e) => {
              if (!editor) return;
              const val = e.target.value;
              if (val === 'p') editor.chain().focus().setParagraph().run();
              else if (val === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
              else if (val === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
              else if (val === 'h4') editor.chain().focus().toggleHeading({ level: 4 }).run();
            }}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
          >
            <option value="p">Paragraph</option>
            <option value="h2">Heading 2 (H2)</option>
            <option value="h3">Heading 3 (H3)</option>
            <option value="h4">Heading 4 (H4)</option>
          </select>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          {/* Quick heading pills */}
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
            className={btnClass(activeHeading === 'h2')}
            title="Heading 2 (H2)"
          >
            H2
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
            className={btnClass(activeHeading === 'h3')}
            title="Heading 3 (H3)"
          >
            H3
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 4 }).run()}
            className={btnClass(activeHeading === 'h4')}
            title="Heading 4 (H4)"
          >
            H4
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          {/* Formatting */}
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className={btnClass(editor?.isActive('bold'))}
            title="Bold"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className={btnClass(editor?.isActive('italic'))}
            title="Italic"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            className={btnClass(editor?.isActive('underline'))}
            title="Underline"
          >
            <UnderlineIcon className="h-3.5 w-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          {/* Lists, Blockquote, Table, HR */}
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className={btnClass(editor?.isActive('bulletList'))}
            title="Bullet List"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className={btnClass(editor?.isActive('orderedList'))}
            title="Numbered List"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            className={btnClass(editor?.isActive('blockquote'))}
            title="Blockquote"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() =>
              editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            className={btnClass(editor?.isActive('table'))}
            title="Insert 3x3 Table"
          >
            <TableIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={() => editor?.chain().focus().setHorizontalRule().run()}
            className={btnClass(false)}
            title="Horizontal Rule"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          {/* Link & Inline Image */}
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={openLinkModal}
            className={btnClass(editor?.isActive('link'))}
            title="Insert / Edit Link"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Link</span>
          </button>
          {editor?.isActive('link') && mode === 'write' && (
            <button
              type="button"
              onClick={removeLink}
              className={btnClass(false)}
              title="Remove Link"
            >
              <Unlink className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={mode === 'preview' || !editor}
            onClick={openImageModal}
            className="h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50"
            title="Insert Inline Image (Cloudflare R2 or URL)"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Image</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          <button
            type="button"
            disabled={mode === 'preview' || !editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
            className={`${btnClass(false)} disabled:opacity-40`}
            title="Undo"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview' || !editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
            className={`${btnClass(false)} disabled:opacity-40`}
            title="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Write / Preview toggle */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMode('write')}
            className={`h-7 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'write'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenLine className="h-3.5 w-3.5" /> Write
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`h-7 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'preview'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="h-3.5 w-3.5" /> Preview
          </button>
        </div>
      </div>

      {/* Contextual Table Controls */}
      {mode === 'write' && editor?.isActive('table') && (
        <div className="bg-blue-50/70 border-b border-blue-100 px-3 py-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-blue-700">Table tools:</span>
          <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()} className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100 cursor-pointer">+ Row</button>
          <button type="button" onClick={() => editor.chain().focus().deleteRow().run()} className="px-2 py-0.5 rounded bg-white border border-blue-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer">- Row</button>
          <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()} className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100 cursor-pointer">+ Column</button>
          <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()} className="px-2 py-0.5 rounded bg-white border border-blue-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer">- Column</button>
          <button type="button" onClick={() => editor.chain().focus().deleteTable().run()} className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 inline-flex items-center gap-1 cursor-pointer">
            <Trash2 className="h-3 w-3" /> Delete Table
          </button>
        </div>
      )}

      {/* Editor Body or Live Preview */}
      {mode === 'write' ? (
        <div className="bg-white">
          <EditorContent editor={editor} />
        </div>
      ) : (
        <div className="min-h-[340px] max-h-[540px] overflow-y-auto px-5 py-5 bg-slate-50/40">
          {previewData.toc.length >= 2 && (
            <div className="mb-6 rounded-2xl border border-blue-100 bg-white p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-600 mb-2">
                Preview: Auto Table of Contents
              </p>
              <ol className="list-decimal list-inside space-y-1 text-sm text-slate-700">
                {previewData.toc.map((item) => (
                  <li key={item.id}>{item.text}</li>
                ))}
              </ol>
            </div>
          )}
          <div
            className="blog-content"
            dangerouslySetInnerHTML={{
              __html:
                previewData.html ||
                '<p class="text-slate-400 italic">Nothing to preview yet.</p>',
            }}
          />
        </div>
      )}

      {/* Footer Status Bar */}
      <div className="border-t border-blue-100 bg-slate-50/70 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Semantic HTML saved • Body H1 automatically blocked/downgraded to H2 • Internal links: <code className="bg-slate-200/70 px-1 rounded">/products/&lt;slug&gt;</code> &amp; <code className="bg-slate-200/70 px-1 rounded">/categories/&lt;slug&gt;</code>
        </span>
        <span className="font-bold text-slate-600">
          {wordCount} words • ~{Math.max(1, Math.ceil(wordCount / 200))} min read
        </span>
      </div>

      {/* Link Modal */}
      {linkOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-blue-100 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Link2 className="h-4 w-4 text-blue-600" /> Insert / Edit Link
              </h3>
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                className="h-8 w-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Link Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLinkType('internal')}
                    className={`h-9 rounded-xl border text-xs font-bold cursor-pointer ${
                      linkType === 'internal'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Internal Link (same tab)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkType('external')}
                    className={`h-9 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                      linkType === 'external'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    External <ExternalLink className="h-3 w-3" /> (new tab)
                  </button>
                </div>
                {linkType === 'external' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Automatically adds <code>target=&quot;_blank&quot; rel=&quot;noopener noreferrer&quot;</code>.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">URL *</label>
                <input
                  type="text"
                  value={linkUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setLinkUrl(nextUrl);
                    if (isExternalHref(nextUrl)) setLinkType('external');
                    else if (nextUrl.startsWith('/')) setLinkType('internal');
                    setLinkError(null);
                  }}
                  placeholder={
                    linkType === 'internal'
                      ? '/products/blue-moscow-guppy'
                      : 'https://example.com/resource'
                  }
                  className="w-full h-10 px-3 rounded-xl border border-blue-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Anchor Text</label>
                <input
                  type="text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  placeholder="e.g. buy Blue Moscow Guppy online"
                  className="w-full h-10 px-3 rounded-xl border border-blue-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 space-y-2">
                <p className="text-[11px] font-bold text-blue-800">
                  NeoBlue Internal Link Helper
                </p>
                <p className="text-[11px] text-blue-700">
                  Products: <code>/products/&lt;slug&gt;</code> &nbsp;•&nbsp; Categories:{' '}
                  <code>/categories/&lt;slug&gt;</code>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INTERNAL_LINKS.map((item) => (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => {
                        setLinkUrl(item.href);
                        setLinkType('internal');
                        if (!linkText) setLinkText(item.label);
                      }}
                      className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100 cursor-pointer"
                    >
                      {item.label} ({item.href})
                    </button>
                  ))}
                </div>
              </div>

              {linkError && (
                <p className="text-xs text-rose-600 font-semibold flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5" /> {linkError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              {editor?.isActive('link') ? (
                <button
                  type="button"
                  onClick={removeLink}
                  className="h-9 px-3 rounded-full border border-rose-200 text-rose-600 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                >
                  Remove Link
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  className="h-9 px-4 rounded-full border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={applyLink}
                  className="h-9 px-5 rounded-full bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
                >
                  Apply Link
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Image Modal */}
      {imageOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-blue-100 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ImagePlus className="h-4 w-4 text-emerald-600" /> Insert Inline Image
              </h3>
              <button
                type="button"
                onClick={() => setImageOpen(false)}
                className="h-8 w-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Upload via Cloudflare R2 */}
              <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/40 p-3 flex flex-col items-start gap-2">
                <ImageKitUploadWidget
                  folder="/blogs"
                  options={{ multiple: false, resourceType: 'image' }}
                  onSuccess={(result: any) => {
                    const secureUrl = result?.info?.secure_url;
                    if (secureUrl) {
                      setImageUrl(String(secureUrl));
                      setImageUploadError(null);
                      setImageError(null);
                    }
                  }}
                  onError={(err: any) => {
                    setImageUploadError(
                      err?.message || 'Cloudflare R2 upload unavailable. Paste an image URL below.'
                    );
                  }}
                >
                  {({ open, isUploading }) => (
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => {
                        setImageUploadError(null);
                        open();
                      }}
                      className="h-9 px-4 rounded-full bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <UploadCloud className="h-4 w-4" />
                      {isUploading ? 'Uploading to R2...' : 'Upload via Cloudflare R2'}
                    </button>
                  )}
                </ImageKitUploadWidget>
                <p className="text-[11px] text-slate-500">
                  Uploads directly to Cloudflare R2 (<code>/blogs</code>) or paste an R2 URL below.
                </p>
                {imageUploadError && (
                  <p className="text-[11px] text-amber-700 font-semibold">{imageUploadError}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Image URL (Cloudflare R2 / HTTPS) *
                </label>
                <input
                  type="url"
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setImageError(null);
                  }}
                  placeholder="https://pub-....r2.dev/blogs/your-image.jpg"
                  className="w-full h-10 px-3 rounded-xl border border-blue-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {imageUrl && (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                  <img
                    src={imageUrl}
                    alt={imageAlt || 'Preview'}
                    className="w-full max-h-40 object-contain"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Alt Text (Required for SEO) *
                </label>
                <input
                  type="text"
                  value={imageAlt}
                  onChange={(e) => {
                    setImageAlt(e.target.value);
                    setImageError(null);
                  }}
                  placeholder="e.g. Live guppies packed in oxygenated fish shipping bag"
                  className="w-full h-10 px-3 rounded-xl border border-blue-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Caption (Optional)
                </label>
                <input
                  type="text"
                  value={imageCaption}
                  onChange={(e) => setImageCaption(e.target.value)}
                  placeholder="Shown centered below the image"
                  className="w-full h-10 px-3 rounded-xl border border-blue-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {imageError && (
                <p className="text-xs text-rose-600 font-semibold flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5" /> {imageError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setImageOpen(false)}
                className="h-9 px-4 rounded-full border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={insertImage}
                className="h-9 px-5 rounded-full bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Insert Image
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
