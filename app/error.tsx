'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AppError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error('[Learnity AppError]', error);
  }, [error]);

  const handleRecover = () => {
    if (typeof retry === 'function') {
      retry();
    } else if (typeof reset === 'function') {
      reset();
    } else {
      window.location.reload();
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center space-y-5 shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
          <AlertTriangle className="h-6 w-6" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">
            Une erreur inattendue est survenue
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            La page n&apos;a pas pu se charger correctement. Tu peux réessayer ou revenir à l&apos;accueil.
          </p>
          {error?.digest ? (
            <p className="text-[11px] font-mono text-muted-foreground/80">
              Réf. erreur : {error.digest}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            onClick={handleRecover}
            className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white font-bold cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 mr-2" />
            Réessayer
          </Button>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-9 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-sm font-semibold transition-colors"
          >
            <Home className="w-4 h-4 mr-2" />
            Accueil
          </Link>
        </div>
      </div>
    </div>
  );
}
