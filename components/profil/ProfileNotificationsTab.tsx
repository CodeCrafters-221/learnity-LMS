'use client';

import { useState } from 'react';
import { useMutation } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { User } from '@/lib/core/types';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

interface ProfileNotificationsTabProps {
  user: User;
  onSaveMessage: (msg: string) => void;
}

export function ProfileNotificationsTab({
  user,
  onSaveMessage,
}: ProfileNotificationsTabProps) {
  const updateConvexProfile = useMutation(api.users.updateMyProfile);
  const showUnchkLiveToggle = canAccessUnchk(user);

  const [notifReminders, setNotifReminders] = useState(user.notifications.emailReminders);
  const [notifLives, setNotifLives] = useState(user.notifications.liveSessionAlerts);
  const [notifWeekly, setNotifWeekly] = useState(user.notifications.weeklyTip);
  const [notifReplies, setNotifReplies] = useState(user.notifications.questionReplies);
  const [saving, setSaving] = useState(false);

  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateConvexProfile({
        notifications: {
          emailReminders: notifReminders,
          liveSessionAlerts: showUnchkLiveToggle
            ? notifLives
            : user.notifications.liveSessionAlerts,
          weeklyTip: notifWeekly,
          questionReplies: notifReplies,
        },
      });
      const msg = 'Préférences de notifications enregistrées.';
      onSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible d’enregistrer les préférences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
      <CardHeader className="px-6 pt-6 pb-2">
        <CardTitle className="text-base font-extrabold text-foreground">
          Préférences de notifications
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-2">
        <form onSubmit={handleSaveNotifications} className="space-y-4">
          <div className="flex items-center justify-between gap-4 py-2">
            <Label
              htmlFor="notif-reminders"
              className="text-sm font-normal text-foreground cursor-pointer"
            >
              Rappels d&apos;échéance d&apos;abonnement (J‑3 et grâce)
            </Label>
            <Switch
              id="notif-reminders"
              checked={notifReminders}
              onCheckedChange={setNotifReminders}
              className="data-checked:bg-[#141413] cursor-pointer"
            />
          </div>
          {showUnchkLiveToggle && (
            <div className="flex items-center justify-between gap-4 py-2">
              <Label
                htmlFor="notif-lives"
                className="text-sm font-normal text-foreground cursor-pointer"
              >
                Rappels des séances live Google Meet (la veille)
              </Label>
              <Switch
                id="notif-lives"
                checked={notifLives}
                onCheckedChange={setNotifLives}
                className="data-checked:bg-[#141413] cursor-pointer"
              />
            </div>
          )}
          <div className="flex items-center justify-between gap-4 py-2">
            <Label
              htmlFor="notif-replies"
              className="text-sm font-normal text-foreground cursor-pointer"
            >
              Réponses à mes questions sur les leçons
            </Label>
            <Switch
              id="notif-replies"
              checked={notifReplies}
              onCheckedChange={setNotifReplies}
              className="data-checked:bg-[#141413] cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between gap-4 py-2">
            <Label
              htmlFor="notif-weekly"
              className="text-sm font-normal text-foreground cursor-pointer"
            >
              Conseil tech de la semaine (dimanche soir)
            </Label>
            <Switch
              id="notif-weekly"
              checked={notifWeekly}
              onCheckedChange={setNotifWeekly}
              className="data-checked:bg-[#141413] cursor-pointer"
            />
          </div>
          <Button
            type="submit"
            loading={saving}
            className="px-6 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
          >
            Enregistrer les préférences
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
