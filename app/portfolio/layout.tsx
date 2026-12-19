import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata('Mon portfolio');

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
