import { Navbar } from '@/components/Navbar';
import { Hero } from '@/components/Hero';
import { About } from '@/components/About';
import { VideoSection } from '@/components/VideoSection';
import { Course } from '@/components/Course';
import { Brands } from '@/components/Brands';
import { Testimonials } from '@/components/Testimonials';
import { FAQ } from '@/components/FAQ';
import { Footer } from '@/components/Footer';
import { ClientSetup } from '@/components/ClientSetup';
import { FloatingElements } from '@/components/FloatingElements';
import { NewLaunchSection } from '@/components/NewLaunchSection';
import { NewLaunchModal } from '@/components/NewLaunchModal';
import { unstable_cache } from 'next/cache';
import { NEW_LAUNCH_CONFIG, isNewLaunchActive } from '@/config/newLaunch';
import { db } from '@/db';
import { courses } from '@/db/schema';
import { eq, asc } from 'drizzle-orm';

export const revalidate = 60;

/**
 * Home Page
 * =========
 * The main production website (WEBSITE_LIVE=true).
 *
 * Section order optimized for course conversions:
 *   Hero → Video (engage) → Course (convert) → About (trust) → Brands → Testimonials → FAQ → Footer
 */

interface CourseData {
  id: string;
  title: string;
  description: string;
  price: number;
  originalPrice: number | null;
  imageUrl?: string | null;
  downloadUrl: string | null;
}

const getCachedPublishedCourses = unstable_cache(
  async () => {
    return db
      .select({
        id: courses.id,
        title: courses.title,
        description: courses.description,
        price: courses.price,
        originalPrice: courses.originalPrice,
        imageUrl: courses.imageUrl,
        downloadUrl: courses.downloadUrl,
      })
      .from(courses)
      .where(eq(courses.status, 'published'))
      .orderBy(asc(courses.createdAt));
  },
  ['published-courses-home'],
  { revalidate: 60, tags: ['courses'] }
);

export default async function Home() {
  let initialCourses: CourseData[] = [];
  try {
    const publishedCourses = await getCachedPublishedCourses();

    initialCourses = publishedCourses.map(c => ({
      ...c,
      imageUrl: c.imageUrl
        ? (c.imageUrl.startsWith('http') ? c.imageUrl : `/api/courses/${c.id}/thumbnail`)
        : null,
    }));
  } catch {
    // Silently fail — Course component will fallback to client fetch or empty state if needed
  }

  const newLaunchCourse = isNewLaunchActive(NEW_LAUNCH_CONFIG)
    ? initialCourses.find((c) => c.id === NEW_LAUNCH_CONFIG.courseId) || null
    : null;
  const featuredCourse = newLaunchCourse || (initialCourses.length > 0 ? initialCourses[0] : null);

  return (
    <div className="flex flex-col min-h-screen relative">
      <FloatingElements />
      <ClientSetup />
      <Navbar />
      <Hero initialCourse={featuredCourse} />
      <NewLaunchSection course={newLaunchCourse} />
      <NewLaunchModal course={newLaunchCourse} />
      <div className="bg-glow bg-glow-1"></div>
      <div className="bg-glow bg-glow-2"></div>
      <div className="bg-glow bg-glow-3"></div>
      
      <VideoSection />
      <Course initialCourses={initialCourses} />
      <About />
      <Brands />
      <Testimonials />
      <FAQ />
      <Footer />
    </div>
  );
}
