import { useNotifications } from "@/context/notification-context";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Bell, CheckCheck, ClipboardList, AlarmClock, AlertTriangle,
  MessageSquare, CalendarClock, Cake, Megaphone
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { AppNotification } from "@/hooks/use-socket";

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function NotifIcon({ type }: { type: AppNotification["type"] }) {
  const cls = "w-5 h-5";
  if (type === "task_assigned" || type === "assignment") return <ClipboardList className={`${cls} text-blue-400`} />;
  if (type === "reminder")         return <AlarmClock    className={`${cls} text-amber-400`} />;
  if (type === "escalation")       return <AlertTriangle className={`${cls} text-red-400`} />;
  if (type === "message_received") return <MessageSquare className={`${cls} text-green-400`} />;
  if (type === "birthday")         return <Cake          className={`${cls} text-pink-400`} />;
  if (type === "announcement")     return <Megaphone     className={`${cls} text-violet-400`} />;
  return <CalendarClock className={`${cls} text-sky-400`} />;
}

function typeBg(type: AppNotification["type"]) {
  if (type === "task_assigned" || type === "assignment") return "bg-blue-500/10 border-blue-500/20";
  if (type === "reminder")         return "bg-amber-500/10 border-amber-500/20";
  if (type === "escalation")       return "bg-red-500/10 border-red-500/20";
  if (type === "message_received") return "bg-green-500/10 border-green-500/20";
  if (type === "birthday")         return "bg-pink-500/10 border-pink-500/20";
  if (type === "announcement")     return "bg-violet-500/10 border-violet-500/20";
  return "bg-sky-500/10 border-sky-500/20";
}

function typeLabel(type: AppNotification["type"]) {
  if (type === "assignment")       return "New Task";
  if (type === "task_assigned")    return "Task Assigned";
  if (type === "task_updated")     return "Task Updated";
  if (type === "task_deleted")     return "Task Deleted";
  if (type === "reminder")         return "Reminder";
  if (type === "escalation")       return "Escalation";
  if (type === "message_received") return "Message";
  if (type === "birthday")         return "Birthday";
  if (type === "announcement")     return "Announcement";
  if (type === "leave_status_changed") return "Leave";
  return "Notification";
}

function typeLabelColor(type: AppNotification["type"]) {
  if (type === "assignment" || type === "task_assigned") return "bg-blue-500/15 text-blue-400";
  if (type === "reminder")         return "bg-amber-500/15 text-amber-400";
  if (type === "escalation")       return "bg-red-500/15 text-red-400";
  if (type === "message_received") return "bg-green-500/15 text-green-400";
  if (type === "birthday")         return "bg-pink-500/15 text-pink-400";
  if (type === "announcement")     return "bg-violet-500/15 text-violet-400";
  return "bg-sky-500/15 text-sky-400";
}

export default function NotificationsPage() {
  const { notifications, unreadCount, markAllRead, markOneRead, clearAll } = useNotifications();
  const [, navigate] = useLocation();

  const handleClick = (notif: AppNotification) => {
    if (!notif.read) markOneRead(notif.id);
    navigate(notif.link);
  };

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? "s" : ""}` : "All caught up"}
          </p>
        </div>
        {notifications.length > 0 && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={markAllRead} className="gap-2">
              <CheckCheck className="w-4 h-4" />
              Mark all read
            </Button>
            <Button variant="ghost" size="sm" onClick={clearAll} className="text-muted-foreground hover:text-destructive">
              Clear all
            </Button>
          </div>
        )}
      </div>

      {notifications.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-4 py-24 text-muted-foreground"
        >
          <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
            <Bell className="w-8 h-8 opacity-40" />
          </div>
          <div className="text-center">
            <p className="font-medium">No notifications yet</p>
            <p className="text-sm">Notifications about tasks, messages, and more will appear here.</p>
          </div>
        </motion.div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {notifications.map((notif, i) => (
              <motion.button
                key={notif.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ delay: i * 0.02 }}
                onClick={() => handleClick(notif)}
                className={`w-full text-left p-4 rounded-xl border transition-all duration-150
                  ${!notif.read
                    ? "bg-secondary/30 border-border/60 hover:bg-secondary/50"
                    : "bg-card/40 border-transparent hover:border-border/40 hover:bg-secondary/20"
                  }`}
              >
                <div className="flex items-start gap-4">
                  {/* Icon */}
                  <div className={`p-2 rounded-lg border shrink-0 ${typeBg(notif.type)}`}>
                    <NotifIcon type={notif.type} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${typeLabelColor(notif.type)}`}>
                        {typeLabel(notif.type)}
                      </span>
                      {notif.taskTitle && (
                        <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {notif.taskTitle}
                        </span>
                      )}
                      {!notif.read && (
                        <span className="ml-auto shrink-0 w-2 h-2 rounded-full bg-primary" />
                      )}
                    </div>
                    <p className={`text-sm leading-snug ${notif.read ? "text-muted-foreground" : "text-foreground font-medium"}`}>
                      {notif.message}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1.5">
                      {formatTime(notif.timestamp)}
                    </p>
                  </div>
                </div>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
