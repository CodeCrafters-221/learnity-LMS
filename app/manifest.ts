import type { MetadataRoute } from 'next';
import { DEFAULT_SITE_DESCRIPTION, DEFAULT_SITE_NAME } from '@/lib/seo/config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${DEFAULT_SITE_NAME} — Formations Tech & Renforcement UNCHK`,
    short_name: DEFAULT_SITE_NAME,
    description: DEFAULT_SITE_DESCRIPTION,
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF8F5',
    theme_color: '#FF5218',
    lang: 'fr',
    icons: [
      {
        src: '/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/assets/aistudio/learnity-symbole-orange_bec329c0.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
