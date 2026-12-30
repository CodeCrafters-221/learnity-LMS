'use client';

import type { Plan } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface EditPlanDialogProps {
  editPlan: Plan | null;
  setEditPlan: (value: Plan | null) => void;
  busyAction: string | null;
  onUpdatePlan: (e: React.FormEvent) => void;
}

export function EditPlanDialog({
  editPlan,
  setEditPlan,
  busyAction,
  onUpdatePlan,
}: EditPlanDialogProps) {
  return (
    <Dialog open={Boolean(editPlan)} onOpenChange={(o) => !o && setEditPlan(null)}>
      <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-foreground">
            Modifier l&apos;offre tarifaire
          </DialogTitle>
        </DialogHeader>
        {editPlan && (
          <form onSubmit={onUpdatePlan} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ep-name" className="text-xs font-semibold text-foreground">Nom</Label>
              <Input
                id="ep-name"
                type="text"
                required
                value={editPlan.name}
                onChange={(e) => setEditPlan({ ...editPlan, name: e.target.value })}
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ep-price" className="text-xs font-semibold text-foreground">
                  Prix (FCFA)
                </Label>
                <Input
                  id="ep-price"
                  type="number"
                  min={0}
                  value={editPlan.priceFcfa}
                  onChange={(e) =>
                    setEditPlan({ ...editPlan, priceFcfa: Number(e.target.value) || 0 })
                  }
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-period" className="text-xs font-semibold text-foreground">
                  Périodicité
                </Label>
                <Input
                  id="ep-period"
                  type="text"
                  value={editPlan.periodLabel}
                  onChange={(e) => setEditPlan({ ...editPlan, periodLabel: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ep-badge" className="text-xs font-semibold text-foreground">
                Badge promo (optionnel)
              </Label>
              <Input
                id="ep-badge"
                type="text"
                value={editPlan.discountBadge ?? ''}
                onChange={(e) => setEditPlan({ ...editPlan, discountBadge: e.target.value })}
                placeholder="Ex. 2 mois offerts"
                className="h-10 px-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ep-desc" className="text-xs font-semibold text-foreground">
                Description
              </Label>
              <Textarea
                id="ep-desc"
                rows={2}
                value={editPlan.description}
                onChange={(e) => setEditPlan({ ...editPlan, description: e.target.value })}
                className="p-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="flex items-center gap-2.5">
              <Checkbox
                id="ep-hi"
                checked={Boolean(editPlan.highlighted)}
                onCheckedChange={(checked) =>
                  setEditPlan({ ...editPlan, highlighted: Boolean(checked) })
                }
              />
              <Label htmlFor="ep-hi" className="text-xs font-medium text-foreground cursor-pointer">
                Mettre en avant sur les pages tarifs
              </Label>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditPlan(null)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                loading={busyAction === 'update_plan'}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Enregistrer l&apos;offre
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
