'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import BlogCard from '@/app/components/BlogCard';
import BlogComments from '@/app/components/BlogComments';
import { useMode } from '@/lib/hooks/useMode';
import type { BlogTocItem } from '@/lib/utils/blogContent';

type BlogDetail = {
  _id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  coverImageAlt?: string;
  galleryImages: string[];
  keywords: string[];
  author: string;
  featured: boolean;
  readTime: number;
  views: number;
  faqs?: Array<{ question: string; answer: string }>;
  category?: { _id: string; name: string; slug: string };
  tags?: Array<{ _id: string; name: string; slug: string; color: string }>;
  createdAt: string;
};

type RelatedProductCard = {
  _id: string;
  slug?: string;
  href: string;
  title: string;
  price: number;
  originalPrice?: number;
  image: string;
  category: string;
};

interface BlogDetailClientProps {
  blog: BlogDetail;
  relatedBlogs: BlogDetail[];
  relatedProducts: RelatedProductCard[];
  renderedHtml: string;
  toc: BlogTocItem[];
  formattedDate: string;
}

function SafeGalleryImage({
  src,
  alt,
  onFail,
}: {
  src: string;
  alt: string;
  onFail: (url: string) => void;
}) {
  const [hidden, setHidden] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth === 0) {
      setHidden(true);
      onFail(src);
    }
  }, [src, onFail]);

  if (!src || hidden) return null;
  return (
    <div className="group rounded-2xl overflow-hidden border border-slate-100 shadow-md aspect-4/3 bg-slate-50 relative">
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => {
          setHidden(true);
          onFail(src);
        }}
        className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-500 ease-out"
      />
      <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/5 transition-colors duration-300" />
    </div>
  );
}

