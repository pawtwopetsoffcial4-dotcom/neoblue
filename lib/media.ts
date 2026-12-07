/**
 * NeoBlue Canonical Media & Cloudflare R2 CDN Architecture Layer
 *
 * Resolves canonical storage keys (e.g. "products/betta-halfmoon-01.webp") and
 * legacy URLs to Cloudflare R2 / custom CDN URLs cleanly.
 */

export interface MediaTransformOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'auto' | 'webp' | 'avif' | 'png' | 'jpg';
  crop?: 'maintain_ratio' | 'force' | 'at_least' | 'at_max' | 'extract';
  blur?: number;
  dpr?: number;
}

function cleanEndpoint(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim().replace(/\/+$/, '');
}

const rawR2Endpoint = cleanEndpoint(process.env.NEXT_PUBLIC_R2_PUBLIC_URL);
const rawCdnEndpoint = cleanEndpoint(process.env.NEXT_PUBLIC_CDN_URL_ENDPOINT);

// Active Cloudflare R2 / CDN public base URL (ignores legacy ImageKit/Cloudinary and unedited placeholders)
function isUsableCdnEndpoint(val: string): boolean {
  return Boolean(
    val &&
    !val.includes('imagekit.io') &&
    !val.includes('cloudinary.com') &&
    !val.includes('YOUR_PUBLIC_ID') &&
    !val.includes('your-bucket-id')
  );
}

export const CDN_URL_ENDPOINT =
  (isUsableCdnEndpoint(rawR2Endpoint) ? rawR2Endpoint : '') ||
  (isUsableCdnEndpoint(rawCdnEndpoint) ? rawCdnEndpoint : '');

const USE_CF_IMAGE_TRANSFORM =
  process.env.NEXT_PUBLIC_CF_IMAGE_TRANSFORM === 'true' &&
  Boolean(CDN_URL_ENDPOINT) &&
  !CDN_URL_ENDPOINT.includes('.r2.dev');

/**
 * Checks if a string is a full HTTP(S) URL
 */
export function isHttpUrl(str?: string | null): boolean {
  if (!str || typeof str !== 'string') return false;
  return str.startsWith('http://') || str.startsWith('https://');
}

/**
 * Checks if a URL is hosted on Cloudflare R2 or the configured Cloudflare custom CDN
 */
export function isR2Url(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  if (url.includes('.r2.dev') || url.includes('r2.cloudflarestorage.com')) return true;
  if (CDN_URL_ENDPOINT && url.startsWith(CDN_URL_ENDPOINT)) return true;
  return false;
}

/**
 * Checks if a URL is hosted on ImageKit
 */
export function isImageKitUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.includes('ik.imagekit.io') || url.includes('imagekit.io');
}

/**
 * Checks if a URL is hosted on Cloudinary or references dead legacy assets
 */
export function isCloudinaryUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.includes('cloudinary.com') || url.includes('mqbrqnmlcjf7sj1qbld9');
}

function isVideoKeyOrUrl(value: string): boolean {
  const pathOnly = value.split('?')[0].toLowerCase();
  return pathOnly.endsWith('.mp4') || pathOnly.endsWith('.webm') || pathOnly.endsWith('.mov') || pathOnly.endsWith('.m4v');
}

/**
 * Extracts the canonical storage key from a full CDN URL or relative path.
 */
export function extractStorageKey(urlOrKey?: string | null): string {
  if (!urlOrKey || typeof urlOrKey !== 'string') return '';
  const trimmed = urlOrKey.trim();

  // Local static asset (e.g. /illustrations/placeholder.png, /fishes_cat_cover/...)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/products/')) {
    return trimmed;
  }

  // Cloudinary URL or known dead legacy asset -> safe local placeholder
  if (isCloudinaryUrl(trimmed)) {
    return '/illustrations/placeholder.png';
  }

  // Cloudflare R2 URL (stripping any /cdn-cgi/image/... prefix if present)
  if (isR2Url(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      let path = parsed.pathname.replace(/^\/+/, '');
      if (path.startsWith('cdn-cgi/image/')) {
        const rest = path.slice('cdn-cgi/image/'.length);
        const firstSlash = rest.indexOf('/');
        path = firstSlash !== -1 ? rest.slice(firstSlash + 1) : '';
      }
      return path;
    } catch {
      return trimmed.replace(/^https?:\/\/[^\/]+\//, '').split('?')[0];
    }
  }

  // Legacy ImageKit URL -> extract canonical path without ImageKit account ID prefix
  if (isImageKitUrl(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 1 && segments[0].length < 15) {
        return segments.slice(1).join('/');
      }
      return segments.join('/');
    } catch {
      return trimmed.replace(/^https?:\/\/[^\/]+\//, '').split('?')[0];
    }
  }

  // Already a canonical key or raw relative path
  return trimmed.replace(/^\/+/, '');
}

