import {
  absoluteUrl,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  getSiteUrl,
} from './config';

export function buildOrganizationJsonLd(siteName = DEFAULT_SITE_NAME) {
  const siteUrl = getSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: siteName,
    url: siteUrl,
    logo: absoluteUrl('/assets/aistudio/learnity-symbole-orange_bec329c0.png'),
    description: DEFAULT_SITE_DESCRIPTION,
    inLanguage: 'fr',
    areaServed: ['SN', 'CI', 'CM', 'ML', 'BF', 'BJ', 'TG', 'FR'],
  };
}

export function buildWebsiteJsonLd(siteName = DEFAULT_SITE_NAME) {
  const siteUrl = getSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteName,
    url: siteUrl,
    inLanguage: 'fr',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteUrl}/formations?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export interface CourseJsonLdInput {
  slug: string;
  title: string;
  description: string;
  level?: string;
  technology?: string;
  domain?: string;
  totalDuration?: string;
  lifetimePriceFcfa?: number;
  lessonCount?: number;
  ratingValue?: number | null;
  reviewCount?: number;
  path?: string;
  ueCode?: string;
}

export function buildCourseJsonLd(input: CourseJsonLdInput) {
  const url = absoluteUrl(input.path ?? `/cours/${input.slug}`);
  const offers =
    typeof input.lifetimePriceFcfa === 'number'
      ? {
          '@type': 'Offer',
          price: Math.max(0, input.lifetimePriceFcfa),
          priceCurrency: 'XOF',
          availability: 'https://schema.org/InStock',
          url,
        }
      : undefined;

  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: input.title,
    description: input.description,
    url,
    inLanguage: 'fr',
    educationalLevel: input.level,
    courseCode: input.ueCode,
    about: [input.domain, input.technology].filter(Boolean),
    provider: {
      '@type': 'EducationalOrganization',
      name: DEFAULT_SITE_NAME,
      sameAs: getSiteUrl(),
    },
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'online',
      inLanguage: 'fr',
      ...(input.totalDuration ? { courseWorkload: input.totalDuration } : {}),
    },
    ...(offers ? { offers } : {}),
    ...(input.ratingValue && input.reviewCount && input.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: input.ratingValue,
            reviewCount: input.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

export interface BlogPostingJsonLdInput {
  slug: string;
  title: string;
  description: string;
  authorName: string;
  publishedAt?: string;
  createdAt?: number;
  updatedAt?: number;
  category?: string;
  tags?: string[];
  imageUrl?: string;
}

export function buildBlogPostingJsonLd(input: BlogPostingJsonLdInput) {
  const url = absoluteUrl(`/blog/${input.slug}`);
  const image = input.imageUrl
    ? absoluteUrl(input.imageUrl)
    : absoluteUrl(`/blog/${input.slug}/opengraph-image`);

  const parsedPublished = input.publishedAt ? Date.parse(input.publishedAt) : NaN;
  const datePublished = Number.isFinite(parsedPublished)
    ? new Date(parsedPublished).toISOString()
    : input.createdAt
      ? new Date(input.createdAt).toISOString()
      : undefined;
  const dateModified = input.updatedAt
    ? new Date(input.updatedAt).toISOString()
    : undefined;

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: input.title,
    description: input.description,
    url,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    image: [image],
    inLanguage: 'fr',
    articleSection: input.category,
    keywords: input.tags?.join(', '),
    author: {
      '@type': 'Person',
      name: input.authorName || 'Équipe Learnity',
    },
    publisher: {
      '@type': 'Organization',
      name: DEFAULT_SITE_NAME,
      logo: {
        '@type': 'ImageObject',
        url: absoluteUrl('/assets/aistudio/learnity-symbole-orange_bec329c0.png'),
      },
    },
    ...(datePublished ? { datePublished } : {}),
    ...(dateModified ? { dateModified } : {}),
  };
}

export function buildFaqJsonLd(faqs: Array<{ question: string; answer: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildItemListJsonLd(
  name: string,
  items: Array<{ name: string; path: string }>
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      url: absoluteUrl(item.path),
    })),
  };
}
