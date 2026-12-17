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
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">Mes quiz</h1>
          <p className="text-sm text-[#6E6B65] mt-1">
            Historique de tes tentatives, scores et quiz disponibles.
          </p>
        </div>

        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 overflow-hidden shadow-none">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">QUIZ</TableHead>
                <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">COURS</TableHead>
                <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">SCORE</TableHead>
                <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">STATUT</TableHead>
                <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">XP</TableHead>
                <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">DATE</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-[#F1EFEA] text-sm">
              {attempts.map((a) => (
                <TableRow key={a.id} className="hover:bg-[#FAF8F5]/60">
                  <TableCell className="py-3.5 px-5 font-bold text-[#141413]">
                    {a.quizTitle}
                  </TableCell>
                  <TableCell className="py-3.5 px-5 text-[#6E6B65]">{a.courseTitle}</TableCell>
                  <TableCell className="py-3.5 px-5 font-mono font-bold tabular-nums">
                    {a.scorePercent} %
                  </TableCell>
                  <TableCell className="py-3.5 px-5">
                    <Badge
                      variant="secondary"
                      className={`px-2 py-0.5 rounded text-xs font-bold h-auto ${
                        a.passed
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-[#FEECEE] text-[#D9383A]'
                      }`}
                    >
                      {a.passed ? 'Réussi' : 'À revoir'}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-3.5 px-5 font-mono tabular-nums text-[#FF5218] font-bold">
                    +{a.xpEarned} XP
                  </TableCell>
                  <TableCell className="py-3.5 px-5 text-xs text-[#6E6B65]">{a.date}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        <div className="space-y-3">
          <h2 className="text-lg font-extrabold text-[#141413]">Quiz disponibles</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {quizzes.map((q) => (
              <Card
                key={q.id}
                className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none"
              >
                <CardContent className="p-5 flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#141413]">{q.title}</h3>
                    <p className="text-xs text-[#6E6B65] mt-0.5">
                      {q.courseLabel} · {q.questions.length} questions · +{q.xpReward} XP
                    </p>
                  </div>
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href={`/quiz/${q.id}`}
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold whitespace-nowrap"
                      />
                    }
                  >
                    Lancer
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </LearnerShell>
  );
}
