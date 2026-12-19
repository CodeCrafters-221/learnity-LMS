import type { Metadata } from 'next';
import {
  absoluteUrl,
  DEFAULT_KEYWORDS,
  DEFAULT_LOCALE,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
} from './config';

export interface SeoOverrideInput {
  metaTitle?: string | null;
  metaDescription?: string | null;
  ogImageUrl?: string | null;
  canonicalUrl?: string | null;
  noIndex?: boolean | null;
  keywords?: string[] | null;
}

export interface BuildMetadataOptions {
  title: string;
  description?: string;
  path: string;
  absoluteTitle?: boolean;
  ogType?: 'website' | 'article';
  ogImage?: string | null;
  useSegmentOgImage?: boolean;
  keywords?: string[];
  noIndex?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
  siteName?: string;
  twitterHandle?: string;
  canonicalOverride?: string | null;
}

export const NO_INDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
  },
};

export function createNoIndexMetadata(title: string, description?: string): Metadata {
  return {
    title,
    description,
    robots: NO_INDEX_ROBOTS,
  };
}

export function truncateDescription(text: string, maxLength = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const sliced = clean.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function buildMetadata(options: BuildMetadataOptions): Metadata {
  const siteName = options.siteName || DEFAULT_SITE_NAME;
  const description = truncateDescription(
    options.description || DEFAULT_SITE_DESCRIPTION
  );
  const canonical = options.canonicalOverride
    ? absoluteUrl(options.canonicalOverride)
    : absoluteUrl(options.path);

  const explicitOgImage = options.ogImage
    ? absoluteUrl(options.ogImage)
    : options.useSegmentOgImage
      ? undefined
      : absoluteUrl(DEFAULT_OG_IMAGE_PATH);

  const keywords =
    options.keywords && options.keywords.length > 0
      ? Array.from(new Set(options.keywords))
      : DEFAULT_KEYWORDS;

  const robots: Metadata['robots'] = options.noIndex
    ? {
        index: false,
        follow: true,
        googleBot: {
          index: false,
          follow: true,
        },
      }
    : {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          'max-image-preview': 'large',
          'max-snippet': -1,
          'max-video-preview': -1,
        },
      };

  const titleValue: Metadata['title'] = options.absoluteTitle
    ? { absolute: options.title }
    : options.title;

  const openGraph: NonNullable<Metadata['openGraph']> = {
    type: options.ogType ?? 'website',
    locale: DEFAULT_LOCALE,
    url: canonical,
    siteName,
    title: options.title,
    description,
    ...(explicitOgImage
      ? {
          images: [
            {
              url: explicitOgImage,
              width: 1200,
              height: 630,
              alt: options.title,
            },
          ],
        }
      : {}),
    ...(options.ogType === 'article'
      ? {
          publishedTime: options.publishedTime,
          modifiedTime: options.modifiedTime,
          authors: options.authors,
        }
      : {}),
  };

  const twitter: NonNullable<Metadata['twitter']> = {
    card: 'summary_large_image',
    title: options.title,
    description,
    ...(options.twitterHandle ? { site: options.twitterHandle } : {}),
    ...(explicitOgImage ? { images: [explicitOgImage] } : {}),
  };

  return {
    title: titleValue,
    description,
    keywords,
    alternates: {
      canonical,
    },
    robots,
    openGraph,
    twitter,
  };
}
