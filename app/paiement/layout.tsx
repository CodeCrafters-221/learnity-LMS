import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata('Paiement sécurisé');

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
