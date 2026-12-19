import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata('Tableau de bord');

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
