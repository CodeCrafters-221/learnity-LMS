'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation } from 'convex/react';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useAppState, type AppNotification } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';

function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Il y a ${days} j`;
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}

function NotificationsBellInner({
  align = 'right',
}: {
  align?: 'left' | 'right';
}) {
  const { state, updateState } = useAppState();
  const markAsRead = useMutation(api.notifications.markAsRead);
  const markAllAsRead = useMutation(api.notifications.markAllAsRead);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const notifications = state?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleMarkOne = async (notif: AppNotification) => {
    if (notif.read) return;
    updateState((prev) => {
      if (!prev?.notifications) return prev;
      return {
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notif.id ? { ...n, read: true, readAt: new Date().toISOString() } : n
        ),
      };
    });
    await markAsRead({
      notificationId: notif.id as Id<'notifications'>,
    }).catch(() => null);
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0) return;
    const now = new Date().toISOString();
    updateState((prev) => {
      if (!prev?.notifications) return prev;
      return {
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.read ? n : { ...n, read: true, readAt: now }
        ),
      };
    });
    await markAllAsRead({}).catch(() => null);
  };

  if (!state?.user) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} non lues)`
            : 'Notifications'
        }
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E8E5DE] bg-white text-[#4A4741] hover:text-[#141413] hover:border-[#D5D0C5] transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF5218] text-white text-[10px] font-extrabold leading-none flex items-center justify-center tabular-nums shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Centre de notifications"
          className={`absolute top-11 z-50 w-[320px] sm:w-[340px] rounded-2xl border border-[#E8E5DE] bg-white shadow-xl overflow-hidden ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#EFECE6]">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-[#141413]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold tabular-nums">
                  {unreadCount}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D94312] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Tout lire
              </button>
            )}
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#F4F1EB]">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="w-6 h-6 text-[#B5B0A6] mx-auto mb-2" />
                <p className="text-xs font-semibold text-[#6E6B65]">
                  Aucune notification pour le moment.
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const inner = (
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        notif.read ? 'bg-transparent' : 'bg-[#FF5218]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p
                        className={`text-xs leading-snug ${
                          notif.read
                            ? 'font-semibold text-[#4A4741]'
                            : 'font-extrabold text-[#141413]'
                        }`}
                      >
                        {notif.title}
                      </p>
                      <p className="text-[11px] text-[#6E6B65] leading-relaxed">
                        {notif.message}
                      </p>
                      <p className="text-[10px] font-medium text-[#8E8A82] pt-0.5">
                        {formatRelativeDate(notif.createdAt)}
                      </p>
                    </div>
                  </div>
                );

                if (notif.linkUrl) {
                  return (
                    <Link
                      key={notif.id}
                      href={notif.linkUrl}
                      onClick={() => {
                        void handleMarkOne(notif);
                        setOpen(false);
                      }}
                      className={`block px-4 py-3 transition-colors hover:bg-[#FAF8F5] ${
                        notif.read ? 'bg-white' : 'bg-[#FFF8F5]'
                      }`}
                    >
                      {inner}
                    </Link>
                  );
                }

                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => void handleMarkOne(notif)}
                    className={`w-full text-left block px-4 py-3 transition-colors hover:bg-[#FAF8F5] cursor-pointer ${
                      notif.read ? 'bg-white' : 'bg-[#FFF8F5]'
                    }`}
                  >
                    {inner}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsBell({
  align = 'right',
}: {
  align?: 'left' | 'right';
}) {
  if (!isConvexAuthConfigured()) return null;
  return <NotificationsBellInner align={align} />;
}
