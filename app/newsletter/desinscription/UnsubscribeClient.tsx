'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type UnsubscribeState =
  | { status: 'loading' }
  | { status: 'success'; message: string; maskedEmail?: string }
  | { status: 'error'; message: string };

export function UnsubscribeClient({ token }: { token: string }) {
  const [state, setState] = useState<UnsubscribeState>(
    token
      ? { status: 'loading' }
      : {
          status: 'error',
          message: 'Lien de désinscription incomplet. Utilise le lien présent en bas de nos e-mails.',
        }
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const run = async () => {
      try {
        const res = await fetch('/api/newsletter/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          message?: string;
          error?: string;
          maskedEmail?: string;
        };
        if (cancelled) return;

        if (res.ok && data.ok) {
          setState({
            status: 'success',
            message:
              data.message || 'Tu as bien été désinscrit de la newsletter Learnity.',
            maskedEmail: data.maskedEmail,
          });
        } else {
          setState({
            status: 'error',
            message:
              data.error || 'Ce lien de désinscription est introuvable ou expiré.',
          });
        }
      } catch {
        if (cancelled) return;
        setState({
          status: 'error',
          message: 'Erreur réseau. Réessaie dans un instant.',
        });
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />

      <main className="flex-1 max-w-lg w-full mx-auto px-4 sm:px-6 py-16 flex items-center justify-center">
        <Card className="w-full rounded-3xl bg-white border border-border ring-0 p-8 sm:p-10 text-center space-y-5 shadow-none">
          {state.status === 'loading' && (
            <>
              <div className="w-12 h-12 rounded-2xl bg-background border border-border mx-auto flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-[#FF5218] animate-spin" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-extrabold text-foreground">
                  Désinscription en cours…
                </h1>
                <p className="text-sm text-muted-foreground">
                  Nous mettons à jour tes préférences newsletter.
                </p>
              </div>
            </>
          )}

          {state.status === 'success' && (
            <>
              <div className="w-12 h-12 rounded-2xl bg-[#EAF7EF] border border-[#CBEAD7] mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-[#1D9A56]" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-extrabold text-foreground">
                  Désinscription confirmée
                </h1>
                <p className="text-sm text-[#5C5953] leading-relaxed">{state.message}</p>
                {state.maskedEmail && (
                  <p className="text-xs font-mono text-muted-foreground">{state.maskedEmail}</p>
                )}
              </div>
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Button
                  nativeButton={false}
                  render={<Link href="/" />}
                  className="w-full sm:w-auto h-11 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                >
                  Retour à l&apos;accueil
                </Button>
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={<Link href="/blog#newsletter" />}
                  className="w-full sm:w-auto h-11 px-5 rounded-xl border-input text-sm font-bold text-foreground"
                >
                  Se réinscrire plus tard
                </Button>
              </div>
            </>
          )}

          {state.status === 'error' && (
            <>
              <div className="w-12 h-12 rounded-2xl bg-[#FEECEE] border border-[#F5C6CB] mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-[#D9383A]" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-extrabold text-foreground">
                  Lien invalide
                </h1>
                <p className="text-sm text-[#5C5953] leading-relaxed">{state.message}</p>
              </div>
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Button
                  nativeButton={false}
                  render={<Link href="/" />}
                  className="w-full sm:w-auto h-11 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                >
                  Retour à l&apos;accueil
                </Button>
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={<Link href="/contact" />}
                  className="w-full sm:w-auto h-11 px-5 rounded-xl border-input text-sm font-bold text-foreground"
                >
                  Contacter l&apos;équipe
                </Button>
              </div>
            </>
          )}
        </Card>
      </main>

      <Footer />
    </div>
  );
}
