'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { type AppState, useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { clearAllWorkspaceDraftsForUser } from '@/lib/client/workspace-idb';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import type { User } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ProfileSecurityTabProps {
  user: User;
  setStateDirect: (next: AppState) => void;
  onSaveMessage: (msg: string) => void;
}

export function ProfileSecurityTab({
  user,
  setStateDirect,
  onSaveMessage,
}: ProfileSecurityTabProps) {
  const router = useRouter();
  const { state: appState } = useAppState();
  const deleteMyConvexAccount = useMutation(api.users.deleteMyAccount);
  const convexAuth = isConvexAuthConfigured();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [savingAction, setSavingAction] = useState<'password' | 'logout' | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error('Indique ton mot de passe actuel.');
      return;
    }
    if (newPassword.length < 8) {
      toast.error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword === currentPassword) {
      toast.error('Le nouveau mot de passe doit être différent de l’actuel.');
      return;
    }

    setSavingAction('password');
    try {
      if (convexAuth) {
        const result = await authClient.changePassword({
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        });
        if (result?.error) {
          toast.error(
            result.error.message ??
              'Mot de passe actuel incorrect ou changement impossible (compte Google ?).'
          );
          return;
        }
      } else {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_password',
            currentPassword,
            newPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Impossible de modifier le mot de passe.');
          return;
        }
      }
      setCurrentPassword('');
      setNewPassword('');
      const msg = 'Mot de passe modifié avec succès.';
      onSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de modifier le mot de passe pour le moment.');
    } finally {
      setSavingAction(null);
    }
  };

  const handleExportData = () => {
    const json = {
      exportedAt: new Date().toISOString(),
      user,
      completedLessons: appState?.completedLessonIds ?? [],
      completedExercises: appState?.completedExerciseIds ?? [],
      prepaChecklist: appState?.prepaChecklistIds ?? [],
      quizAttempts: appState?.quizAttempts ?? [],
      payments: appState?.payments ?? [],
    };
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mes-donnees-learnity.json';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Export JSON téléchargé.');
  };

  const handleLogout = async () => {
    setSavingAction('logout');
    try {
      if (convexAuth) {
        await authClient.signOut().catch(() => null);
      }
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data);
        toast.success('Déconnexion effectuée.');
        router.push('/');
        router.refresh();
      }
    } finally {
      setSavingAction(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER') {
      toast.error('Tape exactement « SUPPRIMER » pour confirmer.');
      return;
    }

    setDeletingAccount(true);
    try {
      await deleteMyConvexAccount({ confirmation: deleteConfirmText.trim() });
      await clearAllWorkspaceDraftsForUser(user.id).catch(() => null);
      if (convexAuth) {
        await authClient.signOut().catch(() => null);
      }
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      }).catch(() => null);
      if (res?.ok) {
        const data = (await res.json().catch(() => null)) as AppState | null;
        if (data) setStateDirect(data);
      }

      toast.success('Ton compte et tes données personnelles ont été supprimés.');
      router.push('/');
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de supprimer le compte pour le moment.';
      toast.error(msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardHeader className="px-6 pt-6 pb-2">
          <CardTitle className="text-base font-extrabold text-foreground">
            Mot de passe
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-2">
          <form
            onSubmit={handleChangePassword}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
          >
            <div className="space-y-1.5">
              <Label htmlFor="cur-pw" className="text-xs font-semibold text-muted-foreground">
                Mot de passe actuel
              </Label>
              <Input
                id="cur-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nxt-pw" className="text-xs font-semibold text-muted-foreground">
                Nouveau mot de passe (min. 8 caractères)
              </Label>
              <Input
                id="nxt-pw"
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            <div>
              <Button
                type="submit"
                loading={savingAction === 'password'}
                className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Mettre à jour le mot de passe
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardHeader className="px-6 pt-6 pb-2">
          <CardTitle className="text-base font-extrabold text-foreground">
            Compte et sécurité
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-3">
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={handleExportData}
              className="px-4 h-10 rounded-xl border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground cursor-pointer"
            >
              Exporter mes données (JSON · Loi CDP 2008-12)
            </Button>
            <Button
              type="button"
              loading={savingAction === 'logout'}
              onClick={handleLogout}
              className="px-4 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
            >
              Se déconnecter
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border border-danger-border bg-danger-subtle ring-0 py-0 shadow-none">
        <CardHeader className="px-6 pt-6 pb-2">
          <CardTitle className="text-base font-extrabold text-danger-foreground">
            Zone dangereuse — Suppression de compte
          </CardTitle>
          <CardDescription className="text-xs text-danger-foreground/85">
            Supprime définitivement ton compte, ta progression, tes quiz, tes projets IDE,
            ton historique IA et tes brouillons locaux. Les paiements et discussions publiques
            sont anonymisés.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-3">
          {!deleteDialogOpen ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteDialogOpen(true)}
              className="px-4 h-10 rounded-xl border-danger-border bg-card text-danger-foreground hover:bg-danger-subtle text-xs font-bold cursor-pointer"
            >
              Supprimer définitivement mon compte
            </Button>
          ) : (
            <div className="space-y-3 rounded-xl border border-danger-border bg-card p-4">
              <Label
                htmlFor="delete-account-confirm"
                className="text-xs font-bold text-danger-foreground"
              >
                Tape <span className="font-mono">SUPPRIMER</span> pour confirmer la
                suppression irréversible :
              </Label>
              <Input
                id="delete-account-confirm"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="SUPPRIMER"
                disabled={deletingAccount}
                className="h-10 rounded-xl border-danger-border text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={
                    deletingAccount ||
                    deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER'
                  }
                  onClick={() => void handleDeleteAccount()}
                  className="px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  {deletingAccount ? 'Suppression en cours…' : 'Confirmer la suppression'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deletingAccount}
                  onClick={() => {
                    setDeleteDialogOpen(false);
                    setDeleteConfirmText('');
                  }}
                  className="px-4 h-9 rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
