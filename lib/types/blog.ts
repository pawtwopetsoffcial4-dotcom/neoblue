export type BlogFaqItem = {
  question: string;
  answer: string;
};

export type BlogPost = {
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
  category?: { _id: string; name: string; slug: string } | string | null;
  tags?: Array<{ _id: string; name: string; slug: string; color?: string }>;
  faqs?: BlogFaqItem[];
  seoTitle?: string;
  seoDescription?: string;
  seoImage?: string;
  featured: boolean;
  isPublished: boolean;
  publishedAt?: string;
  readTime: number;
  views?: number;
  createdAt?: string;
  updatedAt?: string;
};