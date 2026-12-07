# Cloudflare R2 Media Hosting Setup Guide (Images & Videos)

NeoBlue uses **Cloudflare R2** for permanent image & video hosting with **\$0 egress bandwidth fees**, direct browser presigned uploads, and a server-side fallback upload endpoint.

---

## 1. Create a Cloudflare R2 Bucket
1. Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) -> **R2 Object Storage**.
2. Click **Create bucket** (for example: `neoblue-media`).
3. Leave location on **Automatic** and create the bucket.

---

## 2. Enable Public Access URL
In your bucket's **Settings** tab -> **Public Access**:
- **Option A (Fastest):** Under **R2.dev subdomain**, click **Allow Access**. Copy your public URL (e.g., `https://pub-xxxxxxxxxxxxxxxxxxxx.r2.dev`).
- **Option B (Recommended for production):** Under **Custom Domains**, connect a subdomain on `neoblue.in` such as `https://media.neoblue.in` (Cloudflare automatically adds DNS + SSL).
  - *Optional:* If using a Custom Domain and you want Cloudflare on-the-fly WebP/AVIF resizing, enable **Cloudflare Speed -> Optimization -> Image Transformations** on `neoblue.in` and set `NEXT_PUBLIC_CF_IMAGE_TRANSFORM=true`.

---

## 3. Configure R2 CORS Policy (Required for Direct Browser Uploads)
To allow admin, vendor, and customer unboxing video uploads directly from the browser to R2 without hitting Railway server memory limits:
1. Open your bucket -> **Settings** -> **CORS Policy** -> **Add CORS policy**.
2. Paste this JSON:

```json
[
  {
    "AllowedOrigins": [
      "https://neoblue.in",
      "https://www.neoblue.in",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```
*(Even before CORS is added, smaller files automatically fall back through `/api/storage/upload` on the server.)*

---

## 4. Create R2 API Credentials
1. Go to **R2 Object Storage** -> **Manage R2 API Tokens** -> **Create API token**.
2. Permissions: **Object Read & Write**, scoped to your `neoblue-media` bucket (or all buckets).
3. Copy:
   - **Account ID** (from the R2 overview right sidebar or API token page)
   - **Access Key ID**
   - **Secret Access Key**

---

## 5. Set Environment Variables (`.env.local` & Railway)

Add these 5 variables to both `.env.local` (for local dev/migration) and your **Railway Service Variables**:

```env
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=neoblue-media
NEXT_PUBLIC_R2_PUBLIC_URL=https://pub-xxxxxxxxxxxxxxxxxxxx.r2.dev
NEXT_PUBLIC_CDN_URL_ENDPOINT=https://pub-xxxxxxxxxxxxxxxxxxxx.r2.dev
```

*(Note: After adding `NEXT_PUBLIC_*` env vars on Railway, trigger a redeploy so Next.js bakes the public CDN URL into client bundles.)*

---

## 6. Bulk-Migrate Exported ImageKit Media to Cloudflare R2

Once you download/export your old media folder from ImageKit (or unzip it locally, e.g., to `C:\imagekit-export`):

1. Preview matches first (`--dry-run`):
   ```bash
   node scripts/migrate-imagekit-to-r2.mjs --dir "C:\path\to\imagekit-export" --dry-run
   ```
2. Run the actual upload & MongoDB URL rewrite:
   ```bash
   node scripts/migrate-imagekit-to-r2.mjs --dir "C:\path\to\imagekit-export"
   ```

The script automatically:
- Matches files by exact path (`products/...`, `categories/...`, `banners/...`) or filename.
- Skips objects already uploaded in R2.
- Uploads missing objects with 1-year `immutable` cache headers.
- Rewrites all matching `ik.imagekit.io` URLs across `products`, `storeconfigs`, `combos`, `blogs`, and `claims` in MongoDB to your new Cloudflare R2 URL.
