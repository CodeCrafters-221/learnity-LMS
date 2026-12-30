import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { FooterServer } from '@/components/layout/FooterServer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata(
  'Page introuvable (404)',
  'La page que tu recherches n’existe pas ou a été déplacée sur Learnity.'
);

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 max-w-[720px] w-full mx-auto px-4 sm:px-6 py-16 flex items-center">
        <Card className="w-full rounded-3xl bg-white border border-border ring-0 p-8 sm:p-12 text-center space-y-5 shadow-none">
          <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#FF5218]">
            ERREUR 404
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Page introuvable
          </h1>
          <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
            Ce lien ne correspond à aucune page publiée sur Learnity. Tu peux explorer nos
            formations tech, le renforcement UNCHK ou le blog.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              nativeButton={false}
              render={<Link href="/formations" />}
              className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
            >
              Explorer les formations
            </Button>
            <Button
              nativeButton={false}
              variant="outline"
              render={<Link href="/renforcement" />}
              className="px-5 h-10 rounded-xl border-input hover:bg-background text-foreground text-xs font-bold"
            >
              Renforcement UNCHK
            </Button>
            <Button
              nativeButton={false}
              variant="outline"
              render={<Link href="/" />}
              className="px-5 h-10 rounded-xl border-input hover:bg-background text-foreground text-xs font-bold"
            >
              Retour à l&apos;accueil
            </Button>
          </div>
        </Card>
      </main>
      <FooterServer />
    </div>
  );
}
