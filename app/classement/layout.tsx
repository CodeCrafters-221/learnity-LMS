import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata('Classement');

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
