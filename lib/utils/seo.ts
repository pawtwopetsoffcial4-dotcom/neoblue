import { getMediaUrl } from '@/lib/media';

const BASE_URL = 'https://neoblue.in';

export type ProductUrlInput = {
  slug?: string | null;
  _id?: string | { toString(): string } | null;
  id?: string | null;
  productId?: string | null;
};

/**
 * Returns the canonical relative product path (/products/<slug>),
 * safely falling back to _id / id only when slug is genuinely empty.
 */
export function getProductHref(product?: ProductUrlInput | null): string {
  const slug = typeof product?.slug === 'string' ? product.slug.trim() : '';
  if (slug) return `/products/${encodeURIComponent(slug)}`;

  const rawId = product?._id ?? product?.id ?? product?.productId ?? '';
  const idStr = rawId ? String(rawId).trim() : '';
  return idStr ? `/products/${encodeURIComponent(idStr)}` : '/products';
}

/**
 * Returns the full absolute canonical product URL (https://neoblue.in/products/<slug>).
 */
export function getProductUrl(product?: ProductUrlInput | null): string {
  return `${BASE_URL}${getProductHref(product)}`;
}

/**
 * Ensures an image URL is absolute and suitable for OG/social sharing.
 * - If it's already an absolute URL (https://...), returns as-is.
 * - If it's a relative path (e.g. /fishes_cat_cover/Plants.png), prepends the base URL.
 * - Returns null if no valid image is provided.
 */
export function resolveOgImageUrl(imageUrl: string | undefined | null): string | null {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
    return imageUrl;
  }
  // Relative path — prepend base URL
  return `${BASE_URL}${imageUrl.startsWith('/') ? '' : '/'}${imageUrl}`;
}

/**
 * Finds the best product image for OG tags.
 * Prefers active CDN URLs, skips dead Cloudinary URLs, and falls back to local category cover images.
 */
export function getBestProductOgImage(images: string[] | undefined): string | null {
  if (!images || images.length === 0) return null;

  const resolvedImages = images.map((img) => getMediaUrl(img)).filter(Boolean);

  // Prefer the first absolute URL that is not a dead Cloudinary asset
  const absoluteImage = resolvedImages.find(
    (img) => (img.startsWith('http://') || img.startsWith('https://')) &&
      !img.includes('cloudinary.com') &&
      !img.includes('mqbrqnmlcjf7sj1qbld9')
  );
  if (absoluteImage) return absoluteImage;

  // Fallback: resolve relative path or first image
  const firstNonDead = resolvedImages.find(
    (img) => !img.includes('cloudinary.com') && !img.includes('mqbrqnmlcjf7sj1qbld9')
  );
  return resolveOgImageUrl(firstNonDead || '/fishes_cat_cover/Guppies.jpeg');
}

/**
 * Builds a JSON-LD Organization schema for NeoBlue.
 */
export function buildOrganizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'NeoBlue',
    url: BASE_URL,
    logo: `${BASE_URL}/logo.png`,
    description:
      "India's premium marketplace for live aquarium fish, shrimp, snails, and aquatic plants with live-arrival guaranteed delivery.",
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      availableLanguage: ['English', 'Hindi'],
    },
    sameAs: [],
  };
}

/**
 * Builds a JSON-LD WebSite schema with SearchAction for sitelinks search box.
 */
export function buildWebSiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'NeoBlue',
    url: BASE_URL,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${BASE_URL}/products?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/**
 * Builds a JSON-LD BreadcrumbList schema.
 */
export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; url: string }>
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * Builds a JSON-LD CollectionPage + ItemList schema for category/listing pages.
 */
export function buildCollectionPageJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  products: Array<{
    _id: string;
    slug?: string;
    title: string;
    price: number;
    images?: string[];
  }>;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: opts.name,
    description: opts.description,
    url: opts.url,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: opts.products.length,
      itemListElement: opts.products.slice(0, 20).map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Product',
          name: product.title,
          url: getProductUrl(product),
          image: getBestProductOgImage(product.images),
          offers: {
            '@type': 'Offer',
            priceCurrency: 'INR',
            price: product.price,
            availability: 'https://schema.org/InStock',
          },
        },
      })),
    },
  };
}

/**
 * Builds a JSON-LD Article schema for blog posts.
 */
export function buildArticleJsonLd(opts: {
  title: string;
  description: string;
  url: string;
  image?: string | null;
  datePublished: string;
  dateModified?: string;
  author: string;
  keywords?: string[];
}) {
  const imageUrl = resolveOgImageUrl(opts.image) || `${BASE_URL}/logo.png`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: opts.title,
    description: opts.description,
    url: opts.url,
    image: imageUrl,
    datePublished: opts.datePublished,
    dateModified: opts.dateModified || opts.datePublished,
    author: {
      '@type': 'Person',
      name: opts.author,
    },
    publisher: {
      '@type': 'Organization',
      name: 'NeoBlue',
      logo: {
        '@type': 'ImageObject',
        url: `${BASE_URL}/logo.png`,
      },
    },
    ...(opts.keywords && opts.keywords.length > 0 ? { keywords: opts.keywords.join(', ') } : {}),
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': opts.url,
    },
  };
}

/**
 * Builds a JSON-LD FAQPage schema from question/answer pairs.
 */
export function buildFaqJsonLd(
  faqs: Array<{ question: string; answer: string }>
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}
