'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type NewsletterSource = 'blog' | 'homepage' | 'footer';

interface SubscribeResponse {
  ok?: boolean;
  alreadySubscribed?: boolean;
  status?: 'subscribed' | 'resubscribed' | 'already_subscribed';
  message?: string;
  error?: string;
}

function useNewsletterSubscribe(source: NewsletterSource) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'newsletter', email: trimmed, source }),
      });
      const data = (await res.json().catch(() => ({}))) as SubscribeResponse;
      const msg = data.message || data.error;

      if (res.ok && data.ok) {
        setEmail('');
        if (data.alreadySubscribed) {
          const infoMsg = msg || 'Tu es déjà inscrit à la newsletter Learnity !';
          setFeedback({ type: 'info', message: infoMsg });
          toast.info(infoMsg);
        } else {
          const okMsg = msg || 'Inscription à la newsletter confirmée.';
          setFeedback({ type: 'success', message: okMsg });
          toast.success(okMsg);
        }
      } else {
        const errMsg = msg || "Impossible de s'abonner pour le moment.";
        setFeedback({ type: 'error', message: errMsg });
        toast.error(errMsg);
      }
    } catch {
      const errMsg = "Erreur réseau. Vérifie ta connexion et réessaie.";
      setFeedback({ type: 'error', message: errMsg });
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return { email, setEmail, submitting, feedback, handleSubmit };
}

export function NewsletterBanner({
  source,
  showBlogLink = false,
  id = 'newsletter',
}: {
  source: 'blog' | 'homepage';
  showBlogLink?: boolean;
  id?: string;
}) {
  const { email, setEmail, submitting, feedback, handleSubmit } =
    useNewsletterSubscribe(source);

  return (
    <div id={id} className="space-y-3 scroll-mt-24">
      <div className="rounded-3xl bg-highlight-surface bg-linear-to-br from-highlight-surface to-highlight-surface-to border border-highlight-border p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-highlight-eyebrow">
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>NEWSLETTER LEARNITY</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
            Un tutoriel tech chaque semaine
          </h2>
          <p className="text-sm text-highlight-muted">
            Dans ta boîte mail, le dimanche soir. Désinscription en un clic.
          </p>
          {showBlogLink && (
            <div className="pt-1">
              <Link
                href="/blog"
                className="inline-flex items-center gap-1 text-xs font-bold text-foreground underline underline-offset-4 hover:text-[#D94312] transition-colors"
              >
                <span>Découvrir les articles du blog</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto"
        >
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="toi@exemple.com"
            aria-label="Ton e-mail pour la newsletter"
            autoComplete="email"
            required
            disabled={submitting}
            className="h-11 px-4 rounded-xl bg-white border-[#D8C25B] text-sm text-foreground sm:w-64"
          />
          <Button
            type="submit"
            loading={submitting}
            className="h-11 px-6 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold whitespace-nowrap cursor-pointer"
          >
            S&apos;abonner
          </Button>
        </form>
      </div>

      {feedback && (
        <p
          role="status"
          className={`flex items-center justify-center gap-1.5 text-center text-sm font-semibold ${
            feedback.type === 'error'
              ? 'text-[#D9383A]'
              : feedback.type === 'info'
                ? 'text-[#6E5C14]'
                : 'text-[#1D9A56]'
          }`}
        >
          {feedback.type !== 'error' && (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </p>
      )}
    </div>
  );
}

export function FooterNewsletterForm() {
  const { email, setEmail, submitting, feedback, handleSubmit } =
    useNewsletterSubscribe('footer');

  return (
    <div className="space-y-2.5 pt-2 max-w-sm">
      <p className="text-xs font-bold text-white tracking-wide">
        Newsletter — 1 tutoriel tech chaque dimanche
      </p>
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="toi@exemple.com"
          aria-label="Ton e-mail pour la newsletter"
          autoComplete="email"
          required
          disabled={submitting}
          className="h-10 px-3.5 rounded-xl bg-[#1D1C1A] border-[#2E2C28] text-sm text-white placeholder:text-[#7D7972] focus-visible:border-[#FF5218]"
        />
        <Button
          type="submit"
          loading={submitting}
          className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
        >
          S&apos;abonner
        </Button>
      </form>
      {feedback ? (
        <p
          role="status"
          className={`text-xs font-medium ${
            feedback.type === 'error'
              ? 'text-[#F87171]'
              : feedback.type === 'info'
                ? 'text-[#FCE068]'
                : 'text-[#34D399]'
          }`}
        >
          {feedback.message}
        </p>
      ) : (
        <p className="text-[11px] text-[#7D7972]">
          Sans spam. Désinscription en un clic.
        </p>
      )}
    </div>
  );
}
