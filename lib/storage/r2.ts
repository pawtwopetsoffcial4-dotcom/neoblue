import crypto from 'crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

function cleanEnv(value?: string): string {
  if (!value || typeof value !== 'string') return '';
  return value.trim().replace(/^["']|["']$/g, '').trim();
}

export const R2_MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const R2_MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

export function getR2Config() {
  return {
    accountId: cleanEnv(process.env.R2_ACCOUNT_ID),
    accessKeyId: cleanEnv(process.env.R2_ACCESS_KEY_ID),
    secretAccessKey: cleanEnv(process.env.R2_SECRET_ACCESS_KEY),
    bucketName: cleanEnv(process.env.R2_BUCKET_NAME) || 'neoblue-media',
  };
}

export function getR2PublicBaseUrl(): string {
  const candidates = [
    cleanEnv(process.env.NEXT_PUBLIC_R2_PUBLIC_URL),
    cleanEnv(process.env.NEXT_PUBLIC_CDN_URL_ENDPOINT),
    cleanEnv(process.env.R2_PUBLIC_URL),
  ];

  for (const candidate of candidates) {
    if (
      candidate &&
      !candidate.includes('imagekit.io') &&
      !candidate.includes('cloudinary.com') &&
      !candidate.includes('YOUR_PUBLIC_ID') &&
      !candidate.includes('your-bucket-id')
    ) {
      return candidate.replace(/\/+$/, '');
    }
  }

  return '';
}

export function getR2PublicUrl(key: string): string {
  const base = getR2PublicBaseUrl();
  const cleanKey = key.replace(/^\/+/, '');
  if (!base) return '';
  return `${base}/${cleanKey}`;
}

/**
 * Checks if Cloudflare R2 S3 credentials are configured.
 */
export function isR2Configured(): boolean {
  const { accountId, accessKeyId, secretAccessKey } = getR2Config();
  return Boolean(accountId && accessKeyId && secretAccessKey);
}

/**
 * Returns a human-readable list of missing Cloudflare R2 environment variables.
 */
export function getMissingR2EnvVars(): string[] {
  const { accountId, accessKeyId, secretAccessKey } = getR2Config();
  const missing: string[] = [];
  if (!accountId) missing.push('R2_ACCOUNT_ID');
  if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (!getR2PublicBaseUrl()) missing.push('NEXT_PUBLIC_R2_PUBLIC_URL');
  return missing;
}

let cachedClientKey = '';
let cachedClient: S3Client | null = null;

/**
 * Returns S3 Client initialized for Cloudflare R2 S3-compatible API.
 */
export function getR2Client(): S3Client | null {
  if (!isR2Configured()) return null;

  const { accountId, accessKeyId, secretAccessKey } = getR2Config();
  const cacheKey = `${accountId}:${accessKeyId}`;
  if (cachedClient && cachedClientKey === cacheKey) {
    return cachedClient;
  }

  cachedClientKey = cacheKey;
  cachedClient = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return cachedClient;
}

/**
 * Sanitizes upload folder & filename into a safe canonical R2 object key.
 */
export function buildR2StorageKey(folder: string = 'products', fileName: string = 'upload'): {
  key: string;
  cleanFolder: string;
  cleanFileName: string;
} {
  const cleanFolder = folder
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim().replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .join('/') || 'products';

  const baseName = fileName.trim().split(/[/\\]/).pop() || `upload_${Date.now()}`;
  const cleanFileName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_') || `upload_${Date.now()}`;
  const uniqueSuffix = crypto.randomBytes(4).toString('hex');
  const key = `${cleanFolder}/${Date.now()}_${uniqueSuffix}_${cleanFileName}`;

  return { key, cleanFolder, cleanFileName };
}

/**
 * Validates uploaded media content-type and byte size.
 */
export function validateMediaUpload(contentType: string, sizeBytes?: number): string | null {
  const normalizedType = (contentType || '').toLowerCase().split(';')[0].trim();
  const isImage = normalizedType.startsWith('image/');
  const isVideo = normalizedType.startsWith('video/');

  if (!isImage && !isVideo) {
    return 'Only image and video files are allowed.';
  }

  if (typeof sizeBytes === 'number' && Number.isFinite(sizeBytes)) {
    const limit = isVideo ? R2_MAX_VIDEO_BYTES : R2_MAX_IMAGE_BYTES;
    if (sizeBytes > limit) {
      const limitMb = Math.round(limit / (1024 * 1024));
      return `File exceeds the maximum allowed size of ${limitMb}MB.`;
    }
  }

  return null;
}

/**
 * Uploads a file buffer directly to Cloudflare R2 permanent storage with 1-year CDN cache headers.
 */
export async function uploadToR2(
  buffer: Buffer | Uint8Array,
  key: string,
  contentType: string = 'image/jpeg'
): Promise<{ key: string; bucket: string; publicUrl: string }> {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured. Please set R2 environment variables.');
  }

  const cleanKey = key.replace(/^\/+/, '');

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: cleanKey,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  );

  return {
    key: cleanKey,
    bucket: bucketName,
    publicUrl: getR2PublicUrl(cleanKey),
  };
}

/**
 * Generates a presigned URL for direct browser-to-R2 uploads.
 */
export async function getPresignedUploadUrl(
  key: string,
  contentType: string = 'image/jpeg',
  expiresInSeconds: number = 900
): Promise<{ uploadUrl: string; key: string; publicUrl: string }> {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured.');
  }

  const cleanKey = key.replace(/^\/+/, '');

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: cleanKey,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });

  return {
    uploadUrl,
    key: cleanKey,
    publicUrl: getR2PublicUrl(cleanKey),
  };
}

/**
 * Checks whether an object exists in Cloudflare R2.
 */
export async function objectExistsInR2(key: string): Promise<boolean> {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  if (!client) return false;

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: key.replace(/^\/+/, ''),
      })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Deletes an object from Cloudflare R2 permanent storage.
 */
export async function deleteFromR2(key: string): Promise<boolean> {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  if (!client) return false;

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucketName,
        Key: key.replace(/^\/+/, ''),
      })
    );
    return true;
  } catch (err) {
    console.error('Failed to delete object from R2:', err);
    return false;
  }
}
