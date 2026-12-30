'use client';

import { AlertTriangle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'destructive' | 'default';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}

/**
 * Simple, soft confirmation modal to replace native browser confirm() popups.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Supprimer',
  cancelLabel = 'Annuler',
  tone = 'destructive',
  loading = false,
  onConfirm,
}: ConfirmDialogProps) {
  const isDestructive = tone === 'destructive';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (loading) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={!loading}
        className="sm:max-w-[400px] rounded-2xl border border-border bg-white p-6 gap-5 shadow-lg"
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isDestructive
                ? 'bg-[#FEECEE] text-[#D9383A]'
                : 'bg-[#FFF4EE] text-[#FF5218]'
            }`}
          >
            {isDestructive ? (
              <Trash2 className="w-4.5 h-4.5" />
            ) : (
              <AlertTriangle className="w-4.5 h-4.5" />
            )}
          </div>
          <DialogHeader className="gap-1.5 text-left">
            <DialogTitle className="text-[15px] font-bold text-foreground leading-snug">
              {title}
            </DialogTitle>
            {description && (
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                {description}
              </DialogDescription>
            )}
          </DialogHeader>
        </div>

        <DialogFooter className="bg-transparent border-t-0 p-0 m-0 flex-row justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => onOpenChange(false)}
            className="h-9 px-4 rounded-xl border-border bg-white text-xs font-semibold text-[#3D3B37] hover:bg-background cursor-pointer"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            loading={loading}
            onClick={() => void onConfirm()}
            className={`h-9 px-4 rounded-xl text-xs font-bold cursor-pointer ${
              isDestructive
                ? 'bg-[#D9383A] hover:bg-[#B91C1C] text-white'
                : 'bg-[#141413] hover:bg-[#2A2926] text-white'
            }`}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
