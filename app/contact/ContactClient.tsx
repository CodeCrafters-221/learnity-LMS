'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { InfoPageLayout } from '@/components/shared/InfoPageLayout';
import { useAppState } from '@/components/providers/AppProvider';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export default function ContactPage() {
  const { state } = useAppState();
  const showUnchk = canAccessUnchk(state?.user);
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [subject, setSubject] = useState('Question sur une formation');
  const [message, setMessage] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [sending, setSending] = useState(false);

  const name = nameInput ?? state?.user?.name ?? '';
  const email = emailInput ?? state?.user?.email ?? '';
  const effectiveSubject =
    !showUnchk && subject === 'Renforcement UNCHK'
      ? 'Question sur une formation'
      : subject;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsError(false);
    setSending(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'contact',
          name,
          email,
          subject: effectiveSubject,
          message,
        }),
      });
      const data = await res.json();
      const msg = data.message || data.error;
      setStatusMsg(msg);
      if (res.ok) {
        setMessage('');
        toast.success(msg || 'Message envoyé à l’équipe Learnity.');
      } else {
        setIsError(true);
        toast.error(msg || "Impossible d'envoyer le message.");
      }
    } catch {
      setIsError(true);
      toast.error("Impossible d'envoyer le message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <InfoPageLayout activeKey="contact">
      <div className="space-y-6 max-w-xl">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
          CONTACT
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          Écris à l&apos;équipe Learnity
        </h1>
        <p className="text-sm text-muted-foreground">
          {showUnchk
            ? 'Une question sur un cours, un paiement Wave / Orange Money ou le renforcement UNCHK ? Nous répondons sous 24 heures depuis Dakar.'
            : 'Une question sur un cours, un abonnement ou un paiement Wave / Orange Money ? Nous répondons sous 24 heures depuis Dakar.'}
        </p>

        <Card className="rounded-2xl bg-white border border-border ring-0 p-6 shadow-none">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="contact-name" className="text-xs font-semibold text-muted-foreground">
                Nom complet
              </Label>
              <Input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Aminata Diallo"
                className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-email" className="text-xs font-semibold text-muted-foreground">
                E-mail
              </Label>
              <Input
                id="contact-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="toi@exemple.com"
                className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-subject" className="text-xs font-semibold text-muted-foreground">
                Sujet
              </Label>
              <Select
                value={effectiveSubject}
                onValueChange={(v) => {
                  if (v !== null) setSubject(v);
                }}
              >
                <SelectTrigger
                  id="contact-subject"
                  className="w-full !h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Question sur une formation">Question sur une formation</SelectItem>
                  {showUnchk && (
                    <SelectItem value="Renforcement UNCHK">Renforcement UNCHK</SelectItem>
                  )}
                  <SelectItem value="Paiement Wave / Orange Money / Visa">
                    Paiement Wave / Orange Money / Visa
                  </SelectItem>
                  <SelectItem value="Partenariat">Partenariat</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-message" className="text-xs font-semibold text-muted-foreground">
                Message
              </Label>
              <Textarea
                id="contact-message"
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Explique-nous comment nous pouvons t'aider..."
                className="p-3.5 rounded-xl border-input bg-white text-sm"
              />
            </div>
            <Button
              type="submit"
              loading={sending}
              className="h-11 px-6 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
            >
              Envoyer le message
            </Button>
            {statusMsg && (
              <p
                className={`text-xs font-semibold ${
                  isError ? 'text-[#D9383A]' : 'text-[#1D9A56]'
                }`}
              >
                {statusMsg}
              </p>
            )}
          </form>
        </Card>
      </div>
    </InfoPageLayout>
  );
}
