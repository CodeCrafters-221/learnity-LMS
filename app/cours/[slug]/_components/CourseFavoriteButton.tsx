'use client';

import { useState } from 'react';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAppState } from '@/components/providers/AppProvider';

export function CourseFavoriteButton({
  courseId,
  initialIsFavorite,
}: {
  courseId: string;
  initialIsFavorite: boolean;
}) {
  const { state, setStateDirect } = useAppState();
  const [localFavorite, setLocalFavorite] = useState(initialIsFavorite);
  const [pending, setPending] = useState(false);

  const isFavorite = state
    ? state.favoriteCourseIds.includes(courseId)
    : localFavorite;

  const handleToggleFavorite = async () => {
    if (pending) return;
    setPending(true);
    try {
      const res = await fetch('/api/learning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_favorite',
          courseId,
          autoSession: true,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        setLocalFavorite(data.state.favoriteCourseIds.includes(courseId));
        toast.success(isFavorite ? 'Retiré de tes favoris.' : 'Ajouté à tes favoris.');
      } else {
        toast.error('Impossible de mettre à jour les favoris.');
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      onClick={handleToggleFavorite}
      aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      className="self-start h-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border-[#2E2C28] bg-[#1E1D1B] hover:border-[#FF5218] hover:bg-[#1E1D1B] text-xs font-semibold text-white hover:text-white cursor-pointer"
    >
      <Heart
        className={`w-4 h-4 ${isFavorite ? 'fill-[#FF5218] text-[#FF5218]' : 'text-[#A6A199]'}`}
      />
      <span>{isFavorite ? 'Dans tes favoris' : 'Ajouter aux favoris'}</span>
    </Button>
  );
}
