'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Loader2, Lock, MailCheck, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { authClient } from '@/lib/auth-client';
import { isPendingUnchkVerification } from '@/lib/core/unchk-access';
import type { User } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface UnchkAccessGateProps {
  user: User | null | undefined;
  callbackURL?: string;
}

export function UnchkAccessGate({
  user,
  callbackURL = '/renforcement/mon-semestre',
}: UnchkAccessGateProps) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const pendingVerification = isPendingUnchkVerification(user);

  const handleResendVerification = async () => {
    if (!user?.email || sending) return;
    setSending(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL,
      });
      if (res && typeof res === 'object' && 'error' in res && res.error) {
        const message =
          typeof res.error === 'object' && res.error !== null && 'message' in res.error
            ? String((res.error as { message?: unknown }).message ?? '')
            : '';
        toast.error(message || "Impossible d'envoyer l'e-mail de confirmation.");
        return;
      }
      setSent(true);
      toast.success(`E-mail de confirmation renvoyé à ${user.email}.`);
    } catch {
      toast.error("Impossible d'envoyer l'e-mail de confirmation pour le moment.");
    } finally {
      setSending(false);
    }
  };

  // State 1: Unauthenticated guest
  if (!user) {
    return (
      <section className="max-w-[580px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-xs">
          <CardContent className="p-7 sm:p-9 space-y-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#141413] text-[#FF5218] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>

            <div className="space-y-2.5">
              <Badge
                variant="outline"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-background border-border text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-auto"
              >
                Espace privé · UNCHK
              </Badge>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Espace réservé aux étudiants UNCHK
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Connecte-toi ou crée un compte avec ton adresse institutionnelle{' '}
                <span className="font-mono font-semibold text-foreground">
                  prenom.nom@unchk.edu.sn
                </span>{' '}
                pour accéder à cet espace privé.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={`/connexion?redirect=${encodeURIComponent(callbackURL)}`}
                    className="px-5 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                  />
                }
              >
                Se connecter (@unchk.edu.sn)
              </Button>
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href="/inscription"
                    className="px-5 h-11 rounded-xl border-input bg-white hover:bg-muted text-foreground text-sm font-bold"
                  />
                }
              >
                Créer un compte UNCHK
              </Button>
            </div>

            <div className="pt-2 border-t border-border">
              <Link
                href="/formations"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D94312] hover:text-[#FF5218]"
              >
                <span>Explorer les formations Learnity</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  // State 2: Signed in with @unchk.edu.sn but email not yet verified
  if (pendingVerification) {
    return (
      <section className="max-w-[580px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <Card className="rounded-3xl border border-[#FCD34D] bg-white ring-0 py-0 shadow-xs">
          <CardContent className="p-7 sm:p-9 space-y-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mx-auto">
              <MailCheck className="w-5 h-5" />
            </div>

            <div className="space-y-2.5">
              <Badge
                variant="secondary"
                className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold uppercase tracking-widest h-auto"
              >
                Vérification requise
              </Badge>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Confirme ton adresse @unchk.edu.sn
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Ton adresse{' '}
                <span className="font-mono font-semibold text-foreground">{user.email}</span> est
                bien reconnue. Clique sur le lien de confirmation envoyé dans ta boîte mail pour
                activer ton accès à cet espace privé.
              </p>
            </div>

            {sent && (
              <div className="rounded-xl bg-[#EAF7EF] border border-[#28A766]/30 px-4 py-3 text-xs font-semibold text-[#1D9A56] inline-flex items-center gap-2 mx-auto">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Lien de confirmation renvoyé. Pense à vérifier tes spams.</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              <Button
                type="button"
                disabled={sending}
                onClick={() => void handleResendVerification()}
                className="px-5 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold cursor-pointer"
              >
                {sending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Envoi en cours…
                  </>
                ) : (
                  "Renvoyer l'e-mail de confirmation"
                )}
              </Button>
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href="/tableau-de-bord"
                    className="px-5 h-11 rounded-xl border-input bg-white hover:bg-muted text-foreground text-sm font-bold"
                  />
                }
              >
                Retour au tableau de bord
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  // State 3: Non-UNCHK authenticated learner
  return (
    <section className="max-w-[580px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-xs">
        <CardContent className="p-7 sm:p-9 space-y-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-muted text-foreground flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>

          <div className="space-y-2.5">
            <Badge
              variant="outline"
              className="px-3 py-1 rounded-full bg-background border-border text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-auto"
            >
              Accès restreint
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Espace réservé aux étudiants UNCHK
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Cet espace privé est exclusivement réservé aux étudiants de l&apos;UNCHK connectés
              avec une adresse institutionnelle vérifiée{' '}
              <span className="font-mono font-semibold text-foreground">
                prenom.nom@unchk.edu.sn
              </span>
              . Ton compte actuel te donne accès à toutes les formations, exercices et outils IA de
              Learnity.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/tableau-de-bord"
                  className="px-5 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                />
              }
            >
              Retour au tableau de bord
            </Button>
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <Link
                  href="/formations"
                  className="px-5 h-11 rounded-xl border-input bg-white hover:bg-muted text-foreground text-sm font-bold"
                />
              }
            >
              Explorer les formations
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