/**
 * Builds Cloudflare Image Transformations directive string (for custom Cloudflare zones only).
 */
function buildCloudflareTransformDirectives(options: MediaTransformOptions = {}): string {
  const { width, height, quality = 80, format = 'auto', blur, dpr } = options;
  const parts: string[] = [];

  if (width) parts.push(`width=${width}`);
  if (height) parts.push(`height=${height}`);
  if (width && height) parts.push('fit=cover');
  if (quality) parts.push(`quality=${quality}`);
  if (format) parts.push(`format=${format}`);
  if (blur) parts.push(`blur=${Math.min(250, Math.max(1, blur))}`);
  if (dpr) parts.push(`dpr=${dpr}`);

  return parts.join(',');
}

/**
 * Primary Media URL Resolver:
 * Resolves any canonical storage key, R2 URL, or legacy ImageKit URL to Cloudflare R2.
 */
export function getMediaUrl(keyOrUrl?: string | null, options: MediaTransformOptions = {}): string {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return '';
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return '';

  // 1. Dead Cloudinary URLs immediately return local placeholder
  if (isCloudinaryUrl(trimmed)) {
    return '/illustrations/placeholder.png';
  }

  // 2. Local static assets remain local
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/products/')) {
    return trimmed;
  }

  // 3. Unsplash third-party URLs
  if (trimmed.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(trimmed);
      if (options.width) parsed.searchParams.set('w', String(options.width));
      if (options.quality) parsed.searchParams.set('q', String(options.quality));
      parsed.searchParams.set('auto', 'format');
      return parsed.toString();
    } catch {
      return trimmed;
    }
  }

  // 4. Other external third-party URLs (Stockcake, etc.) pass through unchanged
  if (isHttpUrl(trimmed) && !isR2Url(trimmed) && !isImageKitUrl(trimmed)) {
    return trimmed;
  }

  // 5. Legacy ImageKit URL when Cloudflare R2 endpoint is not yet configured -> return unchanged
  // (never turn into a broken local /products/... path; UI onError handlers fall back cleanly)
  if (isImageKitUrl(trimmed) && !CDN_URL_ENDPOINT) {
    return trimmed;
  }

  // 6. Existing R2 URL or canonical storage key
  const cleanKey = extractStorageKey(trimmed);
  if (!cleanKey) return trimmed;
  if (cleanKey.startsWith('/')) return cleanKey;

  const baseEndpoint =
    CDN_URL_ENDPOINT ||
    (isR2Url(trimmed) ? trimmed.replace(/^(https?:\/\/[^\/]+).*$/, '$1') : '');

  if (!baseEndpoint) {
    return isHttpUrl(trimmed) ? trimmed : '/illustrations/placeholder.png';
  }

  const normalizedKey = cleanKey.replace(/^\/+/, '');

  if (USE_CF_IMAGE_TRANSFORM && !isVideoKeyOrUrl(normalizedKey)) {
    const directives = buildCloudflareTransformDirectives(options);
    if (directives) {
      return `${baseEndpoint}/cdn-cgi/image/${directives}/${normalizedKey}`;
    }
  }

  return `${baseEndpoint}/${normalizedKey}`;
}

export function getThumbnailUrl(keyOrUrl?: string | null): string {
  return getMediaUrl(keyOrUrl, { width: 160, height: 160, quality: 75, format: 'auto' });
}

export function getCardImageUrl(keyOrUrl?: string | null): string {
  return getMediaUrl(keyOrUrl, { width: 500, height: 500, quality: 80, format: 'auto' });
}

export function getHeroImageUrl(keyOrUrl?: string | null): string {
  return getMediaUrl(keyOrUrl, { width: 1200, height: 1200, quality: 85, format: 'auto' });
}

export function getPlaceholderBlurUrl(keyOrUrl?: string | null): string {
  return getMediaUrl(keyOrUrl, { width: 30, quality: 20, blur: 20, format: 'webp' });
}

// Backward-compatible aliases for existing imports across the codebase
export const optimizeImage = (url?: string | null, width: number = 600, height?: number, quality: number = 80) =>
  getMediaUrl(url, { width, height, quality });

export const getImageKitUrl = (url?: string | null, options: MediaTransformOptions = {}) =>
  getMediaUrl(url, options);

export const getImageKitPlaceholder = (url?: string | null) =>
  getPlaceholderBlurUrl(url);
