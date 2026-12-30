import mongoose from 'mongoose';
import BlogCategory from '@/lib/models/BlogCategory';

export const BLOG_CATEGORY_PRESETS = [
  'Buying Guide',
  'Fish Care',
  'Beginner Guide',
  'Tank Setup',
  'Shrimps & Snails',
  'Plants',
] as const;

export const slugifyBlogValue = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function sanitizeBlogFaqs(
  input: unknown
): Array<{ question: string; answer: string }> {
  if (!Array.isArray(input)) return [];
  return input
    .map((item: any) => ({
      question: String(item?.question ?? '').trim(),
      answer: String(item?.answer ?? '').trim(),
    }))
    .filter((item) => item.question.length > 0 && item.answer.length > 0);
}

/**
 * Resolves a blog category input (ObjectId string, preset name, slug, or empty)
 * into a valid BlogCategory ObjectId or null. Auto-creates the category doc if a
 * valid name is selected before the BlogCategory collection has been seeded.
 */
export async function resolveBlogCategoryId(
  input: unknown
): Promise<mongoose.Types.ObjectId | string | null> {
  if (input === null || input === undefined) return null;

  if (typeof input === 'object' && input !== null && '_id' in (input as any)) {
    return resolveBlogCategoryId((input as any)._id);
  }

  const raw = String(input).trim();
  if (!raw) return null;

  if (mongoose.Types.ObjectId.isValid(raw) && /^[a-fA-F0-9]{24}$/.test(raw)) {
    return raw;
  }

  const slug = slugifyBlogValue(raw);
  if (!slug) return null;

  let existing = await BlogCategory.findOne({ slug }).select('_id');
  if (!existing) {
    existing = await BlogCategory.create({
      name: raw,
      slug,
      description: `${raw} articles and guides from NeoBlue`,
      isActive: true,
      blogsCount: 0,
    });
  }

  return existing._id;
}
