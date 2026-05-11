import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import { getSocket } from "@/hooks/use-socket";
import type { AppNotification } from "@/hooks/use-socket";
import { useUser } from "@/hooks/use-auth";

// ─── API helpers ──────────────────────────────────────────────────────────────

async function fetchPersistedNotifications(): Promise<AppNotification[]> {
  try {
    const res = await fetch("/api/task-notifications?limit=50");
    if (!res.ok) return [];
    const rows = await res.json();
    return rows.map((r: any) => ({
      id: r.id,
      type: r.type as AppNotification["type"],
      message: r.message,
      timestamp: r.sentAt,
      link: "/tasks",
      read: r.isRead,
      taskId: r.taskId,
      taskTitle: r.taskTitle,
    }));
  } catch {
    return [];
  }
}

async function markAllReadOnServer(): Promise<void> {
  try {
    await fetch("/api/task-notifications/read-all", { method: "PATCH" });
  } catch { /* best effort */ }
}

async function markOneReadOnServer(id: string | number): Promise<void> {
  if (typeof id === "number") {
    try {
      await fetch(`/api/task-notifications/${id}/read`, { method: "PATCH" });
    } catch { /* best effort */ }
  }
}

let soundEnabled = false;
function enableSound() { soundEnabled = true; }
if (typeof window !== "undefined") {
  window.addEventListener("click",      enableSound, { once: true, passive: true });
  window.addEventListener("keydown",    enableSound, { once: true, passive: true });
  window.addEventListener("touchstart", enableSound, { once: true, passive: true });
}

function playNotificationSound() {
  if (!soundEnabled) return;
  setTimeout(() => {
    try {
      const audio = new Audio("/sounds/notify.mp3");
      audio.volume = 0.5;
      audio.play().catch(() => {});
    } catch { /* audio not supported */ }
  }, 150);
}

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  markAllRead: () => void;
  markOneRead: (id: string | number) => void;
  clearAll: () => void;
}

const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  markAllRead: () => {},
  markOneRead: () => {},
  clearAll: () => {},
});

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { data: user } = useUser();
  const userId = user?.id;
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const joinedRef = useRef(false);
  const loadedRef = useRef<number | null>(null);

  // ── Load persisted task notifications from DB on login ────────────────────
  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      joinedRef.current = false;
      loadedRef.current = null;
      return;
    }
    if (loadedRef.current === userId) return;
    loadedRef.current = userId;

    fetchPersistedNotifications().then((persisted) => {
      setNotifications((prev) => {
        const existingIds = new Set(persisted.map((n) => n.id));
        const freshSocketOnes = prev.filter((n) => !existingIds.has(n.id));
        return [...freshSocketOnes, ...persisted].slice(0, 100);
      });
    });
  }, [userId]);

  // ── Real-time socket connection ───────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;

    const socket = getSocket();

    const join = () => {
      socket.emit("join", userId);
      joinedRef.current = true;
    };

    if (socket.connected) join();
    socket.on("connect", join);

    const handleNotif = (notif: AppNotification) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === notif.id)) return prev;
        return [{ ...notif, read: false }, ...prev].slice(0, 100);
      });
      playNotificationSound();
    };

    socket.on("notification", handleNotif);

    return () => {
      socket.off("connect", join);
      socket.off("notification", handleNotif);
    };
  }, [userId]);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    markAllReadOnServer();
  }, []);

  const markOneRead = useCallback((id: string | number) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
    markOneReadOnServer(id);
  }, []);

  const clearAll = useCallback(() => setNotifications([]), []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationContext.Provider value={{ notifications, unreadCount, markAllRead, markOneRead, clearAll }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
