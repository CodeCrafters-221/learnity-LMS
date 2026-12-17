'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, Download, ExternalLink, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function CertificatesPage() {
  const { state, setStateDirect } = useAppState();
  const [requestingCourseId, setRequestingCourseId] = useState<string | null>(null);

  const certificates = state?.certificates ?? [];
  const completedCourses = (state?.courses ?? []).filter((c) => {
    const progress = state?.completedLessonIds ?? [];
    const courseLessons = c.chapters.flatMap((ch) => ch.lessons);
    if (courseLessons.length === 0) return false;
    return courseLessons.every((l) => progress.includes(l.id));
  });

  const handleIssueCertificate = async (courseId: string) => {
    setRequestingCourseId(courseId);
    try {
      const res = await fetch('/api/certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Impossible de générer le certificat.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success('Certificat officiel délivré avec succès !');
    } finally {
      setRequestingCourseId(null);
    }
  };

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF9F0] px-3 py-1 text-xs font-bold text-[#D94312]">
            <Award className="w-3.5 h-3.5" />
            <span>CERTIFICATION OFFICIELLE UNCHK · LEARNITY</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#141413]">
            Mes Certificats de Réussite
          </h1>
          <p className="text-xs sm:text-sm text-[#6E6B65]">
            Obtiens des certificats infalsifiables dotés d’un identifiant unique et d’un lien de vérification publique.
          </p>
        </div>

        {/* Earned Certificates List */}
        <div className="space-y-4">
          <h2 className="text-sm font-extrabold text-[#141413] uppercase tracking-wider">
            Certificats obtenus ({certificates.length})
          </h2>

          {certificates.length === 0 ? (
            <Card className="rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-3">
                <ShieldCheck className="w-10 h-10 text-[#6E6B65] mx-auto opacity-50" />
                <p className="text-sm font-bold text-[#141413]">Aucun certificat pour le moment</p>
                <p className="text-xs text-[#6E6B65] max-w-md mx-auto">
                  Termine toutes les leçons d’une formation ou réussis l’évaluation finale pour débloquer ton certificat officiel.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {certificates.map((cert) => (
                <Card
                  key={cert.id}
                  className="rounded-2xl border border-[#F3D7B6] bg-gradient-to-br from-[#FFF9F0] to-white ring-0 py-0 shadow-none overflow-hidden relative"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold font-mono tracking-widest text-[#D94312] uppercase">
                          {cert.certificateNumber}
                        </span>
                        <h3 className="text-base font-extrabold text-[#141413] mt-0.5">
                          {cert.courseTitle}
                        </h3>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[11px] font-bold text-[#1D9A56]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Vérifié
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-[#6E6B65]">
                      <p>Délivré à : <strong className="text-[#141413]">{cert.userName}</strong></p>
                      <p>Niveau : <strong className="text-[#141413]">{cert.level}</strong></p>
                      <p>Score d&apos;évaluation : <strong className="text-[#141413]">{cert.finalScorePercent}%</strong></p>
                      <p>Date : <strong className="text-[#141413]">{new Date(cert.issuedAt).toLocaleDateString('fr-FR')}</strong></p>
                    </div>

                    <div className="pt-3 border-t border-[#F1EFEA] flex flex-wrap items-center justify-between gap-3">
                      <Link
                        href={`/verifier/${cert.certificateNumber}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#D94312] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Lien de vérification publique
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          toast.success('Téléchargement du certificat PDF en cours...');
                          window.print();
                        }}
                        className="h-8 px-3 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 mr-1.5" />
                        Télécharger PDF
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Claimable Courses for Certificates */}
        <div className="space-y-4 pt-4">
          <h2 className="text-sm font-extrabold text-[#141413] uppercase tracking-wider">
            Formations éligibles au certificat
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(state?.courses ?? []).map((course) => {
              const alreadyHas = certificates.some((c) => c.courseId === course.id);
              return (
                <Card
                  key={course.id}
                  className="rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none"
                >
                  <CardContent className="p-5 flex items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-bold text-[#141413] truncate">{course.title}</p>
                      <p className="text-[11px] text-[#6E6B65]">
                        {course.lessonCount} leçons · {course.level}
                      </p>
                    </div>
                    {alreadyHas ? (
                      <span className="text-xs font-bold text-[#1D9A56] shrink-0">Déjà obtenu</span>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={requestingCourseId === course.id}
                        onClick={() => void handleIssueCertificate(course.id)}
                        className="h-8 px-3 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        {requestingCourseId === course.id ? 'Génération…' : 'Demander le certificat'}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </div>
    </LearnerShell>
  );
}