export default function BlogDetailClient({
  blog,
  relatedBlogs,
  relatedProducts,
  renderedHtml,
  toc,
  formattedDate,
}: BlogDetailClientProps) {
  const { mode } = useMode();
  const isPlants = mode === 'plants';
  const [coverFailed, setCoverFailed] = useState(false);
  const [failedGallery, setFailedGallery] = useState<Record<string, boolean>>({});
  const coverRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (coverRef.current && coverRef.current.complete && coverRef.current.naturalWidth === 0) {
      setCoverFailed(true);
    }
  }, [blog.coverImage]);

  const markGalleryFailed = useCallback((url: string) => {
    setFailedGallery((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  }, []);

  const visibleGalleryImages = (blog.galleryImages || []).filter(
    (img) => img && !failedGallery[img]
  );

  const accentColorClass = isPlants ? 'text-emerald-600' : 'text-blue-600';
  const textHoverClass = isPlants ? 'hover:text-emerald-700' : 'hover:text-blue-700';

  const hasValidCover = Boolean(blog.coverImage) && !coverFailed;

  return (
    <main className="relative min-h-screen bg-slate-50/50 pt-8 md:pt-16 pb-20 md:pb-28">
      {/* Decorative Background Accent */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[300px] bg-[radial-gradient(100%_50%_at_50%_0%,rgba(120,119,198,0.02)_0,rgba(255,255,255,0)_100%)] pointer-events-none -z-10" />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Back Link */}
        <div className="mb-6 md:mb-8 animate-fade-in-up">
          <Link
            href="/blog"
            className={`group inline-flex items-center gap-2 text-sm sm:text-base font-bold ${accentColorClass} ${textHoverClass} transition-colors`}
          >
            <svg
              className="w-4.5 h-4.5 transform group-hover:-translate-x-1 transition-transform duration-300 ease-out"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Blog
          </Link>
        </div>

        {/* Article Wrapper */}
        <article className="animate-fade-in-up">
          {/* Category Header */}
          {blog.category && (
            <div className="mb-4">
              <Link href={`/blog?category=${blog.category.slug}`}>
                <span className={`inline-block text-xs font-bold uppercase tracking-widest ${accentColorClass} ${textHoverClass} transition-colors`}>
                  {blog.category.name}
                </span>
              </Link>
            </div>
          )}

          {/* Single Page H1 */}
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-slate-900 mb-6 leading-tight">
            {blog.title}
          </h1>

          {/* Metadata Bar */}
          <div className="flex flex-wrap items-center gap-y-3 gap-x-6 text-xs sm:text-sm font-semibold text-slate-500 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <svg className="w-4.5 h-4.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span className="text-slate-700">{blog.author}</span>
            </div>

            <div className="flex items-center gap-2">
              <svg className="w-4.5 h-4.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <time className="text-slate-600">{formattedDate}</time>
            </div>

            <div className="flex items-center gap-2">
              <svg className="w-4.5 h-4.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-slate-600">{blog.readTime} min read</span>
            </div>

            <div className="flex items-center gap-2">
              <svg className="w-4.5 h-4.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <span className="text-slate-600">{blog.views} views</span>
            </div>
          </div>

          {/* Cover Image (gracefully skipped if missing or broken) */}
          {hasValidCover && (
            <div className="mt-8 rounded-2xl overflow-hidden border border-slate-100 shadow-lg shadow-slate-100 bg-slate-100 aspect-video relative">
              <img
                ref={coverRef}
                src={blog.coverImage}
                alt={blog.coverImageAlt || blog.title}
                onError={() => setCoverFailed(true)}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {/* Lead / Excerpt Paragraph */}
          <p className="mt-8 text-lg sm:text-xl text-slate-600 leading-relaxed font-semibold border-l-4 border-blue-200 pl-4 py-1">
            {blog.excerpt}
          </p>

          {/* Tags list */}
          {blog.tags && blog.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {blog.tags.map((tag) => (
                <Link key={tag._id} href={`/blog?tag=${tag.slug}`}>
                  <span
                    className="inline-block text-xs font-bold text-white px-3.5 py-1.5 rounded-full hover:opacity-85 shadow-sm transition-opacity"
                    style={{ backgroundColor: tag.color }}
                  >
                    #{tag.name}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {/* Auto Table of Contents (shown when >= 2 H2 headings exist) */}
          {toc.length >= 2 && (
            <nav
              aria-label="Table of contents"
              className="mt-8 rounded-2xl border border-blue-100 bg-white p-5 sm:p-6 shadow-xs"
            >
              <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-600 mb-3">
                Table of Contents
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-sm sm:text-base text-slate-700 font-medium">
                {toc.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="text-blue-600 hover:text-blue-800 hover:underline transition-colors"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {/* Sanitized Rich HTML Content */}
          <div
            className="blog-content mt-10 bg-white rounded-3xl border border-slate-100 p-6 sm:p-10 shadow-xs"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />

          {/* Auto FAQ Section (when blog.faqs exists) */}
          {blog.faqs && blog.faqs.length > 0 && (
            <section className="mt-14 pt-10 border-t border-slate-200">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mb-6">
                Frequently Asked Questions
              </h2>
              <div className="space-y-3">
                {blog.faqs.map((faq, idx) => (
                  <details
                    key={idx}
                    className="group rounded-2xl border border-slate-200 bg-white p-5 open:border-blue-200 open:shadow-xs transition-all"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-slate-900 text-base sm:text-lg">
                      <span>{faq.question}</span>
                      <span className="text-blue-600 text-xl leading-none shrink-0 group-open:rotate-45 transition-transform">
                        +
                      </span>
                    </summary>
                    <p className="mt-3 text-slate-600 leading-relaxed text-sm sm:text-base">
                      {faq.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {/* Image Gallery (hidden completely if all images fail to load) */}
          {visibleGalleryImages.length > 0 && (
            <section className="mt-14 pt-10 border-t border-slate-200">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mb-6">
                Article Gallery
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {visibleGalleryImages.map((image, idx) => (
                  <SafeGalleryImage
                    key={image + idx}
                    src={image}
                    alt={`${blog.coverImageAlt || blog.title} — photo ${idx + 1}`}
                    onFail={markGalleryFailed}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Related In-Stock Products (all linked via /products/<slug>) */}
          {relatedProducts.length > 0 && (
            <section className="mt-14 pt-10 border-t border-slate-200">
              <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600 mb-1">
                    Shop Live Stock
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    Related Products
                  </h2>
                </div>
                <Link
                  href="/products"
                  className="text-sm font-bold text-blue-600 hover:text-blue-800 hover:underline"
                >
                  Browse all live fish →
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {relatedProducts.map((product) => (
                  <Link
                    key={product._id}
                    href={product.href}
                    className="group flex flex-col rounded-2xl border border-slate-100 bg-white overflow-hidden shadow-xs hover:shadow-md hover:border-blue-200 transition-all"
                  >
                    <div className="aspect-square bg-slate-100 overflow-hidden">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                          NeoBlue
                        </div>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 truncate">
                        {product.category}
                      </p>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 line-clamp-2 group-hover:text-blue-600 transition-colors">
                        {product.title}
                      </h3>
                      <div className="mt-auto pt-2 flex items-baseline gap-1.5">
                        <span className="text-sm font-black text-slate-900">
                          ₹{product.price.toLocaleString('en-IN')}
                        </span>
                        {product.originalPrice && product.originalPrice > product.price && (
                          <span className="text-[11px] text-slate-400 line-through">
                            ₹{product.originalPrice.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              {/* Helpful internal links */}
              <div className="mt-6 flex flex-wrap gap-2">
                <Link
                  href="/categories"
                  className="text-xs font-bold px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  Shop by Category
                </Link>
                <Link
                  href="/combos"
                  className="text-xs font-bold px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  Combo Packs
                </Link>
                <Link
                  href="/shipping"
                  className="text-xs font-bold px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  Live Fish Shipping Policy
                </Link>
                <Link
                  href="/faq"
                  className="text-xs font-bold px-3.5 py-2 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  Store FAQs
                </Link>
              </div>
            </section>
          )}

          {/* Comments Section */}
          <BlogComments blogId={blog._id} />
        </article>

        {/* Related Posts */}
        {relatedBlogs && relatedBlogs.length > 0 && (
          <section className="mt-20 pt-12 border-t border-slate-100">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mb-8">
              Related Articles
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedBlogs.map((relatedBlog) => (
                <BlogCard key={relatedBlog._id} blog={relatedBlog as any} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
