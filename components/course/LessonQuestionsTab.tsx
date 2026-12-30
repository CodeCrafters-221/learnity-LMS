'use client';

import { useState } from 'react';
import { useMutation } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { LessonQuestion } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface LessonQuestionsTabProps {
  lessonId: string;
  questions: LessonQuestion[];
}

export function LessonQuestionsTab({
  lessonId,
  questions,
}: LessonQuestionsTabProps) {
  const askQuestionMutation = useMutation(api.learning.askLessonQuestion);
  const [questionText, setQuestionText] = useState('');

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionText.trim()) return;
    try {
      await askQuestionMutation({
        lessonKey: lessonId,
        content: questionText.trim(),
      });
      setQuestionText('');
      toast.success('Question envoyée à l’équipe Learnity.');
    } catch {
      toast.error('Connecte-toi pour envoyer une question.');
    }
  };

  return (
    <div className="space-y-5">
      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-5">
          <form onSubmit={handleAskQuestion} className="space-y-3">
            <Label htmlFor="lesson-q" className="text-sm font-bold text-foreground">
              Poser une question sur cette leçon
            </Label>
            <Textarea
              id="lesson-q"
              rows={2}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Décris ce qui te bloque..."
              className="p-3 rounded-xl border-input bg-white text-sm"
            />
            <Button
              type="submit"
              className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
            >
              Envoyer ma question
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune question pour le moment sur cette leçon.
          </p>
        ) : (
          questions.map((q) => (
            <Card
              key={q.id}
              className="rounded-2xl border border-border ring-0 py-0 shadow-none"
            >
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-bold text-foreground">{q.author}</span>
                  <span>{q.date}</span>
                </div>
                <p className="text-sm text-foreground">{q.content}</p>
                {q.replies.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl bg-background border border-border p-3.5 space-y-1"
                  >
                    <p className="text-xs font-bold text-[#FF5218]">{rep.author}</p>
                    <p className="text-xs text-[#3D3B37]">{rep.content}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
