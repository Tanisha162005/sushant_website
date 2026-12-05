import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { courses } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { generateSignedDownloadUrl } from '@/lib/r2-upload';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

// Cache signed R2 redirects in memory for 25 minutes to eliminate redundant DB + R2 calls
const thumbnailCache = new Map<string, { url: string; expiresAt: number }>();
const CACHE_TTL_MS = 25 * 60 * 1000;

/**
 * GET /api/courses/[id]/thumbnail
 *
 * Generates (or returns cached) signed R2 download URL for the course thumbnail
 * and redirects to it with public Cache-Control headers.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const cached = thumbnailCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.redirect(cached.url, {
        status: 302,
        headers: {
          'Cache-Control': 'public, max-age=1500, s-maxage=1500, stale-while-revalidate=1800',
        },
      });
    }

    const result = await db
      .select({ imageUrl: courses.imageUrl })
      .from(courses)
      .where(eq(courses.id, id))
      .limit(1);

    const course = result[0];

    if (!course || !course.imageUrl) {
      return NextResponse.json(
        { success: false, message: 'Thumbnail not found' },
        { status: 404 }
      );
    }

    const objectKey = course.imageUrl;

    // If it's already a full URL (external link), redirect directly
    if (objectKey.startsWith('http://') || objectKey.startsWith('https://')) {
      thumbnailCache.set(id, { url: objectKey, expiresAt: Date.now() + CACHE_TTL_MS });
      return NextResponse.redirect(objectKey, {
        status: 302,
        headers: {
          'Cache-Control': 'public, max-age=1500, s-maxage=1500, stale-while-revalidate=1800',
        },
      });
    }

    // Generate a signed R2 URL (valid for 1 hour)
    const signedUrl = await generateSignedDownloadUrl(objectKey, 3600);
    thumbnailCache.set(id, { url: signedUrl, expiresAt: Date.now() + CACHE_TTL_MS });

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'public, max-age=1500, s-maxage=1500, stale-while-revalidate=1800',
      },
    });
  } catch (error) {
    logger.error('[Thumbnail] Failed to generate thumbnail URL:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to load thumbnail' },
      { status: 500 }
    );
  }
}
