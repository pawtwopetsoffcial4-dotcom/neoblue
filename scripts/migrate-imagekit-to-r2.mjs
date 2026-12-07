import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

function cleanEnv(value) {
  return (value || '').trim().replace(/^["']|["']$/g, '').trim();
}

function parseArgs(argv) {
  const args = { dir: '', dryRun: false, fetchRemote: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) {
      args.dir = argv[++i];
    } else if (a.startsWith('--dir=')) {
      args.dir = a.slice('--dir='.length);
    } else if (a === '--dry-run') {
      args.dryRun = true;
    } else if (a === '--fetch-remote') {
      args.fetchRemote = true;
    }
  }
  return args;
}

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
};

function guessMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function isImageKitUrl(url) {
  return typeof url === 'string' && (url.includes('ik.imagekit.io') || url.includes('imagekit.io'));
}

function extractCanonicalKeyFromIk(url) {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 1 && segments[0].length < 15) {
      return segments.slice(1).join('/');
    }
    return segments.join('/');
  } catch {
    return '';
  }
}

function indexLocalFiles(rootDir) {
  const byRelPath = new Map();
  const byBasename = new Map();
  if (!rootDir || !fs.existsSync(rootDir)) {
    return { byRelPath, byBasename, totalFiles: 0 };
  }

  let totalFiles = 0;
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        totalFiles++;
        const rel = path.relative(rootDir, full).replace(/\\/g, '/').replace(/^\/+/, '');
        byRelPath.set(rel.toLowerCase(), full);
        const base = path.basename(full).toLowerCase();
        if (!byBasename.has(base)) {
          byBasename.set(base, full);
        }
      }
    }
  }

  walk(rootDir);
  return { byRelPath, byBasename, totalFiles };
}

