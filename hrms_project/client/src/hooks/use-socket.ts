import { useEffect, useState, useCallback } from "react";
import { io, Socket } from "socket.io-client";

export interface AppNotification {
  id: string | number;
  type:
    | "task_assigned" | "task_updated" | "task_deleted"
    | "assignment"   // persisted: new task assigned (from scheduler)
    | "reminder"     // persisted: 2-day reminder
    | "escalation"   // persisted: overdue escalation
    | "message_received"
    | "leave_status_changed" | "leave_adjusted"
    | "birthday"
    | "announcement";
  message: string;
  timestamp: string;
  link: string;
  read: boolean;
  // Task notification fields
  taskId?: number;
  taskTitle?: string;
  // Message fields
  senderName?: string;
  senderRole?: string;
  // Task assignment fields
  assignerName?: string;
  assignerRole?: string;
  // Birthday
  birthdayUserName?: string;
  userName?: string;
}

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      path: "/socket.io",
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
    });
  }
  return socketInstance;
}

// ─── Online-presence + typing helpers ────────────────────────────────────────
// NOTE: join / notification listener now live in NotificationProvider (global).
// This hook is kept lean for components that only need isOnline / typing.

export function useSocket(userId: number | undefined) {
  const [onlineUsers, setOnlineUsers] = useState<number[]>([]);

  useEffect(() => {
    if (!userId) return;

    const socket = getSocket();
    const handleOnlineUsers = (ids: number[]) => setOnlineUsers(ids);
    socket.on("online_users", handleOnlineUsers);

    return () => {
      socket.off("online_users", handleOnlineUsers);
    };
  }, [userId]);

  const sendTyping = useCallback((receiverId: number) => {
    getSocket().emit("typing", { receiverId });
  }, []);

  const sendStopTyping = useCallback((receiverId: number) => {
    getSocket().emit("stop_typing", { receiverId });
  }, []);

  const isOnline = useCallback((id: number) => onlineUsers.includes(id), [onlineUsers]);

  return { onlineUsers, isOnline, sendTyping, sendStopTyping };
}

// ─── Chat-specific socket events (typing + new messages) ─────────────────────
export function useChatSocket(
  currentUserId: number | undefined,
  selectedUserId: number | null,
  onNewMessage: () => void,
  onUnreadCountsChange: () => void,
  onMessageSeen?: () => void,
) {
  const [typingFrom, setTypingFrom] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!currentUserId) return;

    const socket = getSocket();

    const handleTyping = ({ senderId }: { senderId: number }) => {
      setTypingFrom(prev => new Set([...prev, senderId]));
    };

    const handleStopTyping = ({ senderId }: { senderId: number }) => {
      setTypingFrom(prev => {
        const next = new Set(prev);
        next.delete(senderId);
        return next;
      });
    };

    const handleNewMessage = () => {
      onNewMessage();
      onUnreadCountsChange();
    };

    const handleMessageSeen = () => {
      onNewMessage();
      if (onMessageSeen) onMessageSeen();
    };

    socket.on("typing",       handleTyping);
    socket.on("stop_typing",  handleStopTyping);
    socket.on("new_message",  handleNewMessage);
    socket.on("message_seen", handleMessageSeen);

    return () => {
      socket.off("typing",       handleTyping);
      socket.off("stop_typing",  handleStopTyping);
      socket.off("new_message",  handleNewMessage);
      socket.off("message_seen", handleMessageSeen);
    };
  }, [currentUserId, onNewMessage, onUnreadCountsChange, onMessageSeen]);

  const isTyping = selectedUserId !== null && typingFrom.has(selectedUserId);

  return { isTyping };
}
