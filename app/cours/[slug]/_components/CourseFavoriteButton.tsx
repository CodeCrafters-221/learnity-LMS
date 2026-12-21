'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Heart, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { Button } from '@/components/ui/button';

export function CourseFavoriteButton({
  courseId,
  initialIsFavorite,
}: {
  courseId: string;
  initialIsFavorite: boolean;
}) {
  const convexFavorite = useQuery(api.learning.getCourseFavorite, {
    courseKey: courseId,
  });
  const toggleFavoriteMutation = useMutation(api.learning.toggleFavorite);

  const [optimisticFavorite, setOptimisticFavorite] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);

  const isFavorite =
    optimisticFavorite ??
    (typeof convexFavorite === 'boolean' ? convexFavorite : initialIsFavorite);

  const handleToggleFavorite = async () => {
    if (pending) return;
    const nextValue = !isFavorite;
    setOptimisticFavorite(nextValue);
    setPending(true);
    try {
      const result = await toggleFavoriteMutation({ courseKey: courseId });
      setOptimisticFavorite(result.isFavorite);
      toast.success(result.isFavorite ? 'Ajouté à tes favoris.' : 'Retiré de tes favoris.');
    } catch {
      setOptimisticFavorite(null);
      toast.error('Connecte-toi pour enregistrer tes favoris.');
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
      {pending ? (
        <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
      ) : (
        <Heart
          className={`w-4 h-4 ${isFavorite ? 'fill-[#FF5218] text-[#FF5218]' : 'text-[#A6A199]'}`}
        />
      )}
      <span>
        {pending
          ? 'Mise à jour...'
          : isFavorite
            ? 'Dans tes favoris'
            : 'Ajouter aux favoris'}
      </span>
    </Button>
  );
}
