import { useState, useRef, useEffect } from "react";
import { Bell, X, CheckCheck, ClipboardList, MessageSquare, CalendarClock, Cake, Megaphone, AlarmClock, AlertTriangle } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { AppNotification } from "@/hooks/use-socket";
import { useNotifications } from "@/context/notification-context";
import { useLocation } from "wouter";

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return d.toLocaleDateString();
}

function NotifIcon({ type }: { type: AppNotification["type"] }) {
  if (type === "task_assigned" || type === "assignment") return <ClipboardList className="w-4 h-4 text-blue-400" />;
  if (type === "reminder")           return <AlarmClock    className="w-4 h-4 text-amber-400" />;
  if (type === "escalation")         return <AlertTriangle className="w-4 h-4 text-red-400" />;
  if (type === "message_received")   return <MessageSquare className="w-4 h-4 text-green-400" />;
  if (type === "birthday")           return <Cake          className="w-4 h-4 text-pink-400" />;
  if (type === "announcement")       return <Megaphone     className="w-4 h-4 text-violet-400" />;
  return <CalendarClock className="w-4 h-4 text-sky-400" />;
}

function typeBg(type: AppNotification["type"]) {
  if (type === "task_assigned" || type === "assignment") return "bg-blue-500/10";
  if (type === "reminder")         return "bg-amber-500/10";
  if (type === "escalation")       return "bg-red-500/10";
  if (type === "message_received") return "bg-green-500/10";
  if (type === "birthday")         return "bg-pink-500/10";
  if (type === "announcement")     return "bg-violet-500/10";
  return "bg-sky-500/10";
}

function roleColor(role: string) {
  if (role === "admin")    return "bg-red-500/15 text-red-400";
  if (role === "hr")       return "bg-violet-500/15 text-violet-400";
  if (role === "director") return "bg-amber-500/15 text-amber-400";
  return "bg-blue-500/15 text-blue-400";
}

function NotifMeta({ notif }: { notif: AppNotification }) {
  if (notif.type === "task_assigned" && notif.assignerName) {
    return (
      <span className={`inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-md capitalize ${roleColor(notif.assignerRole ?? "")}`}>
        {notif.assignerRole}
      </span>
    );
  }
  if (notif.type === "message_received" && notif.senderName) {
    return (
      <span className={`inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-md capitalize ${roleColor(notif.senderRole ?? "")}`}>
        {notif.senderRole}
      </span>
    );
  }
  return null;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [bellPulse, setBellPulse] = useState(false);
  const { notifications, unreadCount, markAllRead, markOneRead, clearAll } = useNotifications();
  const [, navigate] = useLocation();
  const panelRef = useRef<HTMLDivElement>(null);
  const prevUnreadRef = useRef(unreadCount);

  useEffect(() => {
    if (unreadCount > prevUnreadRef.current) {
      setBellPulse(true);
      const t = setTimeout(() => setBellPulse(false), 3200);
      prevUnreadRef.current = unreadCount;
      return () => clearTimeout(t);
    }
    prevUnreadRef.current = unreadCount;
  }, [unreadCount]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const handleOpen = () => {
    setOpen((v) => !v);
    if (!open && unreadCount > 0) markAllRead();
  };

  const handleNotifClick = (notif: AppNotification) => {
    setOpen(false);
    if (!notif.read) markOneRead(notif.id);
    navigate(notif.link);
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        data-testid="btn-notification-bell"
        onClick={handleOpen}
        className={`relative w-9 h-9 flex items-center justify-center rounded-full bg-secondary border border-border hover:bg-secondary/80 transition-colors ${bellPulse ? "pulse-glow" : ""}`}
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4 text-muted-foreground" />
        {unreadCount > 0 && (
          <motion.span
            key={unreadCount}
            initial={{ scale: 0.5 }}
            animate={{ scale: 1 }}
            data-testid="badge-notification-count"
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-[10px] font-bold text-primary-foreground flex items-center justify-center"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-11 w-80 max-w-[calc(100vw-1.5rem)] z-50 rounded-2xl border border-border/60 bg-background/95 backdrop-blur-md shadow-2xl shadow-black/30 overflow-hidden"
            data-testid="panel-notifications"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">Notifications</span>
                {unreadCount > 0 && (
                  <span className="text-[10px] font-bold bg-primary/15 text-primary px-1.5 py-0.5 rounded-full">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {notifications.length > 0 && (
                  <>
                    <button
                      onClick={markAllRead}
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
                      data-testid="btn-mark-all-read"
                      title="Mark all read"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={clearAll}
                      className="text-xs text-muted-foreground hover:text-destructive flex items-center gap-1 transition-colors"
                      data-testid="btn-clear-notifications"
                      title="Clear all"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-border/30">
              {notifications.length === 0 ? (
                <div className="py-10 flex flex-col items-center gap-2 text-muted-foreground" data-testid="text-no-notifications">
                  <Bell className="w-8 h-8 opacity-30" />
                  <p className="text-sm">No notifications yet</p>
                </div>
              ) : (
                notifications.map((notif) => (
                  <button
                    key={notif.id}
                    data-testid={`notif-item-${notif.id}`}
                    onClick={() => handleNotifClick(notif)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-secondary/40 transition-colors ${
                      !notif.read ? "bg-secondary/20" : ""
                    }`}
                  >
                    <div className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${typeBg(notif.type)}`}>
                      <NotifIcon type={notif.type} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs leading-snug ${notif.read ? "text-muted-foreground" : "text-foreground font-medium"}`}>
                        {notif.message}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-[11px] text-muted-foreground">{formatTime(notif.timestamp)}</p>
                        <NotifMeta notif={notif} />
                      </div>
                    </div>
                    {!notif.read && (
                      <span className="mt-1.5 w-2 h-2 rounded-full bg-primary shrink-0" />
                    )}
                  </button>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
