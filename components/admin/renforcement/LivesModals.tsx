'use client';

import type { ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import type { LiveSession } from '@/lib/core/types';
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

const VideoSourceInput = dynamic(
  () => import('@/components/admin/VideoSourceInput').then((m) => m.VideoSourceInput),
  { ssr: false }
);

interface LivesModalsProps {
  ueCodes: string[];
  formatUeLabel: (ueCode: string) => string;
  renderUeOption: (ueCode: string) => ReactNode;
  gcalStatus: {
    configured: boolean;
    hasClientCredentials: boolean;
    missingEnvVars: string[];
  } | null;

  addLiveOpen: boolean;
  setAddLiveOpen: (open: boolean) => void;
  liveUe: string;
  setLiveUe: (value: string) => void;
  liveTitle: string;
  setLiveTitle: (value: string) => void;
  liveDateInput: string;
  setLiveDateInput: (value: string) => void;
  liveTimeInput: string;
  setLiveTimeInput: (value: string) => void;
  liveDuration: string;
  setLiveDuration: (value: string) => void;
  liveAutoMeet: boolean;
  setLiveAutoMeet: (value: boolean) => void;
  liveMeetUrl: string;
  setLiveMeetUrl: (value: string) => void;
  liveSubmitting: boolean;
  onAddLive: (e: React.FormEvent) => void;

  editLive: LiveSession | null;
  setEditLive: (value: LiveSession | null) => void;
  editLiveDate: string;
  setEditLiveDate: (value: string) => void;
  editLiveTime: string;
  setEditLiveTime: (value: string) => void;
  editLiveDuration: string;
  setEditLiveDuration: (value: string) => void;
  editLiveSubmitting: boolean;
  onUpdateLive: (e: React.FormEvent) => void;
}

export function LivesModals({
  ueCodes,
  formatUeLabel,
  renderUeOption,
  gcalStatus,
  addLiveOpen,
  setAddLiveOpen,
  liveUe,
  setLiveUe,
  liveTitle,
  setLiveTitle,
  liveDateInput,
  setLiveDateInput,
  liveTimeInput,
  setLiveTimeInput,
  liveDuration,
  setLiveDuration,
  liveAutoMeet,
  setLiveAutoMeet,
  liveMeetUrl,
  setLiveMeetUrl,
  liveSubmitting,
  onAddLive,
  editLive,
  setEditLive,
  editLiveDate,
  setEditLiveDate,
  editLiveTime,
  setEditLiveTime,
  editLiveDuration,
  setEditLiveDuration,
  editLiveSubmitting,
  onUpdateLive,
}: LivesModalsProps) {
  return (
    <>
      {/* Add Live Session Dialog */}
      <Dialog open={addLiveOpen} onOpenChange={setAddLiveOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Planifier une séance Google Meet
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {gcalStatus?.configured
                ? 'Le lien Google Meet peut être généré automatiquement dans ton Google Calendar.'
                : 'Renseigne la date, l’heure (GMT) et un lien HTTPS Google Meet valide.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onAddLive} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_132px] gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="live-ue" className="text-xs font-semibold text-foreground">UE</Label>
                <Select
                  value={liveUe}
                  onValueChange={(v) => {
                    if (v !== null) setLiveUe(v);
                  }}
                >
                  <SelectTrigger id="live-ue" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue className="truncate">{formatUeLabel(liveUe)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent
                    align="start"
                    alignItemWithTrigger={false}
                    className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                  >
                    {ueCodes.map((c) => (
                      <SelectItem key={c} value={c} className="text-xs">
                        {renderUeOption(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="live-duration" className="text-xs font-semibold text-foreground">Durée (minutes)</Label>
                <Select
                  value={liveDuration}
                  onValueChange={(v) => {
                    if (v !== null) setLiveDuration(v);
                  }}
                >
                  <SelectTrigger id="live-duration" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{liveDuration} min</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['45', '60', '75', '90', '120'].map((m) => (
                      <SelectItem key={m} value={m} className="text-xs">{m} min</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="live-date" className="text-xs font-semibold text-foreground">Date</Label>
                <Input
                  id="live-date"
                  type="date"
                  required
                  value={liveDateInput}
                  onChange={(e) => setLiveDateInput(e.target.value)}
                  className="h-10 px-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="live-time" className="text-xs font-semibold text-foreground">Heure (GMT)</Label>
                <Input
                  id="live-time"
                  type="time"
                  required
                  value={liveTimeInput}
                  onChange={(e) => setLiveTimeInput(e.target.value)}
                  className="h-10 px-3 rounded-xl border-input text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="live-title" className="text-xs font-semibold text-foreground">
                Thème de la séance
              </Label>
              <Input
                id="live-title"
                type="text"
                required
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Ex. Correction sujet blanc INF351"
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            {gcalStatus?.configured && (
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-background cursor-pointer">
                <Checkbox
                  checked={liveAutoMeet}
                  onCheckedChange={(checked) => setLiveAutoMeet(Boolean(checked))}
                />
                <span className="text-xs font-semibold text-foreground">
                  Générer automatiquement le lien Google Meet via Google Calendar
                </span>
              </label>
            )}
            {(!liveAutoMeet || !gcalStatus?.configured) && (
              <div className="space-y-1.5">
                <Label htmlFor="live-url" className="text-xs font-semibold text-foreground">
                  Lien Google Meet (manuel)
                </Label>
                <Input
                  id="live-url"
                  type="url"
                  required
                  value={liveMeetUrl}
                  onChange={(e) => setLiveMeetUrl(e.target.value)}
                  placeholder="https://meet.google.com/xxx-xxxx-xxx"
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            )}
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddLiveOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={liveSubmitting}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {liveSubmitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Planifier la séance
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit / Replay Live Session Dialog */}
      <Dialog open={Boolean(editLive)} onOpenChange={(o) => !o && setEditLive(null)}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier séance &amp; vidéo Replay ({editLive ? formatUeLabel(editLive.ueCode) : ''})
            </DialogTitle>
          </DialogHeader>
          {editLive && (
            <form onSubmit={onUpdateLive} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="el-title" className="text-xs font-semibold text-foreground">Titre</Label>
                <Input
                  id="el-title"
                  type="text"
                  required
                  value={editLive.title}
                  onChange={(e) => setEditLive({ ...editLive, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="el-date-iso" className="text-xs font-semibold text-foreground">Date</Label>
                  <Input
                    id="el-date-iso"
                    type="date"
                    value={editLiveDate}
                    onChange={(e) => setEditLiveDate(e.target.value)}
                    className="h-10 px-3 rounded-xl border-input text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="el-time-iso" className="text-xs font-semibold text-foreground">Heure (GMT)</Label>
                  <Input
                    id="el-time-iso"
                    type="time"
                    value={editLiveTime}
                    onChange={(e) => setEditLiveTime(e.target.value)}
                    className="h-10 px-3 rounded-xl border-input text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="el-dur" className="text-xs font-semibold text-foreground">Durée</Label>
                  <Select
                    value={editLiveDuration}
                    onValueChange={(v) => {
                      if (v !== null) setEditLiveDuration(v);
                    }}
                  >
                    <SelectTrigger id="el-dur" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue>{editLiveDuration} min</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {['45', '60', '75', '90', '120'].map((m) => (
                        <SelectItem key={m} value={m} className="text-xs">{m} min</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="el-status" className="text-xs font-semibold text-foreground">Statut</Label>
                  <Select
                    value={editLive.status}
                    onValueChange={(v) => {
                      if (v === 'upcoming' || v === 'replay') setEditLive({ ...editLive, status: v });
                    }}
                  >
                    <SelectTrigger id="el-status" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue>
                        {editLive.status === 'replay' ? 'Replay ajouté' : 'Planifiée'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      <SelectItem value="upcoming" className="text-xs">Planifiée</SelectItem>
                      <SelectItem value="replay" className="text-xs">Replay ajouté</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="el-rpdur" className="text-xs font-semibold text-foreground">Durée du replay</Label>
                  <Input
                    id="el-rpdur"
                    type="text"
                    value={editLive.replayDuration ?? ''}
                    onChange={(e) => setEditLive({ ...editLive, replayDuration: e.target.value })}
                    placeholder="Ex. 1h 15"
                    className="h-10 px-3 rounded-xl border-input text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="el-meet" className="text-xs font-semibold text-foreground">
                  Lien Google Meet
                </Label>
                <Input
                  id="el-meet"
                  type="url"
                  value={editLive.meetUrl}
                  onChange={(e) => setEditLive({ ...editLive, meetUrl: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
              <div className="space-y-2 rounded-xl border border-border p-3.5 bg-white">
                <Label className="text-xs font-semibold text-foreground">
                  Vidéo Replay (YouTube non répertorié, Google Drive, ou upload MP4/WebM)
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Pour Google Drive, pense à partager le fichier en « Tous les utilisateurs disposant du lien ».
                </p>
                <VideoSourceInput
                  videoUrl={editLive.replayUrl ?? ''}
                  fileName={editLive.replayUrl ? `${editLive.ueCode}-replay` : ''}
                  sourceType={
                    editLive.replayUrl?.startsWith('/api/videos/') ? 'upload' : 'url'
                  }
                  previewTitle={`Replay · ${editLive.title}`}
                  onChange={(next) =>
                    setEditLive({
                      ...editLive,
                      replayUrl: next.videoUrl,
                      status: next.videoUrl ? 'replay' : editLive.status,
                    })
                  }
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditLive(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={editLiveSubmitting}
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  {editLiveSubmitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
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
