'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import type { CertificateRecord } from '@/lib/core/gamification-types';

export default function PublicCertificateVerifyPage({
  params,
}: {
  params: Promise<{ certId: string }>;
}) {
  const resolvedParams = use(params);
  const certId = resolvedParams.certId;

  const [cert, setCert] = useState<CertificateRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    async function fetchCert() {
      try {
        const res = await fetch(`/api/certificates/verify?number=${encodeURIComponent(certId)}`);
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.certificate) {
          setCert(data.certificate);
        } else {
          setError(true);
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchCert();
    return () => {
      active = false;
    };
  }, [certId]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center p-4">
      <div className="max-w-xl w-full space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2 text-base font-extrabold text-foreground">
            <span className="w-8 h-8 rounded-xl bg-[#141413] text-white flex items-center justify-center font-bold text-sm">
              L
            </span>
            <span>Learnity · Vérification de Certificat</span>
          </Link>
          <p className="text-xs text-muted-foreground">
            Service officiel de vérification des certifications UNCHK &amp; Learnity
          </p>
        </div>

        <Card className="rounded-3xl border border-[#F3D7B6] bg-white ring-0 py-0 shadow-sm overflow-hidden">
          <CardContent className="p-8 text-center space-y-6">
            {loading ? (
              <div className="py-12 space-y-3">
                <div className="w-8 h-8 border-4 border-[#FF5218] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-muted-foreground">Vérification du certificat en cours…</p>
              </div>
            ) : error || !cert ? (
              <div className="py-8 space-y-3">
                <XCircle className="w-12 h-12 text-[#DC2626] mx-auto" />
                <h2 className="text-lg font-extrabold text-foreground">Certificat Introuvable ou Invalide</h2>
                <p className="text-xs text-muted-foreground">
                  Le numéro de certificat <strong className="font-mono">{certId}</strong> ne correspond à aucun enregistrement valide dans la base de données Learnity.
                </p>
              </div>
            ) : (
              <div className="space-y-6 text-left">
                <div className="text-center pb-5 border-b border-border space-y-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF7EF] px-3 py-1 text-xs font-bold text-[#1D9A56]">
                    <CheckCircle2 className="w-4 h-4" />
                    Certificat Authentique &amp; Vérifié
                  </span>
                  <p className="text-xs font-mono font-bold text-[#D94312]">
                    {cert.certificateNumber}
                  </p>
                </div>

                <div className="space-y-3 text-xs sm:text-sm text-[#3D3B37]">
                  <div className="flex justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Bénéficiaire :</span>
                    <strong className="text-foreground">{cert.userName}</strong>
                  </div>
                  <div className="flex justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Formation validée :</span>
                    <strong className="text-foreground">{cert.courseTitle}</strong>
                  </div>
                  <div className="flex justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Niveau requis :</span>
                    <strong className="text-foreground">{cert.level}</strong>
                  </div>
                  <div className="flex justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Score d&apos;évaluation :</span>
                    <strong className="text-foreground">{cert.finalScorePercent}%</strong>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-muted-foreground">Date d&apos;émission :</span>
                    <strong className="text-foreground">{new Date(cert.issuedAt).toLocaleDateString('fr-FR')}</strong>
                  </div>
                </div>

                <div className="pt-4 border-t border-border text-center">
                  <p className="text-[11px] text-muted-foreground flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#1D9A56]" />
                    Signé cryptographiquement par Learnity &amp; UNCHK
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="text-center">
          <Link href="/" className="text-xs font-bold text-[#D94312] hover:underline">
            ← Retourner sur Learnity
          </Link>
        </div>
      </div>
    </div>
  );
}
