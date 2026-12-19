import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/components/providers/AppProvider';
import { ConvexAppProvider } from '@/components/providers/ConvexAppProvider';
import { ConvexClientProvider } from '@/components/providers/ConvexClientProvider';
import { JsonLd } from '@/components/seo/JsonLd';
import { Toaster } from '@/components/ui/sonner';
import { isConvexConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import {
  absoluteUrl,
  DEFAULT_KEYWORDS,
  DEFAULT_LOCALE,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  DEFAULT_SITE_TITLE,
  DEFAULT_TITLE_TEMPLATE,
  getSiteUrl,
} from '@/lib/seo/config';
import {
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
} from '@/lib/seo/jsonld';
import { getDynamicPageSeo } from '@/lib/seo/server';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const { global } = await getDynamicPageSeo('global');
  const siteName = global?.siteName || DEFAULT_SITE_NAME;
  const defaultTitle = global?.metaTitle || DEFAULT_SITE_TITLE;
  const titleTemplate = global?.titleTemplate || DEFAULT_TITLE_TEMPLATE;
  const description = global?.metaDescription || DEFAULT_SITE_DESCRIPTION;
  const ogImage = absoluteUrl(global?.ogImageUrl || DEFAULT_OG_IMAGE_PATH);

  return {
    metadataBase: new URL(getSiteUrl()),
    applicationName: siteName,
    title: {
      default: defaultTitle,
      template: titleTemplate,
    },
    description,
    keywords: global?.keywords ?? DEFAULT_KEYWORDS,
    authors: [{ name: siteName, url: getSiteUrl() }],
    creator: siteName,
    publisher: siteName,
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
    icons: {
      icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
      shortcut: '/favicon.svg',
      apple: '/favicon.svg',
    },
    openGraph: {
      type: 'website',
      locale: DEFAULT_LOCALE,
      siteName,
      title: defaultTitle,
      description,
      url: getSiteUrl(),
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: defaultTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: defaultTitle,
      description,
      ...(global?.twitterHandle ? { site: global.twitterHandle } : {}),
      images: [ogImage],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const convexReady = isConvexConfigured();
  let initialToken: string | null = null;
  if (convexReady) {
    try {
      initialToken = (await getConvexAuthNextServer()?.getToken()) ?? null;
    } catch {
      initialToken = null;
    }
  }

  return (
    <html lang="fr" data-scroll-behavior="smooth" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body suppressHydrationWarning className="min-h-screen bg-background text-foreground font-sans antialiased">
        <JsonLd data={[buildOrganizationJsonLd(), buildWebsiteJsonLd()]} />
        <ConvexClientProvider initialToken={initialToken}>
          {convexReady ? (
            // Convex configured: live reactive data from the real backend.
            <ConvexAppProvider>
              {children}
              <Toaster theme="light" position="bottom-right" richColors />
            </ConvexAppProvider>
          ) : (
            // Convex not configured: fall back to the legacy /tmp JSON store (demo mode).
            <AppProvider>
              {children}
              <Toaster theme="light" position="bottom-right" richColors />
            </AppProvider>
          )}
        </ConvexClientProvider>
      </body>
    </html>
  );
}
