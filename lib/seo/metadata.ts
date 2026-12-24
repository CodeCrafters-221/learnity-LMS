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
  seoOverride?: SeoOverrideInput | null;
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
  const override = options.seoOverride;
  const siteName = options.siteName || DEFAULT_SITE_NAME;
  const resolvedTitle = override?.metaTitle?.trim() || options.title;
  const description = truncateDescription(
    override?.metaDescription?.trim() ||
      options.description ||
      DEFAULT_SITE_DESCRIPTION
  );
  const canonicalInput =
    override?.canonicalUrl?.trim() || options.canonicalOverride?.trim();
  const canonical = canonicalInput
    ? absoluteUrl(canonicalInput)
    : absoluteUrl(options.path);

  const ogImageInput = override?.ogImageUrl?.trim() || options.ogImage?.trim();
  const explicitOgImage = ogImageInput
    ? absoluteUrl(ogImageInput)
    : options.useSegmentOgImage
      ? undefined
      : absoluteUrl(DEFAULT_OG_IMAGE_PATH);

  const mergedKeywords = [
    ...(override?.keywords ?? []),
    ...(options.keywords ?? []),
  ]
    .map((k) => k.trim())
    .filter(Boolean);
  const keywords =
    mergedKeywords.length > 0
      ? Array.from(new Set(mergedKeywords))
      : DEFAULT_KEYWORDS;

  const isNoIndex = Boolean(options.noIndex || override?.noIndex);
  const robots: Metadata['robots'] = isNoIndex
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
    ? { absolute: resolvedTitle }
    : resolvedTitle;

  const openGraph: NonNullable<Metadata['openGraph']> = {
    type: options.ogType ?? 'website',
    locale: DEFAULT_LOCALE,
    url: canonical,
    siteName,
    title: resolvedTitle,
    description,
    ...(explicitOgImage
      ? {
          images: [
            {
              url: explicitOgImage,
              width: 1200,
              height: 630,
              alt: resolvedTitle,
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
    title: resolvedTitle,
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
