'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { useMutation, useQuery } from 'convex/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Flame,
  Gift,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import {
  buildLast7DaysCalendar,
  computeLevelFromXp,
  evaluateDailyQuests,
  MAX_STREAK_SHIELDS,
  STREAK_SHIELD_EARN_INTERVAL,
  toUtcDateKey,
} from '@/lib/core/gamification-levels';
import type { DailyQuestId } from '@/lib/core/gamification-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { GamificationVisual, LevelIcon } from './GamificationVisual';

interface GamificationDashboardHubProps {
  fallbackTotalXp: number;
  fallbackStreakDays: number;
}

export function GamificationDashboardHub({
  fallbackTotalXp,
  fallbackStreakDays,
}: GamificationDashboardHubProps) {
  const prefersReducedMotion = useReducedMotion();
  const todayKey = useMemo(() => toUtcDateKey(Date.now()), []);
  const hub = useQuery(api.gamification.getMyGamificationHub, { todayKey });
  const claimQuest = useMutation(api.gamification.claimDailyQuest);

  const [claimingId, setClaimingId] = useState<DailyQuestId | null>(null);
  const [leveledUpTo, setLeveledUpTo] = useState<{ level: number; title: string } | null>(
    null
  );
  const prevLevelRef = useRef<number | null>(null);

  const totalXp = hub ? Math.max(hub.totalXp, fallbackTotalXp) : fallbackTotalXp;
  const level = useMemo(() => computeLevelFromXp(totalXp), [totalXp]);

  // Detect live level-up after claiming XP
  if (prevLevelRef.current !== null && level.level > prevLevelRef.current) {
    if (!leveledUpTo || leveledUpTo.level !== level.level) {
      setLeveledUpTo({ level: level.level, title: level.title });
    }
  }
  prevLevelRef.current = level.level;

  const streak = hub?.streak ?? {
    current: fallbackStreakDays,
    longest: fallbackStreakDays,
    shields: 1,
    maxShields: MAX_STREAK_SHIELDS,
    isActiveToday: fallbackStreakDays > 0,
    lastShieldedDate: null,
    daysUntilNextShield:
      STREAK_SHIELD_EARN_INTERVAL - (fallbackStreakDays % STREAK_SHIELD_EARN_INTERVAL),
    calendar: buildLast7DaysCalendar(todayKey, [], []),
  };

  const dailyQuests =
    hub?.dailyQuests ??
    evaluateDailyQuests({
      todayKey,
      lessonsCompletedToday: 0,
      practiceCompletedToday: 0,
      xpEarnedToday: 0,
      claimedQuestKeys: [],
    });

  const defeatedBossCount = hub?.defeatedBossQuizIds.length ?? 0;
  const completedQuestsCount = dailyQuests.filter((q) => q.completed).length;

  async function handleClaimQuest(questId: DailyQuestId) {
    if (claimingId) return;
    setClaimingId(questId);
    try {
      const res = await claimQuest({ questId });
      if (res.claimed) {
        toast.success(`Quête validée ! +${res.xpAwarded} XP ajoutés à ton profil.`);
      } else if (res.alreadyClaimed) {
        toast.info('Récompense déjà réclamée aujourd’hui.');
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Impossible de réclamer cette quête.';
      toast.error(message);
    } finally {
      setClaimingId(null);
    }
  }

  return (
    <section aria-label="Gamification intelligente" className="space-y-4">
      {/* Level-up celebratory banner */}
      {leveledUpTo && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <GamificationVisual slot="level-up" size="sm" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Niveau supérieur atteint
              </p>
              <p className="text-sm font-bold text-foreground">
                Félicitations ! Tu passes au Niveau {leveledUpTo.level} — {leveledUpTo.title}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLeveledUpTo(null)}
            className="rounded-xl text-xs font-semibold cursor-pointer"
          >
            Continuer
          </Button>
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Niveau & Progression XP */}
        <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
          <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-[#FF5218]/15 text-[#FF5218] flex items-center justify-center shrink-0">
                  <LevelIcon name={level.iconName} className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    PROGRESSION &amp; RANG
                  </p>
                  <h2 className="text-base font-extrabold text-foreground truncate">
                    Niv. {level.level} · {level.title}
                  </h2>
                </div>
              </div>
              <Badge
                variant="secondary"
                className="rounded-full px-2.5 py-1 text-[11px] font-mono font-bold tabular-nums shrink-0"
              >
                {totalXp.toLocaleString('fr-FR')} XP
              </Badge>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground tabular-nums">
                  {level.isMaxLevel
                    ? 'Rang maximal atteint'
                    : `Encore ${level.xpNeededForNext.toLocaleString('fr-FR')} XP vers Niv. ${level.level + 1}`}
                </span>
                <span className="font-mono font-bold text-[#FF5218] tabular-nums">
                  {level.progressPercent}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#FF5218] to-amber-500"
                  initial={prefersReducedMotion ? false : { width: 0 }}
                  animate={{ width: `${level.progressPercent}%` }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Swords className="w-3.5 h-3.5 text-[#FF5218]" />
                {defeatedBossCount} Boss vaincu{defeatedBossCount > 1 ? 's' : ''}
              </span>
              <Link
                href="/classement"
                className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218] transition-colors"
              >
                <Trophy className="w-3.5 h-3.5" />
                Classement
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* 2. Série Bienveillante (Streaks + Boucliers) */}
        <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
          <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <GamificationVisual
                  slot="streak-flame"
                  size="md"
                  active={streak.current > 0}
                />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    SÉRIE BIENVEILLANTE
                  </p>
                  <h2 className="text-base font-extrabold text-foreground tabular-nums">
                    {streak.current} jour{streak.current > 1 ? 's' : ''} de suite
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Record : {streak.longest} j ·{' '}
                    {streak.isActiveToday ? 'Validée aujourd’hui' : '1 action pour valider'}
                  </p>
                </div>
              </div>

              <div
                className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 text-sky-700 dark:text-sky-300 px-2.5 py-1 text-[11px] font-bold shrink-0"
                title="Un bouclier protège automatiquement ta série si tu manques 1 journée."
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {streak.shields}/{streak.maxShields}
                </span>
              </div>
            </div>

            {/* 7-day mini calendar */}
            <div className="grid grid-cols-7 gap-1.5">
              {streak.calendar.map((day) => {
                const isActive = day.state === 'active';
                const isShielded = day.state === 'shielded';
                const isTodayPending = day.state === 'today_pending';

                return (
                  <div
                    key={day.dateKey}
                    className="flex flex-col items-center gap-1.5"
                    title={
                      isActive
                        ? `${day.dayLabel} : actif`
                        : isShielded
                          ? `${day.dayLabel} : protégé par un bouclier`
                          : isTodayPending
                            ? 'Aujourd’hui : à valider'
                            : `${day.dayLabel} : repos`
                    }
                  >
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center border transition-colors ${
                        isActive
                          ? 'bg-[#FF5218] border-[#FF5218] text-white'
                          : isShielded
                            ? 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300'
                            : isTodayPending
                              ? 'bg-muted/60 border-dashed border-[#FF5218]/60 text-[#FF5218]'
                              : 'bg-muted/40 border-border text-muted-foreground/50'
                      }`}
                    >
                      {isActive ? (
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      ) : isShielded ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : isTodayPending ? (
                        <Flame className="w-3.5 h-3.5" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-semibold ${
                        day.isToday ? 'text-foreground font-bold' : 'text-muted-foreground'
                      }`}
                    >
                      {day.dayLabel}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-border text-[11px] text-muted-foreground">
              <Shield className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                {streak.shields > 0
                  ? 'Droit à l’erreur actif : 1 jour manqué est couvert automatiquement.'
                  : `Encore ${streak.daysUntilNextShield} j actifs pour gagner un nouveau bouclier.`}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 3. Quêtes Quotidiennes */}
        <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
          <CardContent className="p-5 flex flex-col justify-between h-full gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  QUÊTES DU JOUR
                </p>
                <h2 className="text-base font-extrabold text-foreground">
                  Défis express
                </h2>
              </div>
              <Badge
                variant="secondary"
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums"
              >
                {completedQuestsCount}/{dailyQuests.length}
              </Badge>
            </div>

            <div className="space-y-2.5">
              {dailyQuests.map((quest) => {
                const canClaim = quest.completed && !quest.claimed;
                return (
                  <div
                    key={quest.id}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      quest.claimed
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : canClaim
                          ? 'border-[#FF5218]/45 bg-[#FFF6F2] dark:bg-[#FF5218]/10'
                          : 'border-border bg-background/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            quest.claimed
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : canClaim
                                ? 'bg-[#FF5218] text-white'
                                : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {quest.claimed ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <LevelIcon name={quest.iconName} className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">
                            {quest.title}
                          </p>
                          <p className="text-[10px] font-mono text-muted-foreground tabular-nums">
                            {quest.current}/{quest.target} · +{quest.xpReward} XP
                          </p>
                        </div>
                      </div>

                      {canClaim ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={claimingId === quest.id}
                          onClick={() => handleClaimQuest(quest.id)}
                          className="h-7 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          <Gift className="w-3 h-3 mr-1" />
                          {claimingId === quest.id ? '...' : 'Réclamer'}
                        </Button>
                      ) : quest.claimed ? (
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0 px-1.5">
                          Reçu
                        </span>
                      ) : (
                        <Link
                          href={quest.href}
                          className="w-7 h-7 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
                          aria-label={`Aller vers ${quest.title}`}
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>

                    {!quest.claimed && (
                      <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#FF5218] transition-all duration-500"
                          style={{ width: `${quest.progressPercent}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
