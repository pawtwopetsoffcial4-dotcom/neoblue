import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Legacy ImageKit auth route replaced by Cloudflare R2 (/api/storage/presign).
 * Kept so stale clients receive a clean response without signing ImageKit tokens.
 */
export async function GET() {
  return NextResponse.json({
    disabled: true,
    provider: 'cloudflare-r2',
    presignEndpoint: '/api/storage/presign',
    uploadEndpoint: '/api/storage/upload',
  });
}
