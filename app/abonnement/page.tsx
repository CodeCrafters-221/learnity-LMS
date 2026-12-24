import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';
import AbonnementClient from './AbonnementClient';

export const metadata: Metadata = createNoIndexMetadata(
  'Mon abonnement',
  'Gère ton abonnement Learnity, tes achats à vie et télécharge tes reçus.'
);

export default function AbonnementPage() {
  return <AbonnementClient />;
}
