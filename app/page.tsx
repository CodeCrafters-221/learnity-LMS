import type { Metadata } from 'next';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { HomeLanding } from '@/components/home/HomeLanding';
import { buildStaticRouteMetadata } from '@/lib/seo/server';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/', { absoluteTitle: true });
}

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <Navbar />
      <main className="flex-1">
        <HomeLanding />
      </main>
      <Footer />
    </div>
  );
}
