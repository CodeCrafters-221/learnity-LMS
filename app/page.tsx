import type { Metadata } from 'next';
import { Navbar } from '@/components/layout/Navbar';
import { FooterServer } from '@/components/layout/FooterServer';
import { HomeLanding } from '@/components/home/HomeLanding';
import { getFormationsPageData } from '@/lib/server/formations-page';
import { buildStaticRouteMetadata } from '@/lib/seo/server';

export const dynamic = 'force-static';
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/', { absoluteTitle: true });
}

export default async function HomePage() {
  const { courses, categories } = await getFormationsPageData();

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main id="main-content" className="flex-1">
        <HomeLanding initialCourses={courses} initialCategories={categories} />
      </main>
      <FooterServer />
    </div>
  );
}
