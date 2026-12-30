'use client';

import type { FiliereItem, UeDirectoryItem } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface ReferentielModalsProps {
  addFiliereOpen: boolean;
  setAddFiliereOpen: (open: boolean) => void;
  filName: string;
  setFilName: (value: string) => void;
  filCode: string;
  setFilCode: (value: string) => void;
  filStatus: 'Ouverte' | 'Bientôt';
  setFilStatus: (value: 'Ouverte' | 'Bientôt') => void;
  onAddFiliere: (e: React.FormEvent) => void;

  editFiliere: FiliereItem | null;
  setEditFiliere: (value: FiliereItem | null) => void;
  onUpdateFiliere: (e: React.FormEvent) => void;

  editUe: UeDirectoryItem | null;
  setEditUe: (value: UeDirectoryItem | null) => void;
  onUpdateUe: (e: React.FormEvent) => void;
}

export function ReferentielModals({
  addFiliereOpen,
  setAddFiliereOpen,
  filName,
  setFilName,
  filCode,
  setFilCode,
  filStatus,
  setFilStatus,
  onAddFiliere,
  editFiliere,
  setEditFiliere,
  onUpdateFiliere,
  editUe,
  setEditUe,
  onUpdateUe,
}: ReferentielModalsProps) {
  return (
    <>
      {/* Add Filière Dialog */}
      <Dialog open={addFiliereOpen} onOpenChange={setAddFiliereOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Ajouter une filière UNCHK
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Les filières ouvertes apparaissent sur le sélecteur public et le tableau de bord.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onAddFiliere} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fil-code" className="text-xs font-semibold text-foreground">
                Code court
              </Label>
              <Input
                id="fil-code"
                type="text"
                required
                value={filCode}
                onChange={(e) => setFilCode(e.target.value)}
                placeholder="Ex. MIC, AGN, CD"
                className="h-10 px-3 rounded-xl border-input text-xs font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fil-name" className="text-xs font-semibold text-foreground">
                Nom complet
              </Label>
              <Input
                id="fil-name"
                type="text"
                required
                value={filName}
                onChange={(e) => setFilName(e.target.value)}
                placeholder="Ex. Multimédia, Internet et Communication"
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fil-status" className="text-xs font-semibold text-foreground">
                Statut d&apos;ouverture
              </Label>
              <Select
                value={filStatus}
                onValueChange={(v) => {
                  if (v === 'Ouverte' || v === 'Bientôt') setFilStatus(v);
                }}
              >
                <SelectTrigger id="fil-status" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>{filStatus}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="Ouverte" className="text-xs">Ouverte</SelectItem>
                  <SelectItem value="Bientôt" className="text-xs">Bientôt</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddFiliereOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter la filière
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Filière Dialog */}
      <Dialog open={Boolean(editFiliere)} onOpenChange={(o) => !o && setEditFiliere(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier la filière ({editFiliere?.code})
            </DialogTitle>
          </DialogHeader>
          {editFiliere && (
            <form onSubmit={onUpdateFiliere} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ef-name" className="text-xs font-semibold text-foreground">
                  Nom de la filière
                </Label>
                <Input
                  id="ef-name"
                  type="text"
                  required
                  value={editFiliere.name}
                  onChange={(e) => setEditFiliere({ ...editFiliere, name: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ef-status" className="text-xs font-semibold text-foreground">
                  Statut
                </Label>
                <Select
                  value={editFiliere.status}
                  onValueChange={(v) => {
                    if (v === 'Ouverte' || v === 'Bientôt') {
                      setEditFiliere({ ...editFiliere, status: v });
                    }
                  }}
                >
                  <SelectTrigger id="ef-status" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{editFiliere.status}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="Ouverte" className="text-xs">Ouverte</SelectItem>
                    <SelectItem value="Bientôt" className="text-xs">Bientôt</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditFiliere(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit UE Dialog */}
      <Dialog open={Boolean(editUe)} onOpenChange={(o) => !o && setEditUe(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier l&apos;UE {editUe?.code}
            </DialogTitle>
          </DialogHeader>
          {editUe && (
            <form onSubmit={onUpdateUe} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="eue-title" className="text-xs font-semibold text-foreground">
                  Intitulé
                </Label>
                <Input
                  id="eue-title"
                  type="text"
                  required
                  value={editUe.title}
                  onChange={(e) => setEditUe({ ...editUe, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eue-credits" className="text-xs font-semibold text-foreground">
                    Crédits ECTS
                  </Label>
                  <Input
                    id="eue-credits"
                    type="number"
                    min={1}
                    value={editUe.credits}
                    onChange={(e) => setEditUe({ ...editUe, credits: Number(e.target.value) || 5 })}
                    className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eue-status" className="text-xs font-semibold text-foreground">
                    Statut
                  </Label>
                  <Select
                    value={editUe.status}
                    onValueChange={(v) => {
                      if (v === 'Publiée' || v === 'Brouillon') {
                        setEditUe({ ...editUe, status: v });
                      }
                    }}
                  >
                    <SelectTrigger id="eue-status" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue>{editUe.status}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      <SelectItem value="Publiée" className="text-xs">Publiée</SelectItem>
                      <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <Checkbox
                  id="eue-prep"
                  checked={editUe.examPrepReady}
                  onCheckedChange={(checked) =>
                    setEditUe({ ...editUe, examPrepReady: Boolean(checked) })
                  }
                />
                <Label htmlFor="eue-prep" className="text-xs font-medium text-foreground cursor-pointer">
                  Prépa examen &amp; sujets blancs prêts
                </Label>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditUe(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
