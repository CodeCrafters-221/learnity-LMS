import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono, Bricolage_Grotesque } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/components/providers/AppProvider';
import { ConvexAppProvider } from '@/components/providers/ConvexAppProvider';
import { ConvexClientProvider } from '@/components/providers/ConvexClientProvider';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { JsonLd } from '@/components/seo/JsonLd';
import { NavigationProgress } from '@/components/shared/NavigationProgress';
import { PwaInstallPrompt } from '@/components/shared/PwaInstallPrompt';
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

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-bricolage',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  applicationName: DEFAULT_SITE_NAME,
  title: {
    default: DEFAULT_SITE_TITLE,
    template: DEFAULT_TITLE_TEMPLATE,
  },
  description: DEFAULT_SITE_DESCRIPTION,
  keywords: DEFAULT_KEYWORDS,
  authors: [{ name: DEFAULT_SITE_NAME, url: getSiteUrl() }],
  creator: DEFAULT_SITE_NAME,
  publisher: DEFAULT_SITE_NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.svg',
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: DEFAULT_SITE_NAME,
  },
  openGraph: {
    type: 'website',
    locale: DEFAULT_LOCALE,
    siteName: DEFAULT_SITE_NAME,
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    url: getSiteUrl(),
    images: [
      {
        url: absoluteUrl(DEFAULT_OG_IMAGE_PATH),
        width: 1200,
        height: 630,
        alt: DEFAULT_SITE_TITLE,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    images: [absoluteUrl(DEFAULT_OG_IMAGE_PATH)],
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

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F2EFE9' },
    { media: '(prefers-color-scheme: dark)', color: '#211F1D' },
  ],
};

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
    <html
      lang="fr"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} ${bricolageGrotesque.variable}`}
    >
      <body suppressHydrationWarning className="min-h-screen bg-background text-foreground font-sans antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <JsonLd data={[buildOrganizationJsonLd(), buildWebsiteJsonLd()]} />
          <ConvexClientProvider initialToken={initialToken}>
            {convexReady ? (
              // Convex configured: live reactive data from the real backend.
              <ConvexAppProvider>
                {children}
                <Toaster position="bottom-right" richColors />
              </ConvexAppProvider>
            ) : (
              // Convex not configured: fall back to the legacy /tmp JSON store (demo mode).
              <AppProvider>
                {children}
                <Toaster position="bottom-right" richColors />
              </AppProvider>
            )}
          </ConvexClientProvider>
          <PwaInstallPrompt />
        </ThemeProvider>
      </body>
    </html>
  );
}
