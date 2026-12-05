import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { db } from '@/db';
import { courses } from '@/db/schema';
import { eq, asc } from 'drizzle-orm';
import { logger } from '@/lib/logger';

export const revalidate = 60;

const getCachedPublicCourses = unstable_cache(
  async () => {
    return db
      .select()
      .from(courses)
      .where(eq(courses.status, 'published'))
      .orderBy(asc(courses.createdAt));
  },
  ['public-courses-api'],
  { revalidate: 60, tags: ['courses'] }
);

// GET published courses for the public frontend
export async function GET() {
  try {
    const publishedDbCourses = await getCachedPublicCourses();

    // Transform imageUrl from R2 object keys to proxy URLs
    const coursesWithThumbnails = publishedDbCourses.map((course) => ({
      ...course,
      imageUrl: course.imageUrl
        ? (course.imageUrl.startsWith('http')
          ? course.imageUrl
          : `/api/courses/${course.id}/thumbnail`)
        : null,
    }));

    return NextResponse.json(
      { success: true, data: coursesWithThumbnails },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );

  } catch (error) {
    logger.error('Error fetching public courses from DB:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch courses', data: [] }, { status: 500 });
  }
}
