'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import type { CourseReview } from '@/lib/core/types';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';

export function CourseReviewsSection({
  courseId,
  initialReviews,
  initialProgressPct,
}: {
  courseId: string;
  initialReviews: CourseReview[];
  initialProgressPct: number;
}) {
  const { state, setStateDirect } = useAppState();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');

  const reviews = state
    ? state.reviews.filter((r) => r.courseId === courseId)
    : initialReviews;

  const progressPct = initialProgressPct;

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/learning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_review',
        courseId,
        rating,
        comment,
        autoSession: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setComment('');
      setReviewMsg('Merci pour ton avis !');
      toast.success('Merci pour ton avis !');
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible de publier ton avis.');
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-extrabold text-[#141413]">
        Avis des apprenants
      </h2>

      {reviews.length > 0 ? (
        <div className="space-y-3">
          {reviews.map((rev) => (
            <Card
              key={rev.id}
              className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-5 gap-2 shadow-none"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#141413]">{rev.author}</span>
                <span className="text-[#6E6B65]">{rev.date}</span>
              </div>
              <div className="flex items-center gap-1 text-[#FF5218]">
                {Array.from({ length: rev.rating }).map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-current" />
                ))}
              </div>
              <p className="text-sm text-[#3D3B37]">{rev.comment}</p>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="rounded-2xl border border-dashed border-[#D8D4CC] bg-white/60 ring-0 p-6 gap-1.5 shadow-none">
          <p className="text-sm font-bold text-[#141413]">Avis des apprenants</p>
          <p className="text-xs text-[#6E6B65]">
            Note moyenne et commentaires, affichés une fois que des apprenants ont suivi au
            moins 30 % du cours.
          </p>
        </Card>
      )}

      {progressPct >= 30 && (
        <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-5 shadow-none">
          <form onSubmit={handleSubmitReview} className="space-y-3">
            <p className="text-sm font-bold text-[#141413]">
              Tu as complété {progressPct} % du cours — laisse ton avis
            </p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <Button
                  key={star}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setRating(star)}
                  aria-label={`${star} étoiles`}
                  className="cursor-pointer hover:bg-[#FAF8F5]"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= rating ? 'fill-[#FF5218] text-[#FF5218]' : 'text-[#D8D4CC]'
                    }`}
                  />
                </Button>
              ))}
            </div>
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder="Partage ce que ce cours t'a apporté..."
              className="p-3 rounded-xl border-[#D8D4CC] bg-white text-sm"
            />
            <div className="flex items-center justify-between">
              <Button
                type="submit"
                className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Publier mon avis
              </Button>
              {reviewMsg && (
                <span className="text-xs font-semibold text-[#1D9A56]">{reviewMsg}</span>
              )}
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
