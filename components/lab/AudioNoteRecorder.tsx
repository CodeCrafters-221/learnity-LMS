'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

interface AudioNoteRecorderProps {
  audioUrl?: string;
  audioDurationSec?: number;
  onChange: (next: { audioUrl?: string; audioDurationSec?: number }) => void;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function AudioNoteRecorder({
  audioUrl,
  audioDurationSec,
  onChange,
}: AudioNoteRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const unmountedRef = useRef<boolean>(false);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (mediaRecorderRef.current?.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore stop errors on unmount
        }
      }
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach((t) => t.stop());
        activeStreamRef.current = null;
      }
    };
  }, []);

  const uploadAudioBlob = async (blob: Blob, filename: string, durationSec?: number) => {
    setUploading(true);
    setMicError(null);
    try {
      const formData = new FormData();
      formData.append('file', blob, filename);
      const res = await fetch('/api/admin/lab-audio', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => null)) as {
        audioUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.audioUrl) {
        const msg = data?.error ?? 'Échec de l’envoi de la note vocale.';
        setMicError(msg);
        toast.error(msg);
        return;
      }
      onChange({ audioUrl: data.audioUrl, audioDurationSec: durationSec });
      toast.success('Note vocale attachée à cette étape.');
    } catch {
      toast.error('Erreur réseau lors de l’envoi audio.');
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async () => {
    setMicError(null);
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError('Enregistrement micro non supporté par ce navigateur. Utilise l’import fichier.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      activeStreamRef.current = stream;
      const preferredType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredType
        ? new MediaRecorder(stream, { mimeType: preferredType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setElapsedSec(0);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (activeStreamRef.current === stream) {
          activeStreamRef.current = null;
        }
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        // Never upload an incomplete recording if the component unmounted mid-recording
        if (unmountedRef.current) {
          chunksRef.current = [];
          return;
        }
        const durationSec = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 100) / 10);
        const mime = recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm';
        setRecording(false);
        if (blob.size > 0) {
          void uploadAudioBlob(blob, `note.${ext}`, durationSec);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((Date.now() - startTimeRef.current) / 1000);
      }, 250);
    } catch {
      setMicError('Accès au micro refusé. Autorise le micro ou importe un fichier audio.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const tempAudio = new Audio();
    const objectUrl = URL.createObjectURL(file);
    tempAudio.src = objectUrl;
    tempAudio.onloadedmetadata = () => {
      const dur = Number.isFinite(tempAudio.duration) ? Math.round(tempAudio.duration * 10) / 10 : undefined;
      URL.revokeObjectURL(objectUrl);
      void uploadAudioBlob(file, file.name, dur);
    };
    tempAudio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      void uploadAudioBlob(file, file.name, undefined);
    };
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,.webm,.m4a,.mp4,.mp3,.ogg,.wav"
        className="hidden"
        onChange={handleFilePicked}
      />

      {audioUrl && (
        <div className="inline-flex items-center gap-1.5 px-2 h-7 rounded-lg bg-[#242320] border border-[#383630] text-[11px] text-[#FAF8F5]">
          <audio
            ref={audioRef}
            src={audioUrl}
            preload="metadata"
            onEnded={() => setPlaying(false)}
          />
          <button
            type="button"
            onClick={togglePlay}
            className="w-5 h-5 rounded-full bg-[#FF5218] text-white inline-flex items-center justify-center cursor-pointer"
            aria-label={playing ? 'Mettre en pause' : 'Écouter la note vocale'}
          >
            {playing ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5 ml-0.5" />}
          </button>
          <span className="font-mono text-[10px] text-[#C7C2B8]">
            Audio{audioDurationSec ? ` · ${formatSeconds(audioDurationSec)}` : ''}
          </span>
          <button
            type="button"
            onClick={() => onChange({ audioUrl: undefined, audioDurationSec: undefined })}
            className="text-[#8C877E] hover:text-red-400 cursor-pointer ml-0.5"
            aria-label="Supprimer la note vocale"
            title="Supprimer l’audio"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      )}

      {!recording ? (
        <>
          <button
            type="button"
            disabled={uploading}
            onClick={() => void startRecording()}
            className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-[#1F1E1B] border border-[#35332E] hover:border-[#FF5218] text-[11px] font-semibold text-[#E5E0D7] cursor-pointer disabled:opacity-50"
            title="Enregistrer une note vocale pour cette étape"
          >
            {uploading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Mic className="w-3 h-3 text-[#FF5218]" />
            )}
            <span>{audioUrl ? 'Réenregistrer' : 'Audio'}</span>
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-[#1F1E1B] border border-[#35332E] hover:border-[#5A564E] text-[11px] font-medium text-[#B8B3AA] hover:text-white cursor-pointer disabled:opacity-50"
            title="Importer un fichier audio"
            aria-label="Importer un fichier audio"
          >
            <Upload className="w-3 h-3" />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={stopRecording}
          className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer animate-pulse"
        >
          <Square className="w-2.5 h-2.5 fill-current" />
          <span className="font-mono">{formatSeconds(elapsedSec)}</span>
        </button>
      )}

      {micError && (
        <span className="text-[10px] text-amber-300 max-w-[260px] truncate" title={micError}>
          {micError}
        </span>
      )}
    </div>
  );
}
