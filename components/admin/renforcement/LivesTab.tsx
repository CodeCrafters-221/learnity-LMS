'use client';

import { Calendar, Trash2, Video } from 'lucide-react';
import { computeSessionPhase } from '@/lib/core/live-sessions';
import type { LiveSession } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export interface LivesTabProps {
  liveSessions: LiveSession[];
  gcalStatus: {
    configured: boolean;
    hasClientCredentials: boolean;
    missingEnvVars: string[];
  } | null;
  onOpenAddLive: () => void;
  onOpenEditLive: (session: LiveSession) => void;
  onDeleteLive: (id: string) => void;
}

export function LivesTab({
  liveSessions,
  gcalStatus,
  onOpenAddLive,
  onOpenEditLive,
  onDeleteLive,
}: LivesTabProps) {
  return (
    <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
      <CardContent className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-foreground">
              Séances Google Meet ({liveSessions.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Planifie les directs hebdomadaires par UE et publie le lien replay après la séance.
            </p>
          </div>
          <Button
            type="button"
            onClick={onOpenAddLive}
            className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Video className="w-3.5 h-3.5" />
            <span>Planifier une séance</span>
          </Button>
        </div>

        {gcalStatus && (
          <div
            className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
              gcalStatus.configured
                ? 'border-[#CBE9D6] bg-[#F3FBF6] text-[#17693B]'
                : 'border-[#F3DFD3] bg-[#FFF8F4] text-[#8B4327]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 shrink-0" />
              {gcalStatus.configured ? (
                <span>
                  <strong>Google Calendar connecté</strong> · les nouveaux lives génèrent
                  automatiquement un lien Google Meet.
                </span>
              ) : (
                <span>
                  <strong>Sync Google Calendar inactive</strong> · variables manquantes :{' '}
                  <span className="font-mono">{gcalStatus.missingEnvVars.join(', ')}</span>. Mode
                  lien manuel actif.
                </span>
              )}
            </div>
            {!gcalStatus.configured && gcalStatus.hasClientCredentials && (
              <Button
                nativeButton={false}
                render={
                  <a
                    href="/api/admin/google-calendar?action=connect"
                    className="px-3 h-8 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold inline-flex items-center"
                  />
                }
              >
                Connecter Google Calendar
              </Button>
            )}
          </div>
        )}

        <div className="space-y-3">
          {liveSessions.map((s) => {
            const phase = computeSessionPhase(s);
            return (
              <div
                key={s.id}
                className="p-4 rounded-xl border border-border flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold text-foreground">
                    <span className="font-mono text-[#FF5218]">{s.ueCode}</span> · {s.title}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {s.dateLabel} · {s.timeLabel}
                    {s.durationMinutes ? ` (${s.durationMinutes} min)` : ''} · {s.meetUrl}
                  </p>
                  {s.replayUrl && (
                    <p className="text-[11px] font-mono text-[#1D9A56] truncate">
                      Replay : {s.replayUrl}
                      {s.replayDuration ? ` (${s.replayDuration})` : ''}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 w-full lg:w-auto max-w-full flex-wrap">
                  {s.syncSource === 'google_calendar' && (
                    <Badge
                      variant="secondary"
                      className="px-2 py-1 rounded text-[11px] font-bold h-auto bg-[#EEF4FF] text-[#1D4ED8]"
                    >
                      Calendar sync
                    </Badge>
                  )}
                  <Badge
                    variant="secondary"
                    className={`px-2.5 py-1 rounded text-[11px] font-bold h-auto ${
                      phase === 'replay'
                        ? 'bg-[#EAF7EF] text-[#1D9A56]'
                        : phase === 'live'
                          ? 'bg-[#FEECEE] text-[#D9383A]'
                          : phase === 'awaiting_replay'
                            ? 'bg-muted text-muted-foreground'
                            : 'bg-[#FFEFE8] text-[#D94312]'
                    }`}
                  >
                    {phase === 'replay'
                      ? 'Replay ajouté'
                      : phase === 'live'
                        ? 'En direct'
                        : phase === 'awaiting_replay'
                          ? 'Replay en attente'
                          : 'Planifiée'}
                  </Badge>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onOpenEditLive(s)}
                    className="px-3 h-8 rounded-lg border-input text-xs font-bold cursor-pointer"
                  >
                    Modifier / Replay
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onDeleteLive(s.id)}
                    aria-label={`Supprimer ${s.title}`}
                    className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
