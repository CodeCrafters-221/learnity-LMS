'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from 'convex/react';
import { Award, Flame, Medal, Trophy } from 'lucide-react';
import { api } from '@/convex/_generated/api';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function LeaderboardPage() {
  const { state } = useAppState();
  const [period, setPeriod] = useState<'global' | 'weekly' | 'monthly'>('weekly');

  const liveLeaderboard = useQuery(api.gamification.getLeaderboard, { period });
  const currentUserId = state?.user?.id ?? null;

  const leaderboard =
    liveLeaderboard !== undefined
      ? liveLeaderboard.map((row) => ({
          userId: row.userId,
          userName: row.userName,
          name: row.userName,
          initials: row.initials,
          avatarColor: row.avatarColor,
          xp: row.xp,
          rank: row.rank,
          streakDays: row.streakDays,
          completedCoursesCount: row.completedCoursesCount,
          badgeCount: row.badgeCount,
          isCurrentUser: currentUserId !== null && row.userId === currentUserId,
        }))
      : [];

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF4EE] px-3 py-1 text-xs font-bold text-[#FF5218]">
              <Trophy className="w-3.5 h-3.5" />
              <span>CLASSEMENT &amp; GAMIFICATION</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Classement des Apprenants
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Mesure-toi aux meilleurs étudiants, gagne des XP et décroche des badges exclusifs.
            </p>
          </div>

          <Tabs
            value={period}
            onValueChange={(val) => {
              if (val === 'global' || val === 'weekly' || val === 'monthly') setPeriod(val);
            }}
          >
            <TabsList className="inline-flex !h-9 items-center gap-1 p-1 rounded-xl bg-muted">
              <TabsTrigger
                value="global"
                className="px-3.5 py-1 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Général
              </TabsTrigger>
              <TabsTrigger
                value="weekly"
                className="px-3.5 py-1 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Hebdomadaire
              </TabsTrigger>
              <TabsTrigger
                value="monthly"
                className="px-3.5 py-1 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Mensuel
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Top 3 Podium */}
        {leaderboard.length >= 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[leaderboard[1], leaderboard[0], leaderboard[2]].map((peer, idx) => {
              const rank = idx === 0 ? 2 : idx === 1 ? 1 : 3;
              const isFirst = rank === 1;
              const orderClass =
                rank === 1
                  ? 'order-1 sm:order-2'
                  : rank === 2
                    ? 'order-2 sm:order-1'
                    : 'order-3';
              return (
                <Card
                  key={peer.userId}
                  className={`rounded-2xl border ring-0 py-0 shadow-none relative overflow-hidden ${orderClass} ${
                    isFirst
                      ? 'border-warning-border bg-card bg-gradient-to-b from-warning-subtle/55 to-card sm:-translate-y-2'
                      : 'border-border bg-card'
                  }`}
                >
                  <CardContent className="p-5 text-center space-y-3">
                    <div className="absolute top-3 right-3">
                      <Medal
                        className={`w-5 h-5 ${
                          rank === 1
                            ? 'text-amber-500'
                            : rank === 2
                              ? 'text-slate-400'
                              : 'text-warning-foreground'
                        }`}
                      />
                    </div>
                    <div
                      className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white font-extrabold text-lg shadow-sm"
                      style={{ backgroundColor: peer.avatarColor || '#FF5218' }}
                    >
                      {peer.initials}
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-sm font-extrabold text-foreground truncate">
                        {peer.userName}
                      </p>
                      <p className="text-xs font-mono font-bold text-[#FF5218] tabular-nums">
                        {peer.xp.toLocaleString('fr-FR')} XP
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground pt-2 border-t border-border">
                      <span className="flex items-center gap-1 font-semibold">
                        <Flame className="w-3.5 h-3.5 text-orange-500" />
                        {peer.streakDays}j
                      </span>
                      <span className="flex items-center gap-1 font-semibold">
                        <Award className="w-3.5 h-3.5 text-purple-600" />
                        {peer.badgeCount ?? 0} badge{(peer.badgeCount ?? 0) > 1 ? 's' : ''}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Full Leaderboard Table */}
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none overflow-hidden">
          {liveLeaderboard === undefined && leaderboard.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Chargement du classement…
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-bold text-foreground">Aucun classement disponible</p>
              <p className="text-xs text-muted-foreground">
                Termine une leçon ou un quiz pour apparaître dans le classement.
              </p>
            </div>
          ) : (
          <div className="divide-y divide-border">
            {leaderboard.map((peer) => {
              const isCurrentUser =
                Boolean(peer.isCurrentUser) ||
                (currentUserId !== null && peer.userId === currentUserId);
              return (
                <div
                  key={peer.userId}
                  className={`p-4 flex items-center justify-between gap-4 transition-colors ${
                    isCurrentUser ? 'bg-[#FFF9F0]' : 'hover:bg-background'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span
                      className={`w-7 text-center font-extrabold text-sm tabular-nums shrink-0 ${
                        peer.rank === 1
                          ? 'text-amber-600'
                          : peer.rank === 2
                            ? 'text-slate-500'
                            : peer.rank === 3
                              ? 'text-warning-foreground'
                              : 'text-muted-foreground'
                      }`}
                    >
                      #{peer.rank}
                    </span>
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-extrabold text-xs shrink-0"
                      style={{ backgroundColor: peer.avatarColor || '#141413' }}
                    >
                      {peer.initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-foreground truncate flex items-center gap-2">
                        <span>{peer.userName}</span>
                        {isCurrentUser && (
                          <Badge className="bg-[#141413] text-white text-[10px] font-bold px-1.5 py-0 h-auto">
                            Toi
                          </Badge>
                        )}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {peer.completedCoursesCount ?? 0} formation(s) complétée(s)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 text-right">
                    <div className="hidden sm:flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Flame className="w-3.5 h-3.5 text-orange-500" />
                        {peer.streakDays}j
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Award className="w-3.5 h-3.5 text-purple-600" />
                        {peer.badgeCount ?? 0}
                      </span>
                    </div>
                    <div className="font-mono text-xs sm:text-sm font-extrabold text-[#FF5218] tabular-nums">
                      {peer.xp.toLocaleString('fr-FR')} XP
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </Card>
      </div>
    </LearnerShell>
  );
}
