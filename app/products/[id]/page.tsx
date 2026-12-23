import React, { cache } from 'react';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Heart, Info } from 'lucide-react';
import ShareButton from '@/app/components/ShareButton';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import Product from '@/lib/models/Product';
import Review from '@/lib/models/Review';
import type { Metadata } from 'next';
import { getBestProductOgImage } from '@/lib/utils/seo';
import ProductClientPage from './ProductClientPage';

const toSlug = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

type ProductDetailProps = {
  params: Promise<{ id: string }>;
};

export const revalidate = 3600;

const getProductBySlugOrId = cache(async (identifier: string) => {
  const normalized = identifier.trim();
  const slugCandidate = normalized.toLowerCase();
  try {
    await connectDB();
  } catch (err) {
    console.warn('[ProductDetailPage] connectDB fallback:', err);
  }

  // 1. Lookup by slug first
  const bySlug = (await Product.findOne({ slug: slugCandidate })
    .populate('vendorId', 'name email logo slug')
    .lean()
    .maxTimeMS(3000)
    .catch(() => null)) as any;

  if (bySlug) {
    return { dbProduct: bySlug, matchedById: false };
  }

  // 2. Fallback to 24-char MongoDB ObjectId (so old URLs redirect cleanly)
  if (/^[a-f0-9]{24}$/i.test(normalized) && mongoose.Types.ObjectId.isValid(normalized)) {
    const byId = (await Product.findById(normalized)
      .populate('vendorId', 'name email logo slug')
      .lean()
      .maxTimeMS(3000)
      .catch(() => null)) as any;

    if (byId) {
      return { dbProduct: byId, matchedById: true };
    }
  }

  return { dbProduct: null, matchedById: false };
});

