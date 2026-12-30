"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  X,
  Plus,
  BookOpen,
  Trash2,
  ExternalLink,
  Search,
  HelpCircle,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import ImageKitUploadWidget from '@/app/components/ImageKitUploadWidget';
import RichTextBlogEditor from '@/app/components/RichTextBlogEditor';
import { apiClient } from '@/lib/api-client';
import { BLOG_CATEGORY_PRESETS, slugifyHeading } from '@/lib/utils/blogContent';

type FaqItem = { question: string; answer: string };

type CategoryOption = {
  _id: string;
  name: string;
  slug: string;
};

type AdminBlog = {
  _id: string;
  title: string;
  slug: string;
  excerpt: string;
  content?: string;
  coverImage: string;
  coverImageAlt?: string;
  galleryImages: string[];
  keywords: string[];
  author: string;
  category?: CategoryOption | string | null;
  faqs?: FaqItem[];
  seoTitle?: string;
  seoDescription?: string;
  featured: boolean;
  isPublished: boolean;
  publishedAt?: string;
  readTime: number;
  views?: number;
  createdAt?: string;
  updatedAt?: string;
};

type BlogFormState = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  coverImageAlt: string;
  galleryImages: string[];
  keywords: string;
  author: string;
  category: string;
  seoTitle: string;
  seoDescription: string;
  faqs: FaqItem[];
  featured: boolean;
  isPublished: boolean;
  publishedAt: string;
  readTime: string;
};

