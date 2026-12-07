import { NextRequest, NextResponse } from 'next/server';
import {
  buildR2StorageKey,
  getMissingR2EnvVars,
  uploadToR2,
  validateMediaUpload,
} from '@/lib/storage/r2';
import { getMediaUrl } from '@/lib/media';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const missing = getMissingR2EnvVars();
    if (missing.length > 0) {
      return NextResponse.json(
        {
          error: `Cloudflare R2 is not configured yet. Missing environment variables: ${missing.join(', ')}.`,
          missingEnvVars: missing,
        },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const fileName = (formData.get('fileName') as string) || file?.name || `upload_${Date.now()}`;
    const folder = (formData.get('folder') as string) || 'products';

    if (!file) {
      return NextResponse.json({ error: 'No file provided for upload.' }, { status: 400 });
    }

    const contentType = file.type || 'application/octet-stream';
    const validationError = validateMediaUpload(contentType, file.size);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const { key, cleanFileName } = buildR2StorageKey(folder, fileName);
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const r2Result = await uploadToR2(buffer, key, contentType);
    const publicUrl = r2Result.publicUrl;

    if (!publicUrl) {
      return NextResponse.json(
        {
          error: 'Cloudflare R2 public URL is missing. Please set NEXT_PUBLIC_R2_PUBLIC_URL (or NEXT_PUBLIC_CDN_URL_ENDPOINT).',
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      key: r2Result.key,
      fileId: r2Result.key,
      name: cleanFileName,
      url: publicUrl,
      secure_url: publicUrl,
      thumbnailUrl: getMediaUrl(publicUrl, { width: 160, height: 160 }),
      filePath: `/${r2Result.key}`,
      provider: 'cloudflare-r2',
      r2Archived: true,
    });
  } catch (error: any) {
    console.error('Cloudflare R2 upload error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to upload media file to Cloudflare R2.' },
      { status: 500 }
    );
  }
}
