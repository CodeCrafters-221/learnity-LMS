'use client';

import Link from 'next/link';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default function MesQuizPage() {
  const { state } = useAppState();
  const attempts = state?.quizAttempts ?? [];
  const quizzes = state?.quizzes ?? [];

  return (
    <LearnerShell>
      <div className="space-y-10 max-w-5xl">
        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Mes quiz
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Historique de tes tentatives, scores et quiz disponibles.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-lg font-extrabold text-foreground">Quiz disponibles</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {quizzes.map((q) => (
              <Card
                key={q.id}
                className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none hover:border-[#141413]/30 transition-colors"
              >
                <CardContent className="p-6 sm:p-7 flex flex-col justify-between gap-5 h-full">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="secondary"
                        className="px-2.5 py-0.5 rounded-full bg-[#FFEFE8] text-[#D94312] text-[11px] font-bold h-auto"
                      >
                        +{q.xpReward} XP
                      </Badge>
                      <span className="text-xs font-mono text-muted-foreground">
                        {q.questions.length} questions
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-foreground leading-snug">
                      {q.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-muted-foreground">{q.courseLabel}</p>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      nativeButton={false}
                      render={
                        <Link
                          href={`/quiz/${q.id}`}
                          className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs sm:text-sm font-bold whitespace-nowrap"
                        />
                      }
                    >
                      Lancer le quiz →
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-extrabold text-foreground">Historique</h2>
          <Card className="rounded-3xl border border-border bg-white ring-0 py-0 overflow-hidden shadow-none">
            {attempts.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                Tu n&apos;as pas encore passé de quiz. Lance ton premier quiz ci-dessus !
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-border">
                  {attempts.map((a) => (
                    <div key={a.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">{a.quizTitle}</p>
                          <p className="text-xs text-muted-foreground truncate">{a.courseTitle}</p>
                        </div>
                        <Badge
                          variant="secondary"
                          className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-bold h-auto ${
                            a.passed
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#FEECEE] text-[#D9383A]'
                          }`}
                        >
                          {a.passed ? 'Réussi' : 'À revoir'}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-foreground tabular-nums">
                            {a.scorePercent} %
                          </span>
                          <span className="font-mono font-bold text-[#FF5218] tabular-nums">
                            +{a.xpEarned} XP
                          </span>
                        </div>
                        <span className="text-muted-foreground">{a.date}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table className="min-w-[560px]">
                <TableHeader>
                  <TableRow className="border-b border-border hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <TableHead className="py-4 px-6 h-auto text-muted-foreground">QUIZ</TableHead>
                    <TableHead className="py-4 px-6 h-auto text-muted-foreground">COURS</TableHead>
                    <TableHead className="py-4 px-6 h-auto text-muted-foreground">SCORE</TableHead>
                    <TableHead className="py-4 px-6 h-auto text-muted-foreground">STATUT</TableHead>
                    <TableHead className="py-4 px-6 h-auto text-muted-foreground">XP</TableHead>
                    <TableHead className="py-4 px-6 h-auto text-muted-foreground">DATE</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border text-sm">
                  {attempts.map((a) => (
                    <TableRow key={a.id} className="hover:bg-background/60">
                      <TableCell className="py-4 px-6 font-bold text-foreground">
                        {a.quizTitle}
                      </TableCell>
                      <TableCell className="py-4 px-6 text-muted-foreground">{a.courseTitle}</TableCell>
                      <TableCell className="py-4 px-6 font-mono font-bold tabular-nums">
                        {a.scorePercent} %
                      </TableCell>
                      <TableCell className="py-4 px-6">
                        <Badge
                          variant="secondary"
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold h-auto ${
                            a.passed
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#FEECEE] text-[#D9383A]'
                          }`}
                        >
                          {a.passed ? 'Réussi' : 'À revoir'}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-4 px-6 font-mono tabular-nums text-[#FF5218] font-bold">
                        +{a.xpEarned} XP
                      </TableCell>
                      <TableCell className="py-4 px-6 text-xs text-muted-foreground">{a.date}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
                </div>
              </>
            )}
          </Card>
        </section>
      </div>
    </LearnerShell>
  );
}