const SEO_TITLE_MAX = 49;
const SEO_DESC_MAX = 155;

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const getLocalDatetimeString = (dateInput?: string | Date) => {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return getLocalDatetimeString(new Date());
  const pad = (num: number) => String(num).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const emptyForm = (): BlogFormState => ({
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  coverImage: '',
  coverImageAlt: '',
  galleryImages: [],
  keywords: '',
  author: 'Neoblue Team',
  category: '',
  seoTitle: '',
  seoDescription: '',
  faqs: [],
  featured: false,
  isPublished: true,
  publishedAt: getLocalDatetimeString(),
  readTime: '5',
});

function resolveCategorySelectValue(
  category: AdminBlog['category'],
  dbCategories: CategoryOption[]
): string {
  if (!category) return '';
  if (typeof category === 'object' && category !== null) {
    return category._id || category.name || '';
  }
  const match = dbCategories.find((c) => c._id === category || c.slug === category || c.name === category);
  return match ? match._id : String(category);
}

function SeoCounter({ current, max, label }: { current: number; max: number; label: string }) {
  const over = current > max;
  const good = current > 0 && current <= max;
  return (
    <span
      className={`text-[11px] font-bold tabular-nums ${
        over ? 'text-rose-600' : good ? 'text-emerald-600' : 'text-slate-500'
      }`}
    >
      {label}: {current} / {max}
    </span>
  );
}

function FaqRepeater({
  faqs,
  onChange,
}: {
  faqs: FaqItem[];
  onChange: (next: FaqItem[]) => void;
}) {
  const addRow = () => onChange([...faqs, { question: '', answer: '' }]);
  const removeRow = (index: number) => onChange(faqs.filter((_, i) => i !== index));
  const updateRow = (index: number, field: 'question' | 'answer', val: string) => {
    onChange(faqs.map((item, i) => (i === index ? { ...item, [field]: val } : item)));
  };

  return (
    <div className="rounded-2xl border border-blue-100 bg-slate-50/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <HelpCircle className="h-4 w-4 text-blue-600" /> FAQs (Optional — renders FAQ section &amp; FAQPage JSON-LD)
          </p>
          <p className="text-xs text-slate-500">
            Add common reader questions to win rich FAQ schema snippets on Google.
          </p>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="h-9 px-3.5 rounded-full border border-blue-200 bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Add FAQ
        </button>
      </div>

      {faqs.length === 0 ? (
        <p className="text-xs text-slate-400 italic">No FAQs added yet.</p>
      ) : (
        <div className="space-y-3">
          {faqs.map((item, idx) => (
            <div key={idx} className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  FAQ #{idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  className="text-xs text-rose-600 hover:text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
              <input
                type="text"
                value={item.question}
                onChange={(e) => updateRow(idx, 'question', e.target.value)}
                placeholder="Question (e.g. Can I buy live fish online in India with COD?)"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                value={item.answer}
                onChange={(e) => updateRow(idx, 'answer', e.target.value)}
                rows={2}
                placeholder="Clear, concise answer..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AdminBlogListImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth === 0) {
      setFailed(true);
    }
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-32 rounded-2xl border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-400 font-medium">
        Cover image unavailable ({src ? 'failed to load' : 'none'})
      </div>
    );
  }
  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="w-full max-h-72 object-cover rounded-2xl border border-blue-100"
    />
  );
}

export default function AdminBlogsPage() {
  const [blogs, setBlogs] = useState<AdminBlog[]>([]);
  const [dbCategories, setDbCategories] = useState<CategoryOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [createForm, setCreateForm] = useState<BlogFormState>(emptyForm);
  const [createSlugEdited, setCreateSlugEdited] = useState(false);
  const [createEditorKey, setCreateEditorKey] = useState(0);
  const [isCreating, setIsCreating] = useState(false);

  const [editingBlog, setEditingBlog] = useState<AdminBlog | null>(null);
  const [editForm, setEditForm] = useState<BlogFormState | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editEditorKey, setEditEditorKey] = useState(0);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const categoryOptions = useMemo(() => {
    const items: Array<{ value: string; label: string }> = [];
    const seenSlugs = new Set<string>();

    for (const cat of dbCategories) {
      const slug = cat.slug || slugifyHeading(cat.name);
      if (seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);
      items.push({ value: cat._id, label: cat.name });
    }

    for (const preset of BLOG_CATEGORY_PRESETS) {
      const slug = slugifyHeading(preset);
      if (seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);
      items.push({ value: preset, label: preset });
    }

    return items;
  }, [dbCategories]);

  const loadBlogs = async () => {
    try {
      setIsLoading(true);
      const response = (await apiClient.getBlogs({ limit: 100 })) as any;
      const list = response?.blogs ?? response?.data?.blogs ?? [];
      setBlogs(Array.isArray(list) ? list : []);
    } catch {
      setBlogs([]);
      setMessage({ type: 'error', text: 'Failed to load blogs' });
    } finally {
      setIsLoading(false);
    }
  };

  const loadCategories = async () => {
    try {
      const res = await fetch('/api/blogs/categories?active=false');
      if (!res.ok) return;
      const data = await res.json();
      const payload = data?.data ?? data;
      if (Array.isArray(payload?.categories)) {
        setDbCategories(payload.categories);
      }
    } catch {
      // Preset category options still work even if fetch fails
    }
  };

  useEffect(() => {
    loadBlogs();
    loadCategories();
  }, []);

  const featuredCount = useMemo(() => blogs.filter((blog) => blog.featured).length, [blogs]);
  const publishedCount = useMemo(() => blogs.filter((blog) => blog.isPublished).length, [blogs]);

  const handleCreate = async () => {
    try {
      setMessage(null);
      setIsCreating(true);

      await apiClient.createBlog({
        ...createForm,
        slug: createForm.slug || slugify(createForm.title),
        keywords: createForm.keywords,
        galleryImages: createForm.galleryImages,
        category: createForm.category || null,
        faqs: createForm.faqs.filter((f) => f.question.trim() && f.answer.trim()),
        readTime: Number(createForm.readTime) || 5,
      });

      setCreateForm(emptyForm());
      setCreateSlugEdited(false);
      setCreateEditorKey((k) => k + 1);
      await Promise.all([loadBlogs(), loadCategories()]);
      setMessage({ type: 'success', text: 'Blog created successfully' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to create blog' });
    } finally {
      setIsCreating(false);
    }
  };

  const openEditBlog = async (blog: AdminBlog) => {
    setEditingBlog(blog);
    setEditLoading(true);
    setMessage(null);

    try {
      // Fetch full blog document including `content` (list endpoint omits `content`)
      const res = (await apiClient.request(`/blogs/${blog._id}?noView=1`)) as any;
      const fullBlog: AdminBlog = res?.blog ?? res?.data?.blog ?? blog;

      setEditingBlog(fullBlog);
      setEditForm({
        title: fullBlog.title || '',
        slug: fullBlog.slug || '',
        excerpt: fullBlog.excerpt || '',
        content: fullBlog.content || '',
        coverImage: fullBlog.coverImage || '',
        coverImageAlt: fullBlog.coverImageAlt || '',
        galleryImages: [...(fullBlog.galleryImages ?? [])],
        keywords: (fullBlog.keywords ?? []).join(', '),
        author: fullBlog.author || 'Neoblue Team',
        category: resolveCategorySelectValue(fullBlog.category, dbCategories),
        seoTitle: fullBlog.seoTitle || '',
        seoDescription: fullBlog.seoDescription || '',
        faqs: Array.isArray(fullBlog.faqs)
          ? fullBlog.faqs.map((f) => ({ question: f.question || '', answer: f.answer || '' }))
          : [],
        featured: Boolean(fullBlog.featured),
        isPublished: fullBlog.isPublished !== false,
        publishedAt: getLocalDatetimeString(fullBlog.publishedAt || fullBlog.createdAt),
        readTime: String(fullBlog.readTime ?? 5),
      });
      setEditEditorKey((k) => k + 1);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Failed to load full article content for editing.',
      });
      setEditingBlog(null);
      setEditForm(null);
    } finally {
      setEditLoading(false);
    }
  };

  const closeEditBlog = () => {
    setEditingBlog(null);
    setEditForm(null);
    setEditLoading(false);
    setIsSavingEdit(false);
  };

  const saveEditedBlog = async () => {
    if (!editingBlog || !editForm) return;

    try {
      setMessage(null);
      setIsSavingEdit(true);
      await apiClient.updateBlog(editingBlog._id, {
        ...editForm,
        // Preserve existing slug unless admin changed it explicitly
        slug: editForm.slug.trim() || editingBlog.slug,
        keywords: editForm.keywords,
        galleryImages: editForm.galleryImages,
        category: editForm.category || null,
        faqs: editForm.faqs.filter((f) => f.question.trim() && f.answer.trim()),
        readTime: Number(editForm.readTime) || 5,
      });
      await Promise.all([loadBlogs(), loadCategories()]);
      setMessage({ type: 'success', text: 'Blog updated successfully' });
      closeEditBlog();
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to update blog' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const deleteBlog = async (blogId: string) => {
    const confirmed = window.confirm('Delete this blog post?');
    if (!confirmed) return;

    try {
      setMessage(null);
      await apiClient.deleteBlog(blogId);
      setBlogs((current) => current.filter((blog) => blog._id !== blogId));
      setMessage({ type: 'success', text: 'Blog deleted successfully' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to delete blog' });
    }
  };

  const addEditGalleryImage = (imageUrl: string) => {
    setEditForm((current) => {
      if (!current || current.galleryImages.includes(imageUrl)) return current;
      return { ...current, galleryImages: [...current.galleryImages, imageUrl] };
    });
  };

  const removeEditGalleryImage = (imageUrl: string) => {
    setEditForm((current) => {
      if (!current) return current;
      return { ...current, galleryImages: current.galleryImages.filter((image) => image !== imageUrl) };
    });
  };

  const addCreateGalleryImage = (imageUrl: string) => {
    setCreateForm((current) => {
      if (current.galleryImages.includes(imageUrl)) return current;
      return { ...current, galleryImages: [...current.galleryImages, imageUrl] };
    });
  };

  const removeCreateGalleryImage = (imageUrl: string) => {
    setCreateForm((current) => ({
      ...current,
      galleryImages: current.galleryImages.filter((image) => image !== imageUrl),
    }));
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600 mb-2">Content</p>
        <h1 className="text-3xl md:text-4xl font-black tracking-tight">Blog Articles</h1>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-blue-100 p-5">
          <p className="text-sm text-slate-500">Total Blogs</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{blogs.length}</p>
        </div>
        <div className="rounded-2xl bg-white border border-blue-100 p-5">
          <p className="text-sm text-slate-500">Published</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{publishedCount}</p>
        </div>
        <div className="rounded-2xl bg-white border border-blue-100 p-5">
          <p className="text-sm text-slate-500">Featured</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{featuredCount}</p>
        </div>
      </section>

      {message && (
        <div
          className={`rounded-2xl border px-5 py-4 text-sm font-medium flex items-center gap-2 ${
            message.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-blue-200 bg-blue-50 text-blue-700'
          }`}
        >
          {message.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* CREATE BLOG FORM */}
      <section className="rounded-3xl bg-white border border-blue-100 p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <BookOpen className="h-5 w-5 text-blue-600" />
          <h2 className="text-xl font-black tracking-tight">Add Blog</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600">Title (single H1 on page) *</label>
            <input
              className="w-full h-12 text-base px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. How to Set Up a Planted Aquarium in India"
              value={createForm.title}
              onChange={(event) => {
                const nextTitle = event.target.value;
                setCreateForm((current) => ({
                  ...current,
                  title: nextTitle,
                  slug: createSlugEdited ? current.slug : slugify(nextTitle),
                }));
              }}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600">URL Slug</label>
            <input
              className="w-full h-12 text-base px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="auto-generated-from-title"
              value={createForm.slug}
              onChange={(event) => {
                setCreateSlugEdited(true);
                setCreateForm((current) => ({ ...current, slug: event.target.value }));
              }}
            />
            <p className="text-[11px] text-slate-400">Preview: /blog/{createForm.slug || 'your-post-slug'}</p>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600">Category</label>
            <select
              className="w-full h-12 text-sm px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
              value={createForm.category}
              onChange={(event) => setCreateForm((current) => ({ ...current, category: event.target.value }))}
            >
              <option value="">Select category (optional)</option>
              {categoryOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Author</label>
              <input
                className="w-full h-12 text-sm px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Author"
                value={createForm.author}
                onChange={(event) => setCreateForm((current) => ({ ...current, author: event.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-600">Read Time (min)</label>
              <input
                className="w-full h-12 text-sm px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="5"
                type="number"
                min={1}
                value={createForm.readTime}
                onChange={(event) => setCreateForm((current) => ({ ...current, readTime: event.target.value }))}
              />
            </div>
          </div>

          <div className="md:col-span-2 flex flex-col gap-1 rounded-2xl border border-blue-100 bg-blue-50/20 p-3">
            <label className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
              Publish Date &amp; Time (Schedule future blogs)
            </label>
            <input
              type="datetime-local"
              className="h-11 text-base px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
              value={createForm.publishedAt}
              onChange={(event) => setCreateForm((current) => ({ ...current, publishedAt: event.target.value }))}
            />
          </div>

          <div className="md:col-span-2 space-y-1">
            <label className="text-xs font-bold text-slate-600">Excerpt (short summary) *</label>
            <input
              className="w-full h-12 text-base px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="1–2 sentence intro shown on blog cards and article lead..."
              value={createForm.excerpt}
              onChange={(event) => setCreateForm((current) => ({ ...current, excerpt: event.target.value }))}
            />
          </div>
        </div>

        {/* Rich Text Content Editor */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-600">Article Content *</label>
          <RichTextBlogEditor
            key={createEditorKey}
            value={createForm.content}
            onChange={(html) => setCreateForm((current) => ({ ...current, content: html }))}
          />
        </div>

        {/* SEO Fields */}
        <div className="rounded-2xl border border-blue-100 bg-blue-50/30 p-4 space-y-3">
          <p className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <Search className="h-4 w-4 text-blue-600" /> Search Engine Optimization (SEO)
          </p>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">SEO Title</label>
              <SeoCounter current={createForm.seoTitle.length} max={SEO_TITLE_MAX} label="Chars" />
            </div>
            <input
              className="w-full h-11 text-sm px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. How to Buy Live Fish Online in India"
              value={createForm.seoTitle}
              onChange={(event) => setCreateForm((current) => ({ ...current, seoTitle: event.target.value }))}
            />
            <p className="text-[11px] text-slate-500">
              <code> | NeoBlue</code> is appended automatically — keep under {SEO_TITLE_MAX} chars so Google displays the full title cleanly.
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">SEO Description</label>
              <SeoCounter current={createForm.seoDescription.length} max={SEO_DESC_MAX} label="Chars" />
            </div>
            <textarea
              rows={2}
              className="w-full text-sm px-4 py-2.5 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Write a clear summary (135–155 chars) shown on Google search results..."
              value={createForm.seoDescription}
              onChange={(event) => setCreateForm((current) => ({ ...current, seoDescription: event.target.value }))}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Keywords (comma-separated)</label>
            <input
              className="w-full h-11 text-sm px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="live fish india, aquarium guide, guppy care"
              value={createForm.keywords}
              onChange={(event) => setCreateForm((current) => ({ ...current, keywords: event.target.value }))}
            />
          </div>
        </div>

        {/* Cover & Gallery */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
            <p className="text-sm font-semibold text-slate-700">Cover Image *</p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <ImageKitUploadWidget
                folder="/blogs"
                options={{ multiple: false, resourceType: 'image' }}
                onSuccess={(result: any) => {
                  const secureUrl = result?.info?.secure_url;
                  if (secureUrl) {
                    setCreateForm((current) => ({ ...current, coverImage: String(secureUrl) }));
                  }
                }}
              >
                {({ open, isUploading }) => (
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => open()}
                    className="h-11 shrink-0 px-4 rounded-full border border-blue-200 bg-white text-blue-700 font-semibold hover:bg-blue-50 cursor-pointer disabled:opacity-60"
                  >
                    {isUploading ? 'Uploading...' : 'Upload Cover'}
                  </button>
                )}
              </ImageKitUploadWidget>
              <input
                type="text"
                className="flex-1 h-11 text-sm px-3 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Cover Image Alt Text (for SEO)"
                value={createForm.coverImageAlt}
                onChange={(event) => setCreateForm((current) => ({ ...current, coverImageAlt: event.target.value }))}
              />
            </div>
            <input
              type="url"
              className="w-full h-10 text-xs px-3 rounded-xl border border-blue-100 bg-white outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Or paste Cloudflare R2 cover image URL directly..."
              value={createForm.coverImage}
              onChange={(event) => setCreateForm((current) => ({ ...current, coverImage: event.target.value }))}
            />
            {createForm.coverImage && (
              <img
                src={createForm.coverImage}
                alt={createForm.coverImageAlt || 'Cover preview'}
                className="w-full h-48 object-cover rounded-2xl border border-blue-100"
              />
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
            <p className="text-sm font-semibold text-slate-700">Gallery Images (Optional)</p>
            <ImageKitUploadWidget
              folder="/blogs"
              options={{ multiple: true, resourceType: 'image' }}
              onSuccess={(result: any) => {
                const secureUrl = result?.info?.secure_url;
                if (secureUrl) {
                  addCreateGalleryImage(String(secureUrl));
                }
              }}
            >
              {({ open }) => (
                <button
                  type="button"
                  onClick={() => open()}
                  className="h-11 w-full sm:w-auto px-4 rounded-full border border-blue-200 bg-white text-blue-700 font-semibold hover:bg-blue-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Add Gallery Image
                </button>
              )}
            </ImageKitUploadWidget>
            <div className="grid grid-cols-2 gap-3">
              {createForm.galleryImages.map((image) => (
                <div key={image} className="relative rounded-xl overflow-hidden border border-blue-100">
                  <img src={image} alt="Gallery preview" className="w-full h-28 object-cover" />
                  <button
                    type="button"
                    onClick={() => removeCreateGalleryImage(image)}
                    className="absolute top-2 right-2 h-7 w-7 rounded-full bg-slate-950/80 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* FAQs Repeater */}
        <FaqRepeater
          faqs={createForm.faqs}
          onChange={(next) => setCreateForm((current) => ({ ...current, faqs: next }))}
        />

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={createForm.featured}
              onChange={(event) => setCreateForm((current) => ({ ...current, featured: event.target.checked }))}
              className="h-4 w-4 accent-blue-500"
            />
            Featured
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={createForm.isPublished}
              onChange={(event) => setCreateForm((current) => ({ ...current, isPublished: event.target.checked }))}
              className="h-4 w-4 accent-blue-500"
            />
            Published
          </label>
          <button
            disabled={isCreating}
            onClick={handleCreate}
            className="h-11 w-full sm:w-auto px-6 rounded-full bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {isCreating ? 'Saving...' : 'Create Blog'}
          </button>
        </div>
      </section>

      {/* BLOG LIST */}
      <div className="space-y-3">
        {isLoading && (
          <div className="rounded-2xl bg-white border border-blue-100 p-8 text-center text-slate-600">
            Loading blogs...
          </div>
        )}

        {!isLoading &&
          blogs.map((blog) => {
            const catLabel =
              typeof blog.category === 'object' && blog.category !== null ? blog.category.name : null;
            return (
              <article key={blog._id} className="rounded-2xl bg-white border border-blue-100 p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      {blog.featured && (
                        <span className="text-xs font-bold uppercase tracking-wider rounded-full bg-blue-600 text-white px-3 py-1">
                          Featured
                        </span>
                      )}
                      <span className="text-xs font-bold uppercase tracking-wider rounded-full bg-slate-100 text-slate-700 px-3 py-1">
                        {blog.isPublished ? 'Published' : 'Draft'}
                      </span>
                      {catLabel && (
                        <span className="text-xs font-bold rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-1">
                          {catLabel}
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-slate-900 text-lg">{blog.title}</p>
                    <p className="text-sm text-slate-600 mt-1">{blog.excerpt}</p>
                    <p className="text-xs text-slate-500 mt-2">
                      /blog/{blog.slug} • {blog.author} • {blog.readTime} min read
                      {blog.publishedAt && new Date(blog.publishedAt) > new Date() && (
                        <span className="ml-2 font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md">
                          Scheduled: {new Date(blog.publishedAt).toLocaleString()}
                        </span>
                      )}
                      {blog.publishedAt && new Date(blog.publishedAt) <= new Date() && (
                        <span className="ml-2 font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                          Published: {new Date(blog.publishedAt).toLocaleString()}
                        </span>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {(blog.keywords ?? []).map((keyword) => (
                        <span
                          key={keyword}
                          className="text-xs rounded-full bg-blue-50 border border-blue-100 text-blue-700 px-3 py-1"
                        >
                          {keyword}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {blog.isPublished && (
                      <Link
                        href={`/blog/${blog.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3.5 rounded-full border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 text-sm"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View
                      </Link>
                    )}
                    <button
                      onClick={() => openEditBlog(blog)}
                      className="h-9 px-4 rounded-full border border-blue-200 text-blue-700 font-semibold hover:bg-blue-50 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => deleteBlog(blog._id)}
                      className="h-9 px-4 rounded-full border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <AdminBlogListImage src={blog.coverImage} alt={blog.coverImageAlt || blog.title} />
              </article>
            );
          })}

        {!isLoading && blogs.length === 0 && (
          <div className="rounded-2xl bg-white border border-blue-100 p-8 text-center text-slate-600">
            No blogs found.
          </div>
        )}
      </div>

      {/* EDIT BLOG MODAL */}
      {editingBlog && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 px-0 sm:px-4 py-0 sm:py-6">
          <div className="w-full sm:max-w-5xl max-h-[95vh] sm:max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-blue-100">
            <div className="sticky top-0 z-20 flex items-center justify-between border-b border-blue-100 bg-white px-4 sm:px-6 py-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600 mb-1">
                  Edit Blog
                </p>
                <h2 className="text-lg sm:text-2xl font-black tracking-tight line-clamp-1">
                  {editingBlog.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeEditBlog}
                className="h-10 w-10 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editLoading || !editForm ? (
              <div className="p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                <p className="text-sm font-medium">Loading full article content...</p>
              </div>
            ) : (
              <div className="p-4 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-600">Title (single H1 on page) *</label>
                    <input
                      className="w-full h-12 text-base px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.title}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, title: event.target.value } : current
                        )
                      }
                      placeholder="Title"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-600">
                      URL Slug (preserved unless edited manually)
                    </label>
                    <input
                      className="w-full h-12 text-base px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.slug}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, slug: event.target.value } : current
                        )
                      }
                      placeholder="Slug"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-600">Category</label>
                    <select
                      className="w-full h-12 text-sm px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.category}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, category: event.target.value } : current
                        )
                      }
                    >
                      <option value="">No category</option>
                      {categoryOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-600">Author</label>
                      <input
                        className="w-full h-12 text-sm px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                        value={editForm.author}
                        onChange={(event) =>
                          setEditForm((current) =>
                            current ? { ...current, author: event.target.value } : current
                          )
                        }
                        placeholder="Author"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-600">Read Time (min)</label>
                      <input
                        className="w-full h-12 text-sm px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                        type="number"
                        min={1}
                        value={editForm.readTime}
                        onChange={(event) =>
                          setEditForm((current) =>
                            current ? { ...current, readTime: event.target.value } : current
                          )
                        }
                        placeholder="Read time"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-2 flex flex-col gap-1 rounded-2xl border border-blue-100 bg-blue-50/20 p-3">
                    <label className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                      Publish Date &amp; Time (Schedule future blogs)
                    </label>
                    <input
                      type="datetime-local"
                      className="h-11 text-base px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.publishedAt}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, publishedAt: event.target.value } : current
                        )
                      }
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1">
                    <label className="text-xs font-bold text-slate-600">Excerpt *</label>
                    <input
                      className="w-full h-12 text-base px-4 rounded-xl border border-blue-200 outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.excerpt}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, excerpt: event.target.value } : current
                        )
                      }
                      placeholder="Excerpt"
                    />
                  </div>
                </div>

                {/* Rich Text Content Editor */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600">Article Content *</label>
                  <RichTextBlogEditor
                    key={editEditorKey}
                    value={editForm.content}
                    onChange={(html) =>
                      setEditForm((current) => (current ? { ...current, content: html } : current))
                    }
                  />
                </div>

                {/* SEO Fields */}
                <div className="rounded-2xl border border-blue-100 bg-blue-50/30 p-4 space-y-3">
                  <p className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Search className="h-4 w-4 text-blue-600" /> Search Engine Optimization (SEO)
                  </p>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700">SEO Title</label>
                      <SeoCounter
                        current={editForm.seoTitle.length}
                        max={SEO_TITLE_MAX}
                        label="Chars"
                      />
                    </div>
                    <input
                      className="w-full h-11 text-sm px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.seoTitle}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, seoTitle: event.target.value } : current
                        )
                      }
                      placeholder="SEO title without | NeoBlue"
                    />
                    <p className="text-[11px] text-slate-500">
                      <code> | NeoBlue</code> is appended automatically — keep under {SEO_TITLE_MAX} chars.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700">SEO Description</label>
                      <SeoCounter
                        current={editForm.seoDescription.length}
                        max={SEO_DESC_MAX}
                        label="Chars"
                      />
                    </div>
                    <textarea
                      rows={2}
                      className="w-full text-sm px-4 py-2.5 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.seoDescription}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, seoDescription: event.target.value } : current
                        )
                      }
                      placeholder="Meta description (135–155 chars)"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">
                      Keywords (comma-separated)
                    </label>
                    <input
                      className="w-full h-11 text-sm px-4 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      value={editForm.keywords}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, keywords: event.target.value } : current
                        )
                      }
                      placeholder="Keywords, separated by commas"
                    />
                  </div>
                </div>

                {/* Cover & Gallery */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
                    <p className="text-sm font-semibold text-slate-700">Cover Image</p>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <ImageKitUploadWidget
                        folder="/blogs"
                        options={{ multiple: false, resourceType: 'image' }}
                        onSuccess={(result: any) => {
                          const secureUrl = result?.info?.secure_url;
                          if (secureUrl) {
                            setEditForm((current) =>
                              current ? { ...current, coverImage: String(secureUrl) } : current
                            );
                          }
                        }}
                      >
                        {({ open, isUploading }) => (
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() => open()}
                            className="h-11 shrink-0 px-4 rounded-full border border-blue-200 bg-white text-blue-700 font-semibold hover:bg-blue-50 cursor-pointer disabled:opacity-60"
                          >
                            {isUploading ? 'Uploading...' : 'Replace Cover'}
                          </button>
                        )}
                      </ImageKitUploadWidget>
                      <input
                        type="text"
                        className="flex-1 h-11 text-sm px-3 rounded-xl border border-blue-200 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="Cover Image Alt Text (for SEO)"
                        value={editForm.coverImageAlt}
                        onChange={(event) =>
                          setEditForm((current) =>
                            current ? { ...current, coverImageAlt: event.target.value } : current
                          )
                        }
                      />
                    </div>
                    <input
                      type="url"
                      className="w-full h-10 text-xs px-3 rounded-xl border border-blue-100 bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Or paste Cloudflare R2 cover image URL directly..."
                      value={editForm.coverImage}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, coverImage: event.target.value } : current
                        )
                      }
                    />
                    {editForm.coverImage && (
                      <img
                        src={editForm.coverImage}
                        alt={editForm.coverImageAlt || 'Cover preview'}
                        className="w-full h-48 object-cover rounded-2xl border border-blue-100"
                      />
                    )}
                  </div>

                  <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
                    <p className="text-sm font-semibold text-slate-700">Gallery Images</p>
                    <ImageKitUploadWidget
                      folder="/blogs"
                      options={{ multiple: true, resourceType: 'image' }}
                      onSuccess={(result: any) => {
                        const secureUrl = result?.info?.secure_url;
                        if (secureUrl) {
                          addEditGalleryImage(String(secureUrl));
                        }
                      }}
                    >
                      {({ open }) => (
                        <button
                          type="button"
                          onClick={() => open()}
                          className="h-11 w-full sm:w-auto px-4 rounded-full border border-blue-200 bg-white text-blue-700 font-semibold hover:bg-blue-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Plus className="h-4 w-4" /> Add Gallery Image
                        </button>
                      )}
                    </ImageKitUploadWidget>
                    <div className="grid grid-cols-2 gap-3">
                      {editForm.galleryImages.map((image) => (
                        <div
                          key={image}
                          className="relative rounded-xl overflow-hidden border border-blue-100"
                        >
                          <img src={image} alt="Gallery preview" className="w-full h-28 object-cover" />
                          <button
                            type="button"
                            onClick={() => removeEditGalleryImage(image)}
                            className="absolute top-2 right-2 h-7 w-7 rounded-full bg-slate-950/80 text-white flex items-center justify-center cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* FAQs Repeater */}
                <FaqRepeater
                  faqs={editForm.faqs}
                  onChange={(next) =>
                    setEditForm((current) => (current ? { ...current, faqs: next } : current))
                  }
                />

                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:gap-4 sm:items-center pt-1">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={editForm.featured}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, featured: event.target.checked } : current
                        )
                      }
                      className="h-4 w-4 accent-blue-500"
                    />{' '}
                    Featured
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={editForm.isPublished}
                      onChange={(event) =>
                        setEditForm((current) =>
                          current ? { ...current, isPublished: event.target.checked } : current
                        )
                      }
                      className="h-4 w-4 accent-blue-500"
                    />{' '}
                    Published
                  </label>
                  <button
                    type="button"
                    onClick={saveEditedBlog}
                    disabled={isSavingEdit}
                    className="h-11 w-full sm:w-auto px-6 rounded-full bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {isSavingEdit ? 'Saving...' : 'Save Blog'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
