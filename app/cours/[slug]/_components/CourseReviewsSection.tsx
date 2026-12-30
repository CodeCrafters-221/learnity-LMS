'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { CourseReview } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';

export function CourseReviewsSection({
  courseId,
  courseSlug,
  initialReviews,
  initialProgressPct,
}: {
  courseId: string;
  courseSlug: string;
  initialReviews: CourseReview[];
  initialProgressPct: number;
}) {
  const liveReviews = useQuery(api.learning.listPublishedReviewsBySlug, {
    courseSlug,
  });
  const submitReviewMutation = useMutation(api.learning.submitCourseReviewBySlug);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');
  const [pending, setPending] = useState(false);

  const reviews: CourseReview[] =
    liveReviews && liveReviews.length > 0
      ? liveReviews.map((r) => ({
          ...r,
          courseId,
          status: r.status as CourseReview['status'],
        }))
      : initialReviews;

  const progressPct = initialProgressPct;

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;

    const trimmed = comment.trim();
    if (trimmed.length < 10) {
      toast.error('Le commentaire doit contenir au moins 10 caractères.');
      return;
    }

    setPending(true);
    try {
      const result = await submitReviewMutation({
        courseSlug,
        rating,
        comment: trimmed,
      });
      setComment('');
      const msg =
        result.status === 'Publié'
          ? 'Merci pour ton avis !'
          : 'Merci ! Ton avis sera publié après validation.';
      setReviewMsg(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de publier ton avis. Vérifie que tu es connecté.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-extrabold text-foreground">
        Avis des apprenants
      </h2>

      {reviews.length > 0 ? (
        <div className="space-y-3">
          {reviews.map((rev) => (
            <Card
              key={rev.id}
              className="rounded-2xl bg-white border border-border ring-0 p-5 gap-2 shadow-none"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground">{rev.author}</span>
                <span className="text-muted-foreground">{rev.date}</span>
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
        <Card className="rounded-2xl border border-dashed border-input bg-white/60 ring-0 p-6 gap-1.5 shadow-none">
          <p className="text-sm font-bold text-foreground">Avis des apprenants</p>
          <p className="text-xs text-muted-foreground">
            Note moyenne et commentaires, affichés une fois que des apprenants ont suivi au
            moins 30 % du cours.
          </p>
        </Card>
      )}

      {progressPct >= 30 && (
        <Card className="rounded-2xl bg-white border border-border ring-0 p-5 shadow-none">
          <form onSubmit={handleSubmitReview} className="space-y-3">
            <p className="text-sm font-bold text-foreground">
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
                  className="cursor-pointer hover:bg-background"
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
              className="p-3 rounded-xl border-input bg-white text-sm"
            />
            <div className="flex items-center justify-between">
              <Button
                type="submit"
                disabled={pending}
                className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                {pending ? 'Publication…' : 'Publier mon avis'}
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
