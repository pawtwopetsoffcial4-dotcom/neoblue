import { connectDB } from '@/lib/db';
import Blog from '@/lib/models/Blog';
import Product from '@/lib/models/Product';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  getProductHref,
} from '@/lib/utils/seo';
import { processBlogContentForRender } from '@/lib/utils/blogServer';
import BlogDetailClient from './BlogDetailClient';

export const revalidate = 3600;

export async function generateStaticParams() {
  try {
    await connectDB();
    const blogs = await Blog.find({ isPublished: true }).select('slug').lean();
    return blogs.map((b: any) => ({ slug: b.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    await connectDB();
    const blog = await Blog.findOne({ slug, isPublished: true }).lean() as any;
    if (!blog) return {};

    const metaTitle = blog.seoTitle || blog.title;
    const metaDesc = blog.seoDescription || blog.excerpt;
    const ogImage = blog.seoImage || blog.coverImage;

    return {
      title: metaTitle,
      description: metaDesc,
      keywords: blog.keywords || [blog.title, 'aquarium', 'fish care', 'NeoBlue'],
      alternates: { canonical: `https://neoblue.in/blog/${slug}` },
      openGraph: {
        title: metaTitle,
        description: metaDesc,
        images: ogImage ? [{ url: ogImage, alt: blog.coverImageAlt || blog.title }] : [],
        type: 'article',
      },
      twitter: {
        card: 'summary_large_image',
        title: metaTitle,
        description: metaDesc,
        images: ogImage ? [ogImage] : [],
      },
    };
  } catch {
    return {};
  }
}

type BlogDetail = {
  _id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  coverImageAlt: string;
  galleryImages: string[];
  keywords: string[];
  author: string;
  featured: boolean;
  readTime: number;
  views: number;
  seoDescription: string;
  faqs: Array<{ question: string; answer: string }>;
  category?: { _id: string; name: string; slug: string };
  tags?: Array<{ _id: string; name: string; slug: string; color: string }>;
  createdAt: string;
  updatedAt: string;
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

async function getBlog(slug: string): Promise<BlogDetail | null> {
  await connectDB();
  const blog = (await Blog.findOne({ slug, isPublished: true })
    .populate('category', 'name slug')
    .populate('tags', 'name slug color')
    .lean()) as any;

  if (!blog) return null;

  const faqs = Array.isArray(blog.faqs)
    ? blog.faqs
        .map((item: any) => ({
          question: String(item?.question ?? '').trim(),
          answer: String(item?.answer ?? '').trim(),
        }))
        .filter((item: any) => item.question && item.answer)
    : [];

  return {
    _id: blog._id.toString(),
    title: blog.title,
    slug: blog.slug,
    excerpt: blog.excerpt,
    content: blog.content,
    coverImage: blog.coverImage,
    coverImageAlt: blog.coverImageAlt || '',
    galleryImages: blog.galleryImages ?? [],
    keywords: blog.keywords ?? [],
    author: blog.author,
    featured: Boolean(blog.featured),
    readTime: blog.readTime,
    views: blog.views || 0,
    seoDescription: blog.seoDescription || '',
    faqs,
    category: blog.category
      ? {
          _id: blog.category._id.toString(),
          name: blog.category.name,
          slug: blog.category.slug,
        }
      : undefined,
    tags: blog.tags?.map((tag: any) => ({
      _id: tag._id.toString(),
      name: tag.name,
      slug: tag.slug,
      color: tag.color,
    })),
    createdAt: new Date(blog.createdAt).toISOString(),
    updatedAt: new Date(blog.updatedAt || blog.createdAt).toISOString(),
  };
}

async function getRelatedBlogs(
  blogId: string,
  categoryId: string | undefined
): Promise<BlogDetail[]> {
  await connectDB();
  const relatedBlogs = (await Blog.find({
    _id: { $ne: blogId },
    isPublished: true,
    ...(categoryId && { category: categoryId }),
  })
    .populate('category', 'name slug')
    .populate('tags', 'name slug color')
    .limit(3)
    .select('-content')
    .lean()) as any[];

  return relatedBlogs.map((blog: any) => ({
    _id: blog._id.toString(),
    title: blog.title,
    slug: blog.slug,
    excerpt: blog.excerpt,
    content: '',
    coverImage: blog.coverImage,
    coverImageAlt: blog.coverImageAlt || '',
    galleryImages: blog.galleryImages ?? [],
    keywords: blog.keywords ?? [],
    author: blog.author,
    featured: Boolean(blog.featured),
    readTime: blog.readTime,
    views: blog.views || 0,
    seoDescription: blog.seoDescription || '',
    faqs: [],
    category: blog.category
      ? {
          _id: blog.category._id.toString(),
          name: blog.category.name,
          slug: blog.category.slug,
        }
      : undefined,
    tags: blog.tags?.map((tag: any) => ({
      _id: tag._id.toString(),
      name: tag.name,
      slug: tag.slug,
      color: tag.color,
    })),
    createdAt: new Date(blog.createdAt).toISOString(),
    updatedAt: new Date(blog.updatedAt || blog.createdAt).toISOString(),
  }));
}

async function getRelatedProducts(blog: BlogDetail): Promise<RelatedProductCard[]> {
  try {
    await connectDB();

    const searchText = `${blog.title} ${blog.keywords.join(' ')} ${blog.category?.name || ''}`.toLowerCase();
    const categoryHints: Array<{ match: RegExp; categories: string[] }> = [
      { match: /\bgupp(y|ies)\b/, categories: ['Guppies', 'Exotic Guppies'] },
      { match: /\bbetta\b/, categories: ['Bettas', 'Exotic Betta'] },
      { match: /\bangel/, categories: ['Angelfish'] },
      { match: /\bshrimp|neocaridina/, categories: ['Shrimps'] },
      { match: /\bsnail|nerite/, categories: ['Nerite snails'] },
      { match: /\bram|cichlid/, categories: ['Ram Cichlid'] },
      { match: /\bswordtail/, categories: ['Swordtails'] },
      { match: /\bcrayfish/, categories: ['Crayfish'] },
    ];

    const preferredCategories = categoryHints
      .filter((hint) => hint.match.test(searchText))
      .flatMap((hint) => hint.categories);

    const baseFilter = {
      approvalStatus: 'approved',
      inStock: true,
      slug: { $exists: true, $ne: '' },
    };

    const chosen: any[] = [];
    const seen = new Set<string>();
    const isHealthyImg = (p: any) => {
      const img = Array.isArray(p?.images) && p.images[0] ? String(p.images[0]) : '';
      return Boolean(img) && !img.includes('ik.imagekit.io') && !img.includes('res.cloudinary.com');
    };

    if (preferredCategories.length > 0) {
      const matched = await Product.find({
        ...baseFilter,
        category: { $in: preferredCategories },
      })
        .select('_id slug title price originalPrice images category')
        .sort({ isTrending: -1, rating: -1, createdAt: -1 })
        .limit(8)
        .lean();

      for (const p of (matched as any[]).filter(isHealthyImg)) {
        const key = String(p._id);
        if (!seen.has(key) && chosen.length < 4) {
          seen.add(key);
          chosen.push(p);
        }
      }
    }

    if (chosen.length < 4) {
      const fallback = await Product.find({
        ...baseFilter,
        _id: { $nin: Array.from(seen) },
      })
        .select('_id slug title price originalPrice images category')
        .sort({ isTrending: -1, rating: -1, createdAt: -1 })
        .limit(16)
        .lean();

      for (const p of (fallback as any[]).filter(isHealthyImg)) {
        const key = String(p._id);
        if (!seen.has(key) && chosen.length < 4) {
          seen.add(key);
          chosen.push(p);
        }
      }
    }

    return chosen.slice(0, 4).map((p: any) => ({
      _id: String(p._id),
      slug: p.slug,
      href: getProductHref(p),
      title: p.title,
      price: Number(p.price || 0),
      originalPrice: p.originalPrice ? Number(p.originalPrice) : undefined,
      image: Array.isArray(p.images) && p.images[0] ? p.images[0] : '',
      category: p.category || 'Aquarium Fish',
    }));
  } catch {
    return [];
  }
}

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const blog = await getBlog(slug);

  if (!blog) {
    notFound();
  }

  const [relatedBlogs, relatedProducts] = await Promise.all([
    getRelatedBlogs(blog._id, blog.category?._id),
    getRelatedProducts(blog),
  ]);

  const { html: renderedHtml, toc } = processBlogContentForRender(blog.content);

  const formattedDate = new Date(blog.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            buildArticleJsonLd({
              title: blog.title,
              description: blog.seoDescription || blog.excerpt,
              image: blog.coverImage,
              datePublished: blog.createdAt,
              dateModified: blog.updatedAt,
              author: blog.author,
              keywords: blog.keywords,
              url: `https://neoblue.in/blog/${slug}`,
            })
          ),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            buildBreadcrumbJsonLd([
              { name: 'Home', url: 'https://neoblue.in' },
              { name: 'Blog', url: 'https://neoblue.in/blog' },
              { name: blog.title, url: `https://neoblue.in/blog/${slug}` },
            ])
          ),
        }}
      />
      {blog.faqs.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(buildFaqJsonLd(blog.faqs)),
          }}
        />
      )}
      <BlogDetailClient
        blog={blog}
        relatedBlogs={relatedBlogs}
        relatedProducts={relatedProducts}
        renderedHtml={renderedHtml}
        toc={toc}
        formattedDate={formattedDate}
      />
    </>
  );
}
