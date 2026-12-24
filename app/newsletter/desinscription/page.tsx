import type { Metadata } from 'next';
import { UnsubscribeClient } from './UnsubscribeClient';

export const metadata: Metadata = {
  title: 'Désinscription newsletter',
  description: 'Gère ta désinscription à la newsletter Learnity en un clic.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function NewsletterUnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';
  return <UnsubscribeClient token={token} />;
}