function findLocalFile(canonicalKey, fileIndex) {
  if (!canonicalKey) return null;
  const cleanKey = canonicalKey.replace(/^\/+/, '').toLowerCase();
  if (fileIndex.byRelPath.has(cleanKey)) {
    return fileIndex.byRelPath.get(cleanKey);
  }
  const base = path.basename(cleanKey).toLowerCase();
  if (fileIndex.byBasename.has(base)) {
    return fileIndex.byBasename.get(base);
  }
  // Check without leading account folder if export included account folder (e.g. dsh4kn2d6/products/x.jpg)
  for (const [rel, full] of fileIndex.byRelPath.entries()) {
    if (rel.endsWith('/' + cleanKey)) {
      return full;
    }
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const accountId = cleanEnv(process.env.R2_ACCOUNT_ID);
  const accessKeyId = cleanEnv(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = cleanEnv(process.env.R2_SECRET_ACCESS_KEY);
  const bucketName = cleanEnv(process.env.R2_BUCKET_NAME) || 'neoblue-media';
  const publicBase = (
    cleanEnv(process.env.NEXT_PUBLIC_R2_PUBLIC_URL) ||
    cleanEnv(process.env.NEXT_PUBLIC_CDN_URL_ENDPOINT)
  ).replace(/\/+$/, '');

  const mongoUri = cleanEnv(process.env.MONGODB_URI_DIRECT) || cleanEnv(process.env.MONGODB_URI);

  if (!mongoUri) {
    console.error('Missing MONGODB_URI_DIRECT or MONGODB_URI in .env.local');
    process.exit(1);
  }

  if (!args.dryRun && (!accountId || !accessKeyId || !secretAccessKey || !publicBase)) {
    console.error(
      'Missing R2 environment variables. Required: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, NEXT_PUBLIC_R2_PUBLIC_URL'
    );
    process.exit(1);
  }

  const r2Client =
    accountId && accessKeyId && secretAccessKey
      ? new S3Client({
          region: 'auto',
          endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
          credentials: { accessKeyId, secretAccessKey },
        })
      : null;

  const fileIndex = indexLocalFiles(args.dir ? path.resolve(args.dir) : '');
  if (args.dir) {
    console.log(`Indexed ${fileIndex.totalFiles} local files from: ${path.resolve(args.dir)}`);
  }

  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;

  // 1. Collect all unique ImageKit URLs across collections
  const urlToKey = new Map();
  const collect = (val) => {
    if (isImageKitUrl(val)) {
      const key = extractCanonicalKeyFromIk(val);
      if (key) urlToKey.set(val, key);
    }
  };

  const products = await db.collection('products').find({}).toArray();
  for (const p of products) {
    (p.images || []).forEach(collect);
    (p.videos || []).forEach(collect);
    collect(p.img);
  }

  const storeConfigs = await db.collection('storeconfigs').find({}).toArray();
  for (const cfg of storeConfigs) {
    Object.values(cfg.categoryImages || {}).forEach(collect);
    for (const slideList of [cfg.heroSlides, cfg.heroSlidesFishes, cfg.heroSlidesPlants]) {
      if (Array.isArray(slideList)) slideList.forEach((s) => collect(s?.bgImage));
    }
    collect(cfg.heroBgImage);
  }

  const combos = await db.collection('combos').find({}).toArray();
  for (const c of combos) {
    collect(c.coverImage);
    (c.images || []).forEach(collect);
  }

  const blogs = await db.collection('blogs').find({}).toArray();
  for (const b of blogs) {
    collect(b.coverImage);
    collect(b.seoImage);
    (b.galleryImages || []).forEach(collect);
  }

  const claims = await db.collection('claims').find({}).toArray();
  for (const cl of claims) {
    (cl.proofUrls || []).forEach(collect);
  }

  console.log(`Found ${urlToKey.size} unique ImageKit URLs across MongoDB.`);

  // 2. Upload each asset to R2 (or verify in dry-run)
  const migratedUrls = new Map();
  let uploadedCount = 0;
  let skippedExisting = 0;
  let missingSource = 0;
  const missingList = [];

  for (const [oldUrl, key] of urlToKey.entries()) {
    const newUrl = publicBase ? `${publicBase}/${key}` : `<R2_PUBLIC_URL>/${key}`;
    const localFile = args.dir ? findLocalFile(key, fileIndex) : null;

    if (!localFile && !args.fetchRemote) {
      missingSource++;
      missingList.push({ oldUrl, key });
      continue;
    }

    if (args.dryRun) {
      console.log(`[DRY RUN] ${key} (${localFile ? 'local: ' + localFile : 'remote'}) -> ${newUrl}`);
      migratedUrls.set(oldUrl, newUrl);
      continue;
    }

    // Check if object already exists in R2
    let exists = false;
    try {
      await r2Client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
      exists = true;
    } catch {
      exists = false;
    }

    if (exists) {
      skippedExisting++;
      migratedUrls.set(oldUrl, newUrl);
      continue;
    }

    let bodyBuffer = null;
    let contentType = guessMimeType(localFile || key);

    if (localFile) {
      bodyBuffer = fs.readFileSync(localFile);
    } else if (args.fetchRemote) {
      const res = await fetch(oldUrl);
      if (!res.ok) {
        console.warn(`Remote fetch failed (${res.status}) for ${oldUrl}`);
        missingSource++;
        missingList.push({ oldUrl, key });
        continue;
      }
      bodyBuffer = Buffer.from(await res.arrayBuffer());
      contentType = res.headers.get('content-type') || contentType;
    }

    await r2Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: bodyBuffer,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      })
    );
    uploadedCount++;
    migratedUrls.set(oldUrl, newUrl);
    console.log(`Uploaded: ${key}`);
  }

  // 3. Rewrite MongoDB URLs for migrated assets
  let updatedDocs = 0;
  const mapUrl = (val) => (typeof val === 'string' && migratedUrls.has(val) ? migratedUrls.get(val) : val);

  if (!args.dryRun && migratedUrls.size > 0) {
    for (const p of products) {
      const updates = {};
      if (Array.isArray(p.images)) {
        const nextImgs = p.images.map(mapUrl);
        if (JSON.stringify(nextImgs) !== JSON.stringify(p.images)) updates.images = nextImgs;
      }
      if (Array.isArray(p.videos)) {
        const nextVids = p.videos.map(mapUrl);
        if (JSON.stringify(nextVids) !== JSON.stringify(p.videos)) updates.videos = nextVids;
      }
      if (p.img && mapUrl(p.img) !== p.img) {
        updates.img = mapUrl(p.img);
      }
      if (Object.keys(updates).length > 0) {
        await db.collection('products').updateOne({ _id: p._id }, { $set: updates });
        updatedDocs++;
      }
    }

    for (const cfg of storeConfigs) {
      const updates = {};
      if (cfg.categoryImages && typeof cfg.categoryImages === 'object') {
        const nextCatImgs = { ...cfg.categoryImages };
        let changed = false;
        for (const [k, v] of Object.entries(nextCatImgs)) {
          const mapped = mapUrl(v);
          if (mapped !== v) {
            nextCatImgs[k] = mapped;
            changed = true;
          }
        }
        if (changed) updates.categoryImages = nextCatImgs;
      }
      for (const field of ['heroSlides', 'heroSlidesFishes', 'heroSlidesPlants']) {
        if (Array.isArray(cfg[field])) {
          const nextSlides = cfg[field].map((s) => (s?.bgImage ? { ...s, bgImage: mapUrl(s.bgImage) } : s));
          if (JSON.stringify(nextSlides) !== JSON.stringify(cfg[field])) {
            updates[field] = nextSlides;
          }
        }
      }
      if (cfg.heroBgImage && mapUrl(cfg.heroBgImage) !== cfg.heroBgImage) {
        updates.heroBgImage = mapUrl(cfg.heroBgImage);
      }
      if (Object.keys(updates).length > 0) {
        await db.collection('storeconfigs').updateOne({ _id: cfg._id }, { $set: updates });
        updatedDocs++;
      }
    }

    for (const colInfo of [
      { name: 'combos', docs: combos, single: ['coverImage'], arrays: ['images'] },
      { name: 'blogs', docs: blogs, single: ['coverImage', 'seoImage'], arrays: ['galleryImages'] },
      { name: 'claims', docs: claims, single: [], arrays: ['proofUrls'] },
    ]) {
      for (const doc of colInfo.docs) {
        const updates = {};
        for (const f of colInfo.single) {
          if (doc[f] && mapUrl(doc[f]) !== doc[f]) updates[f] = mapUrl(doc[f]);
        }
        for (const f of colInfo.arrays) {
          if (Array.isArray(doc[f])) {
            const nextArr = doc[f].map(mapUrl);
            if (JSON.stringify(nextArr) !== JSON.stringify(doc[f])) updates[f] = nextArr;
          }
        }
        if (Object.keys(updates).length > 0) {
          await db.collection(colInfo.name).updateOne({ _id: doc._id }, { $set: updates });
          updatedDocs++;
        }
      }
    }
  }

  console.log('\n=== Cloudflare R2 Migration Summary ===');
  console.log({
    dryRun: args.dryRun,
    totalImageKitUrls: urlToKey.size,
    uploadedToR2: uploadedCount,
    alreadyInR2: skippedExisting,
    dbDocumentsUpdated: updatedDocs,
    missingLocalSource: missingSource,
  });

  if (missingList.length > 0) {
    console.log('\nSample missing source keys (first 10):');
    missingList.slice(0, 10).forEach((m) => console.log(' -', m.key));
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
