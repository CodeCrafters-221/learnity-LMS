import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/components/providers/AppProvider';
import { ConvexAppProvider } from '@/components/providers/ConvexAppProvider';
import { ConvexClientProvider } from '@/components/providers/ConvexClientProvider';
import { Toaster } from '@/components/ui/sonner';
import { isConvexConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';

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

export const metadata: Metadata = {
  title: 'Learnity — Le déclic qui lance ta carrière tech.',
  description:
    'Des cours clairs en vidéo et en texte, du code à copier, des quiz corrigés, des projets concrets et du renforcement UNCHK.',
  icons: {
    icon: '/assets/aistudio/learnity-symbole-orange_bec329c0.png',
    shortcut: '/assets/aistudio/learnity-symbole-orange_bec329c0.png',
    apple: '/assets/aistudio/learnity-symbole-orange_bec329c0.png',
  },
  openGraph: {
    title: 'Learnity — Le déclic qui lance ta carrière tech.',
    description:
      'Formations tech en français et renforcement universitaire UNCHK. Paiement Wave, Orange Money et Visa.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Learnity — Le déclic qui lance ta carrière tech.',
    description:
      'Formations tech en français et renforcement universitaire UNCHK.',
  },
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
    <html lang="fr" data-scroll-behavior="smooth" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body suppressHydrationWarning className="min-h-screen bg-background text-foreground font-sans antialiased">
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