export async function generateStaticParams() {
  try {
    await connectDB();
    const products = await Product.find({ approvalStatus: 'approved' })
      .select('_id slug')
      .lean();
    return products.map((p: any) => ({ id: p.slug || p._id.toString() }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: ProductDetailProps): Promise<Metadata> {
  const { id } = await params;
  try {
    const { dbProduct: product } = await getProductBySlugOrId(id);
    if (!product) return {};
    const productUrl = `https://neoblue.in/products/${product.slug || product._id}`;

    // Use seoTitle from DB when available; fall back to existing dynamic formula
    const scientificSnippet = product.scientific?.trim() ? `(${product.scientific.trim()}) ` : '';
    const titleText = product.seoTitle?.trim()
      ? product.seoTitle.trim()
      : `${product.title.trim()} ${scientificSnippet}— Buy Live Online`;

    // Use seoDescription from DB when available; fall back to existing dynamic formula
    let truncatedDesc = '';
    if (product.seoDescription?.trim()) {
      truncatedDesc = product.seoDescription.trim();
    } else if (product.quickOverview) {
      truncatedDesc = product.quickOverview.replace(/(\r\n|\n|\r)/gm, " ").slice(0, 155) + "...";
    } else {
      const priceText = product.price ? `₹${product.price}` : '';
      const tempText = product.tempMin && product.tempMax ? `${product.tempMin}-${product.tempMax}°C` : '';
      const descPrefix = `Buy ${product.title} ${product.scientific ? `(${product.scientific})` : ''} online from NeoBlue. `;
      const descBody = `Premium quality ${product.waterType.toLowerCase()} specimen at best price (${priceText}). Temp: ${tempText}. View care specifications and order live delivery.`;
      truncatedDesc = (descPrefix + descBody).replace(/(\r\n|\n|\r)/gm, " ").slice(0, 155) + "...";
    }
      
    return {
      title: titleText,
      description: truncatedDesc,
      keywords: [
        product.title,
        `${product.title}s`,
        product.scientific,
        product.category,
        product.subcategory,
        product.waterType,
        'neoblue',
        'neoblue fishes',
        'buy fish online',
        'aquarium fish price',
        'live fish delivery',
        'freshwater aquarium spec'
      ].filter(Boolean),
      alternates: {
        canonical: productUrl,
      },
      openGraph: {
        title: titleText,
        description: truncatedDesc,
        url: productUrl,
        images: getBestProductOgImage(product.images) ? [{ url: getBestProductOgImage(product.images) as string, width: 1200, height: 630, alt: product.title }] : [],
        type: 'website',
        siteName: 'NeoBlue',
      },
      twitter: {
        card: 'summary_large_image',
        title: titleText,
        description: truncatedDesc,
        images: getBestProductOgImage(product.images) ? [getBestProductOgImage(product.images) as string] : [],
      },
      other: {
        'product:price:amount': String(product.price || 0),
        'product:price:currency': 'INR',
        'product:availability': product.inStock ? 'in stock' : 'out of stock',
        'product:condition': 'new',
        'product:retailer_item_id': String(product._id),
        'product:category': product.category || 'Aquatic',
        'product:brand': product.vendorId?.name || 'NeoBlue',
      },
    };
  } catch {
    return {};
  }
}

export default async function ProductDetailPage({ params }: ProductDetailProps) {
  const { id } = await params;

  let product: any = null;
  let reviews: any[] = [];
  let recommendations: any[] = [];
  let allProducts: any[] = [];

  // 1. Fetch Product by slug first, then ObjectId fallback
  const { dbProduct, matchedById } = await getProductBySlugOrId(id);

  if (!dbProduct) {
    notFound();
  }

  // Redirect old 24-char ObjectId URLs permanently to the canonical slug URL
  if (matchedById && dbProduct.slug) {
    permanentRedirect(`/products/${dbProduct.slug}`);
  }

  const realProductId = dbProduct._id;

  // Normalize ObjectID fields to plain JSON
  product = JSON.parse(JSON.stringify(dbProduct));
  const canonicalSegment = product.slug || String(product._id);

  // 2. Fetch Reviews, Recommendations, and Compatibility Candidates in parallel
  // Secondary queries are isolated so a failure in any of them will NEVER cause a 404 or page crash.
  const rawVendorId = dbProduct.vendorId?._id || dbProduct.vendorId;

  const [reviewsRes, recsRes, allProdsRes] = await Promise.allSettled([
    Review.find({ productId: realProductId }).sort({ createdAt: -1 }).limit(20).lean().maxTimeMS(2000),
    rawVendorId
      ? Product.find({
          _id: { $ne: realProductId },
          vendorId: rawVendorId,
          approvalStatus: 'approved',
          inStock: true,
        })
          .populate('vendorId', 'name email logo slug')
          .limit(10)
          .lean()
          .maxTimeMS(2000)
      : Product.find({
          _id: { $ne: realProductId },
          category: dbProduct.category,
          approvalStatus: 'approved',
          inStock: true,
        })
          .populate('vendorId', 'name email logo slug')
          .limit(10)
          .lean()
          .maxTimeMS(2000),
    Product.find({ approvalStatus: 'approved', inStock: true })
      .select('title scientific category temperament')
      .limit(60)
      .lean()
      .maxTimeMS(2000),
  ]);

  if (reviewsRes.status === 'fulfilled' && reviewsRes.value) {
    reviews = JSON.parse(JSON.stringify(reviewsRes.value));
  }

  if (recsRes.status === 'fulfilled' && recsRes.value) {
    const rawRecs = recsRes.value as any[];
    if (rawRecs.length > 0) {
      recommendations = JSON.parse(JSON.stringify(rawRecs));
    } else {
      // If vendor has no other active products, try same category as fallback
      const catRecs = await Product.find({
        _id: { $ne: realProductId },
        category: dbProduct.category,
        approvalStatus: 'approved',
        inStock: true,
      })
        .populate('vendorId', 'name email logo slug')
        .limit(10)
        .lean()
        .catch(() => []);
      recommendations = JSON.parse(JSON.stringify(catRecs));
    }
  }

  if (allProdsRes.status === 'fulfilled' && allProdsRes.value) {
    allProducts = JSON.parse(JSON.stringify(allProdsRes.value));
  }

  // Format reviews for schema
  const reviewSchemaList = reviews.map((r: any) => ({
    "@type": "Review",
    "reviewRating": {
      "@type": "Rating",
      "ratingValue": r.rating || 5,
      "bestRating": "5"
    },
    "author": {
      "@type": "Person",
      "name": r.userName || "Customer"
    },
    "reviewBody": r.comment || "Excellent quality",
    "datePublished": r.createdAt ? new Date(r.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
  }));

  // Define JSON-LD structured schemas for SEO crawler bots (Optimized for Google Shopping Tab)
  const productSchema: any = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": product.title,
    "image": product.images || [],
    "description": product.quickOverview || product.description,
    "sku": `NEO-${product._id.slice(-6).toUpperCase()}`,
    "mpn": `NEO-${product._id.slice(-6).toUpperCase()}`,
    "category": product.category,
    "brand": {
      "@type": "Brand",
      "name": "NeoBlue"
    },
    "offers": {
      "@type": "Offer",
      "url": `https://neoblue.in/products/${canonicalSegment}`,
      "priceCurrency": "INR",
      "price": product.price,
      "priceValidUntil": "2027-12-31",
      "itemCondition": "https://schema.org/NewCondition",
      "availability": product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      "seller": {
        "@type": "Organization",
        "name": product.vendorId?.name || "NeoBlue Seller"
      },
      "hasMerchantReturnPolicy": {
        "@type": "MerchantReturnPolicy",
        "applicableCountry": "IN",
        "returnPolicyCategory": "https://schema.org/MerchantReturnNotPermitted"
      },
      "shippingDetails": {
        "@type": "OfferShippingDetails",
        "shippingRate": {
          "@type": "MonetaryAmount",
          "value": "0",
          "currency": "INR"
        },
        "shippingDestination": {
          "@type": "DefinedRegion",
          "addressCountry": "IN"
        },
        "deliveryTime": {
          "@type": "ShippingDeliveryTime",
          "handlingTime": {
            "@type": "QuantitativeValue",
            "minValue": 0,
            "maxValue": 1,
            "unitCode": "d"
          },
          "transitTime": {
            "@type": "QuantitativeValue",
            "minValue": 1,
            "maxValue": 3,
            "unitCode": "d"
          }
        }
      }
    }
  };

  if (reviews.length > 0) {
    productSchema.aggregateRating = {
      "@type": "AggregateRating",
      "ratingValue": product.rating || 5,
      "reviewCount": reviews.length
    };
    productSchema.review = reviewSchemaList;
  }

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": "https://neoblue.in"
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": "Shop",
        "item": "https://neoblue.in/products"
      },
      {
        "@type": "ListItem",
        "position": 3,
        "name": product.category,
        "item": `https://neoblue.in/categories/${toSlug(product.category)}`
      },
      {
        "@type": "ListItem",
        "position": 4,
        "name": product.title,
        "item": `https://neoblue.in/products/${canonicalSegment}`
      }
    ]
  };

  // Build dynamic FAQ questions based on scientific characteristics and custom FAQs
  const faqQuestions = [
    {
      "@type": "Question",
      "name": `How should I acclimate ${product.title} after delivery?`,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Float the shipping bag in your aquarium for 20 to 30 minutes to equalize water temperature. Then, drip acclimate or add cupfuls of tank water gradually to match parameters before introducing the specimen into the main aquarium."
      }
    },
    {
      "@type": "Question",
      "name": `What water parameters are recommended for ${product.title}?`,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": `For ${product.title}, maintain a stable ${product.waterType.toLowerCase()} environment. Recommended pH range: ${product.phMin || 6.5} - ${product.phMax || 8.0}. Temperature range: ${product.tempMin || 20}°C - ${product.tempMax || 30}°C.`
      }
    }
  ];

  if (product.faq && Array.isArray(product.faq)) {
    product.faq.forEach((item: any) => {
      faqQuestions.push({
        "@type": "Question",
        "name": item.q,
        "acceptedAnswer": {
          "@type": "Answer",
          "text": item.a
        }
      });
    });
  }

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": faqQuestions
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900 selection:bg-blue-100 pb-24 md:pb-12">
      {/* Dynamic JSON-LD structured data scripts */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      {/* Navigation / Breadcrumb */}
      <nav className="sticky top-0 z-40 bg-[#F5F7FA]/80 backdrop-blur-xl border-b border-slate-200/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-500">
            <Link href="/" className="hover:text-blue-600 transition-colors">Home</Link>
            <svg className="h-3 w-3 text-slate-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
            
            <Link href="/products" className="hover:text-blue-600 transition-colors">Shop</Link>
            <svg className="h-3 w-3 text-slate-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
            
            <Link href={`/products?category=${product.category}`} className="hover:text-blue-600 transition-colors">{product.category}</Link>
            <svg className="h-3 w-3 text-slate-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
            
            <span className="text-slate-900 font-extrabold truncate max-w-[100px] sm:max-w-[200px]">{product.title}</span>
          </div>

          <div className="flex items-center gap-3">
             <button className="h-10 w-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-rose-500 hover:border-rose-200 transition-all shadow-sm">
                <Heart className="h-4 w-4" />
             </button>
             <ShareButton title={product.title} text={product.description || undefined} />
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <ProductClientPage 
          productId={String(realProductId)}
          initialProduct={product}
          initialReviews={reviews}
          initialRecommendations={recommendations}
          allProducts={allProducts}
        />
      </main>
    </div>
  );
}
