import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata('Lab de pratique');

export default function PrivatePratiqueLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
