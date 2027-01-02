'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from 'convex/react';
import { Award, CheckCircle2, Download, ExternalLink, Lock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { downloadCertificatePdf } from '@/lib/client/certificate-pdf';
import { isConvexConfigured } from '@/lib/convex/config';
import { canAccessUnchk } from '@/lib/core/unchk-access';

type DisplayCertificate = {
  id: string;
  certificateNumber: string;
  userName: string;
  courseId: string;
  courseTitle: string;
  issuedAt: number | string;
  finalScorePercent: number;
  level: string;
};

function CertificatesPageContent({
  liveCertificates,
  onIssueConvex,
}: {
  liveCertificates?: DisplayCertificate[];
  onIssueConvex?: (courseId: string) => Promise<void>;
}) {
  const { state } = useAppState();
  const showUnchk = canAccessUnchk(state?.user);
  const [requestingCourseId, setRequestingCourseId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const certificates: DisplayCertificate[] = useMemo(() => {
    if (liveCertificates && liveCertificates.length > 0) {
      return liveCertificates;
    }
    return (state?.certificates ?? []).map((c) => ({
      id: c.id,
      certificateNumber: c.certificateNumber,
      userName: c.userName,
      courseId: c.courseId,
      courseTitle: c.courseTitle,
      issuedAt: c.issuedAt,
      finalScorePercent: c.finalScorePercent,
      level: c.level,
    }));
  }, [liveCertificates, state?.certificates]);

  const courseEligibility = useMemo(() => {
    const completedSet = new Set(state?.completedLessonIds ?? []);
    const quizToCourseId = new Map(
      (state?.quizzes ?? []).map((q) => [q.id, q.courseId])
    );
    const passedCourseIds = new Set<string>();
    const passedCourseTitles = new Set<string>();
    for (const attempt of state?.quizAttempts ?? []) {
      if (!attempt.passed) continue;
      const mappedCourseId = quizToCourseId.get(attempt.quizId);
      if (mappedCourseId) passedCourseIds.add(mappedCourseId);
      if (attempt.courseTitle) passedCourseTitles.add(attempt.courseTitle.trim().toLowerCase());
    }

    return (state?.courses ?? []).map((course) => {
      const courseLessons = course.chapters.flatMap((ch) => ch.lessons);
      const totalLessons = courseLessons.length;
      const doneLessons = courseLessons.filter((l) => completedSet.has(l.id)).length;
      const allLessonsDone = totalLessons > 0 && doneLessons === totalLessons;
      const passedQuiz =
        passedCourseIds.has(course.id) ||
        passedCourseTitles.has(course.title.trim().toLowerCase());
      const eligible = allLessonsDone || passedQuiz;
      const progressPct = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : 0;
      const alreadyHas = certificates.some(
        (c) => c.courseId === course.id || c.courseTitle === course.title
      );

      return {
        course,
        totalLessons,
        doneLessons,
        progressPct,
        eligible,
        alreadyHas,
      };
    });
  }, [state?.courses, state?.completedLessonIds, state?.quizzes, state?.quizAttempts, certificates]);

  const handleIssueCertificate = async (courseId: string) => {
    if (!onIssueConvex) {
      toast.error('La délivrance des certificats nécessite la connexion au backend Convex.');
      return;
    }
    setRequestingCourseId(courseId);
    try {
      await onIssueConvex(courseId);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Impossible de générer le certificat.';
      toast.error(msg);
    } finally {
      setRequestingCourseId(null);
    }
  };

  const handleDownloadPdf = async (cert: DisplayCertificate) => {
    setDownloadingId(cert.id);
    try {
      await downloadCertificatePdf(cert);
      toast.success('Certificat PDF téléchargé.');
    } catch {
      toast.error('Impossible de générer le PDF pour le moment.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground">
            <Award className="w-3.5 h-3.5" />
            <span>
              {showUnchk
                ? 'CERTIFICATION OFFICIELLE UNCHK · LEARNITY'
                : 'CERTIFICATION OFFICIELLE LEARNITY'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Mes Certificats de Réussite
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Obtiens des certificats infalsifiables dotés d&apos;un identifiant unique et d&apos;un lien de vérification publique.
          </p>
        </div>

        {/* Earned Certificates List */}
        <div className="space-y-4">
          <h2 className="text-sm font-extrabold text-foreground uppercase tracking-wider">
            Certificats obtenus ({certificates.length})
          </h2>

          {certificates.length === 0 ? (
            <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-3">
                <ShieldCheck className="w-10 h-10 text-muted-foreground mx-auto opacity-50" />
                <p className="text-sm font-bold text-foreground">Aucun certificat pour le moment</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Termine toutes les leçons d&apos;une formation ou réussis l&apos;évaluation finale pour débloquer ton certificat officiel.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {certificates.map((cert) => (
                <Card
                  key={cert.id}
                  className="rounded-2xl border border-warning-border bg-card bg-gradient-to-br from-warning-subtle/55 to-card ring-0 py-0 shadow-none overflow-hidden relative"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold font-mono tracking-widest text-accent-foreground uppercase">
                          {cert.certificateNumber}
                        </span>
                        <h3 className="text-base font-extrabold text-foreground mt-0.5">
                          {cert.courseTitle}
                        </h3>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-subtle px-2.5 py-1 text-[11px] font-bold text-success-foreground">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Vérifié
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-muted-foreground">
                      <p>Délivré à : <strong className="text-foreground">{cert.userName}</strong></p>
                      <p>Niveau : <strong className="text-foreground">{cert.level}</strong></p>
                      <p>Score d&apos;évaluation : <strong className="text-foreground">{cert.finalScorePercent}%</strong></p>
                      <p>Date : <strong className="text-foreground">{new Date(cert.issuedAt).toLocaleDateString('fr-FR')}</strong></p>
                    </div>

                    <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3">
                      <Link
                        href={`/verifier/${cert.certificateNumber}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-xs font-bold text-accent-foreground hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Lien de vérification publique
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        disabled={downloadingId === cert.id}
                        onClick={() => void handleDownloadPdf(cert)}
                        className="h-8 px-3 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 mr-1.5" />
                        {downloadingId === cert.id ? 'Export PDF…' : 'Télécharger PDF'}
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
          <h2 className="text-sm font-extrabold text-foreground uppercase tracking-wider">
            Formations &amp; éligibilité au certificat
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {courseEligibility.map(({ course, doneLessons, totalLessons, progressPct, eligible, alreadyHas }) => (
              <Card
                key={course.id}
                className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none"
              >
                <CardContent className="p-5 flex items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground truncate">{course.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {doneLessons}/{totalLessons || course.lessonCount} leçons · {course.level}
                    </p>
                    {!alreadyHas && (
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#FF5218] transition-all"
                          style={{ width: `${eligible ? 100 : progressPct}%` }}
                        />
                      </div>
                    )}
                  </div>
                  {alreadyHas ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-success-foreground shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Obtenu
                    </span>
                  ) : eligible ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={requestingCourseId === course.id}
                      onClick={() => void handleIssueCertificate(course.id)}
                      className="h-8 px-3 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      {requestingCourseId === course.id ? 'Génération…' : 'Obtenir le certificat'}
                    </Button>
                  ) : (
                    <Link
                      href={`/cours/${course.slug}`}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-border bg-background hover:bg-muted text-[11px] font-bold text-muted-foreground shrink-0 transition-colors"
                    >
                      <Lock className="w-3 h-3" />
                      Continuer ({progressPct}%)
                    </Link>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </LearnerShell>
  );
}

function ConvexCertificatesPage() {
  const { state } = useAppState();
  const convexCerts = useQuery(
    api.certificates.listMyCertificates,
    state?.user ? {} : 'skip'
  );
  const issueMutation = useMutation(api.certificates.issueCertificate);

  const liveCertificates: DisplayCertificate[] | undefined = useMemo(() => {
    if (!convexCerts) return undefined;
    return convexCerts.map((c) => ({
      id: String(c._id),
      certificateNumber: c.certificateNumber,
      userName: c.userName,
      courseId: String(c.courseId),
      courseTitle: c.courseTitle,
      issuedAt: c.issuedAt,
      finalScorePercent: c.finalScorePercent,
      level: c.level,
    }));
  }, [convexCerts]);

  const handleIssueConvex = async (courseId: string) => {
    const result = await issueMutation({ courseId: courseId as Id<'courses'> });
    if (result?.alreadyIssued) {
      toast.info('Ce certificat a déjà été délivré.');
    } else {
      toast.success('Certificat officiel délivré avec succès !');
    }
  };

  return (
    <CertificatesPageContent
      liveCertificates={liveCertificates}
      onIssueConvex={handleIssueConvex}
    />
  );
}

export default function CertificatesPage() {
  if (isConvexConfigured()) {
    return <ConvexCertificatesPage />;
  }
  return <CertificatesPageContent />;
}
