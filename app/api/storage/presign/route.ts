import { NextRequest, NextResponse } from 'next/server';
import {
  buildR2StorageKey,
  getMissingR2EnvVars,
  getPresignedUploadUrl,
  validateMediaUpload,
} from '@/lib/storage/r2';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const missing = getMissingR2EnvVars();
    if (missing.length > 0) {
      return NextResponse.json(
        {
          directUpload: false,
          error: `Cloudflare R2 is not configured yet. Missing environment variables: ${missing.join(', ')}.`,
          missingEnvVars: missing,
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const fileName = String(body?.fileName || `upload_${Date.now()}`);
    const contentType = String(body?.contentType || 'application/octet-stream');
    const folder = String(body?.folder || 'products');
    const fileSize = typeof body?.fileSize === 'number' ? body.fileSize : undefined;

    const validationError = validateMediaUpload(contentType, fileSize);
    if (validationError) {
      return NextResponse.json({ directUpload: false, error: validationError }, { status: 400 });
    }

    const { key, cleanFileName } = buildR2StorageKey(folder, fileName);
    const { uploadUrl, publicUrl } = await getPresignedUploadUrl(key, contentType, 900);

    return NextResponse.json({
      directUpload: true,
      uploadUrl,
      key,
      name: cleanFileName,
      filePath: `/${key}`,
      url: publicUrl,
      secure_url: publicUrl,
      publicUrl,
      contentType,
      provider: 'cloudflare-r2',
    });
  } catch (error: any) {
    console.error('Cloudflare R2 presign error:', error);
    return NextResponse.json(
      {
        directUpload: false,
        error: error?.message || 'Failed to generate Cloudflare R2 upload URL.',
      },
      { status: 500 }
    );
  }
}
