import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata('Communauté');

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
