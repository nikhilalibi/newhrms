import { useState, useEffect, useRef, useCallback } from "react";
import { useMessages, useCreateMessage, useUnreadCounts, useMarkMessagesRead, type MessageWithUsers } from "@/hooks/use-messages";
import { useUsers } from "@/hooks/use-users";
import { useUser } from "@/hooks/use-auth";
import { useSocket, useChatSocket } from "@/hooks/use-socket";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import { motion, AnimatePresence } from "framer-motion";
import { format, formatDistanceToNow } from "date-fns";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Send, User as UserIcon, Megaphone, Users as UsersIcon,
  MessageSquare, Loader2, ChevronLeft,
} from "lucide-react";
import type { User } from "@shared/schema";

const TYPING_DEBOUNCE_MS = 1500;

// ── Message Tick (read receipts) ─────────────────────────────────────────────

function MessageTick({ status }: { status: string }) {
  if (status === "seen") {
    return (
      <span className="text-[11px] font-bold" style={{ color: "#60a5fa", letterSpacing: "-1px" }}>
        ✓✓
      </span>
    );
  }
  if (status === "delivered") {
    return (
      <span className="text-[11px] opacity-70" style={{ letterSpacing: "-1px" }}>
        ✓✓
      </span>
    );
  }
  return (
    <span className="text-[11px] opacity-70">
      ✓
    </span>
  );
}

export default function Messages() {
  const { data: currentUser } = useUser();
  const { data: users = [] } = useUsers();
  const { data: messages = [] } = useMessages();
  const { data: unreadCounts = {} } = useUnreadCounts();
  const { mutate: sendMessage, isPending } = useCreateMessage();
  const { mutate: markRead } = useMarkMessagesRead();
  const queryClient = useQueryClient();

  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [content, setContent] = useState("");
  const [isBroadcastMode, setIsBroadcastMode] = useState(false);
  const [selectedBroadcastUsers, setSelectedBroadcastUsers] = useState<number[]>([]);
  const [showMobileContacts, setShowMobileContacts] = useState(true);

  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingSentRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { isOnline, sendTyping, sendStopTyping } = useSocket(currentUser?.id);

  const refreshMessages = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: [api.messages.list.path] });
  }, [queryClient]);

  const refreshUnread = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["/api/messages/unread-counts"] });
  }, [queryClient]);

  const { isTyping } = useChatSocket(currentUser?.id, selectedUserId, refreshMessages, refreshUnread);

  // Auto-mark as read when a conversation is opened
  useEffect(() => {
    if (selectedUserId && currentUser) {
      markRead(selectedUserId);
    }
  }, [selectedUserId, currentUser, markRead]);

  // Also re-mark read when new messages arrive while this chat is open
  useEffect(() => {
    if (selectedUserId && currentUser && messages.length > 0) {
      const hasUnread = messages.some(
        m => m.senderId === selectedUserId && m.receiverId === currentUser.id && !m.isRead
      );
      if (hasUnread) markRead(selectedUserId);
    }
  }, [messages, selectedUserId, currentUser, markRead]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, selectedUserId]);

  if (!currentUser) return null;

  const contacts = users.filter(u => u.id !== currentUser.id);
  const selectedUser = contacts.find(u => u.id === selectedUserId);

  // Build last message preview per contact
  const lastMessageByContact = (contactId: number): MessageWithUsers | undefined => {
    const conv = messages.filter(m =>
      (m.senderId === currentUser.id && m.receiverId === contactId) ||
      (m.senderId === contactId && m.receiverId === currentUser.id)
    );
    if (conv.length === 0) return undefined;
    return conv.reduce((latest, m) =>
      new Date(m.timestamp || 0) > new Date(latest.timestamp || 0) ? m : latest
    );
  };

  // Sort contacts: unread first, then by last message time
  const sortedContacts = [...contacts].sort((a, b) => {
    const aUnread = unreadCounts[a.id] || 0;
    const bUnread = unreadCounts[b.id] || 0;
    if (aUnread !== bUnread) return bUnread - aUnread;
    const aLast = lastMessageByContact(a.id)?.timestamp;
    const bLast = lastMessageByContact(b.id)?.timestamp;
    if (!aLast && !bLast) return 0;
    if (!aLast) return 1;
    if (!bLast) return -1;
    return new Date(bLast).getTime() - new Date(aLast).getTime();
  });

  const chatMessages = messages.filter(m => {
    if (m.isBroadcast) {
      return m.senderId === currentUser.id && m.receiverId === selectedUserId;
    }
    return (m.senderId === currentUser.id && m.receiverId === selectedUserId) ||
           (m.senderId === selectedUserId && m.receiverId === currentUser.id);
  }).sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    // Stop typing indicator
    if (selectedUserId && isTypingSentRef.current) {
      sendStopTyping(selectedUserId);
      isTypingSentRef.current = false;
    }

    if (isBroadcastMode) {
      if (selectedBroadcastUsers.length === 0) return;
      selectedBroadcastUsers.forEach(uid => {
        sendMessage({ senderId: currentUser.id, receiverId: uid, content, isBroadcast: true });
      });
      setContent("");
      setIsBroadcastMode(false);
      setSelectedBroadcastUsers([]);
    } else if (selectedUserId) {
      sendMessage({ senderId: currentUser.id, receiverId: selectedUserId, content, isBroadcast: false }, {
        onSuccess: () => setContent("")
      });
    }
  };

  const handleContentChange = (val: string) => {
    setContent(val);
    if (!selectedUserId) return;

    if (!isTypingSentRef.current) {
      sendTyping(selectedUserId);
      isTypingSentRef.current = true;
    }

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (selectedUserId) sendStopTyping(selectedUserId);
      isTypingSentRef.current = false;
    }, TYPING_DEBOUNCE_MS);
  };

  const toggleUserSelection = (id: number) => {
    setSelectedBroadcastUsers(prev =>
      prev.includes(id) ? prev.filter(uid => uid !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    if (selectedBroadcastUsers.length === contacts.length) {
      setSelectedBroadcastUsers([]);
    } else {
      setSelectedBroadcastUsers(contacts.map(u => u.id));
    }
  };

  const totalUnread = Object.values(unreadCounts).reduce((s, c) => s + c, 0);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-[calc(100vh-8rem)] flex flex-col">
      <div className="mb-4 flex justify-between items-end shrink-0">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Messages</h1>
          <p className="text-muted-foreground mt-1">
            Communicate with your team.
            {totalUnread > 0 && (
              <span className="ml-2 text-xs font-medium text-primary">
                {totalUnread} unread
              </span>
            )}
          </p>
        </div>
        <Button
          variant={isBroadcastMode ? "default" : "outline"}
          onClick={() => {
            const next = !isBroadcastMode;
            setIsBroadcastMode(next);
            setSelectedUserId(null);
            if (next) setShowMobileContacts(false);
            else setShowMobileContacts(true);
          }}
          className="rounded-xl gap-2 text-xs sm:text-sm px-3 sm:px-4"
        >
          <Megaphone className="w-4 h-4" />
          {isBroadcastMode ? "Cancel Broadcast" : "Broadcast Message"}
        </Button>
      </div>

      <div className="flex-1 flex gap-4 overflow-hidden min-h-0">
        {/* ── Left Sidebar ── */}
        <div className={`glass-panel rounded-2xl flex flex-col overflow-hidden shrink-0 md:w-72 md:flex ${showMobileContacts ? 'flex w-full' : 'hidden md:flex'}`}>
          <div className="p-3 border-b border-border/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Contacts
          </div>
          <ScrollArea className="flex-1">
            <div className="p-2 space-y-0.5">
              {sortedContacts.map(user => {
                const unread = unreadCounts[user.id] || 0;
                const lastMsg = lastMessageByContact(user.id);
                const online = isOnline(user.id);
                const isSelected = !isBroadcastMode && selectedUserId === user.id;
                const isChecked = isBroadcastMode && selectedBroadcastUsers.includes(user.id);

                return (
                  <button
                    key={user.id}
                    onClick={() => {
                      if (isBroadcastMode) {
                        toggleUserSelection(user.id);
                      } else {
                        setSelectedUserId(user.id);
                        setShowMobileContacts(false);
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl transition-all text-left ${
                      isSelected
                        ? "bg-primary/20 text-primary"
                        : isChecked
                          ? "bg-primary/10 border border-primary/20"
                          : unread > 0 && !isBroadcastMode
                            ? "bg-primary/5 hover:bg-primary/10"
                            : "hover:bg-secondary text-foreground"
                    }`}
                  >
                    {isBroadcastMode ? (
                      <Checkbox checked={isChecked} onCheckedChange={() => {}} className="shrink-0" />
                    ) : (
                      <div className="relative shrink-0">
                        <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center text-sm font-semibold">
                          {user.name.charAt(0)}
                        </div>
                        {online && (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-background" />
                        )}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <p className={`text-sm truncate ${unread > 0 ? "font-bold" : "font-medium"}`}>
                          {user.name}
                        </p>
                        {lastMsg?.timestamp && (
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {formatDistanceToNow(new Date(lastMsg.timestamp), { addSuffix: false })}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <p className={`text-xs truncate ${unread > 0 ? "text-foreground" : "text-muted-foreground"}`}>
                          {lastMsg
                            ? lastMsg.senderId === currentUser.id
                              ? `You: ${lastMsg.content}`
                              : lastMsg.content
                            : <span className="opacity-50">{online ? "Online" : "Offline"}</span>}
                        </p>
                        {unread > 0 ? (
                          <Badge className="h-4 min-w-4 px-1 text-[10px] bg-primary text-primary-foreground shrink-0">
                            {unread}
                          </Badge>
                        ) : lastMsg && lastMsg.senderId === currentUser.id && (
                          <span className="shrink-0">
                            <MessageTick status={lastMsg.messageStatus ?? (lastMsg.isRead ? "seen" : "sent")} />
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        </div>

        {/* ── Chat Area ── */}
        <div className={`flex-1 glass-panel rounded-2xl flex flex-col overflow-hidden relative ${!showMobileContacts ? 'flex' : 'hidden md:flex'}`}>
          {isBroadcastMode ? (
            <BroadcastPanel
              contacts={contacts}
              selectedBroadcastUsers={selectedBroadcastUsers}
              onSelectAll={selectAll}
              content={content}
              onContentChange={val => setContent(val)}
              onSend={handleSend}
              isPending={isPending}
            />
          ) : !selectedUserId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-3">
              <MessageSquare className="w-14 h-14 opacity-15" />
              <p className="text-sm">Select a contact to start chatting</p>
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="p-3 border-b border-border/50 bg-secondary/30 backdrop-blur flex items-center gap-3 shrink-0">
                <button
                  onClick={() => { setShowMobileContacts(true); setSelectedUserId(null); }}
                  className="md:hidden p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors shrink-0"
                  aria-label="Back to contacts"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="relative">
                  <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">
                    {selectedUser?.name.charAt(0)}
                  </div>
                  {isOnline(selectedUserId) && (
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-background" />
                  )}
                </div>
                <div>
                  <h3 className="font-semibold text-sm">{selectedUser?.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {isTyping
                      ? <span className="text-primary animate-pulse">typing...</span>
                      : isOnline(selectedUserId)
                        ? <span className="text-green-500">Online</span>
                        : <span>Offline</span>
                    }
                  </p>
                </div>
              </div>

              {/* Messages */}
              <ScrollArea className="flex-1 p-4">
                <div className="space-y-3">
                  {chatMessages.length === 0 ? (
                    <p className="text-center text-muted-foreground text-sm py-10">
                      No messages yet. Say hello!
                    </p>
                  ) : (
                    chatMessages.map(msg => {
                      const isMe = msg.senderId === currentUser.id;
                      return (
                        <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[70%] rounded-2xl px-4 py-2 text-sm shadow-sm ${
                            isMe
                              ? "bg-primary text-primary-foreground rounded-br-sm"
                              : "bg-secondary text-foreground rounded-bl-sm"
                          }`}>
                            {msg.isBroadcast && (
                              <div className="flex items-center gap-1 mb-1 text-[10px] uppercase tracking-wider font-bold opacity-70">
                                <Megaphone className="w-2 h-2" /> Broadcast
                              </div>
                            )}
                            <p className="break-words">{msg.content}</p>
                            <div className={`flex items-center justify-end gap-1 mt-1 ${isMe ? "text-primary-foreground/60" : "text-muted-foreground"}`}>
                              <span className="text-[10px]">
                                {msg.timestamp ? format(new Date(msg.timestamp), "h:mm a") : ""}
                              </span>
                              {isMe && (
                                <MessageTick status={msg.messageStatus ?? (msg.isRead ? "seen" : "sent")} />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* "Seen" label below the last sent message if it was seen */}
                  {(() => {
                    const lastSent = [...chatMessages].reverse().find(m => m.senderId === currentUser.id);
                    if (lastSent && (lastSent.messageStatus === "seen" || (lastSent.messageStatus == null && lastSent.isRead))) {
                      return (
                        <div className="flex justify-end pr-1">
                          <span className="text-[10px] text-blue-400 font-medium">Seen</span>
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* Typing indicator bubble */}
                  <AnimatePresence>
                    {isTyping && (
                      <motion.div
                        key="typing"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        className="flex justify-start"
                      >
                        <div className="bg-secondary rounded-2xl rounded-bl-sm px-4 py-2.5 flex gap-1 items-center">
                          {[0, 1, 2].map(i => (
                            <span
                              key={i}
                              className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                              style={{ animationDelay: `${i * 0.15}s` }}
                            />
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div ref={messagesEndRef} />
                </div>
              </ScrollArea>

              {/* Input */}
              <div className="p-3 shrink-0 bg-background/50 border-t border-border/50">
                <form onSubmit={handleSend} className="flex gap-2">
                  <Input
                    value={content}
                    onChange={e => handleContentChange(e.target.value)}
                    placeholder={`Message ${selectedUser?.name}...`}
                    className="flex-1 bg-secondary border-none rounded-xl"
                    onBlur={() => {
                      if (selectedUserId && isTypingSentRef.current) {
                        sendStopTyping(selectedUserId);
                        isTypingSentRef.current = false;
                      }
                    }}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!content.trim() || isPending}
                    className="rounded-xl shrink-0 bg-primary hover:bg-primary/90"
                  >
                    {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </Button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ── Broadcast Panel ──────────────────────────────────────────────────────────

function BroadcastPanel({
  contacts, selectedBroadcastUsers, onSelectAll,
  content, onContentChange, onSend, isPending,
}: {
  contacts: User[];
  selectedBroadcastUsers: number[];
  onSelectAll: () => void;
  content: string;
  onContentChange: (v: string) => void;
  onSend: (e: React.FormEvent) => void;
  isPending: boolean;
}) {
  return (
    <div className="flex-1 flex flex-col">
      <div className="p-3 border-b border-border/50 bg-primary/5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-primary" />
          <h3 className="font-semibold text-primary">Broadcast Mode</h3>
        </div>
        <Button variant="ghost" size="sm" onClick={onSelectAll} className="text-xs h-7">
          {selectedBroadcastUsers.length === contacts.length ? "Deselect All" : "Select All"}
        </Button>
      </div>
      <div className="flex-1 p-8 text-center flex flex-col items-center justify-center space-y-4">
        <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
          <UsersIcon className="w-10 h-10 text-primary" />
        </div>
        <h2 className="text-xl font-bold">New Broadcast</h2>
        <p className="text-muted-foreground max-w-xs">
          {selectedBroadcastUsers.length} users selected. Type your message below to send to everyone.
        </p>
      </div>
      <div className="p-3 shrink-0 bg-background/50 border-t border-border/50">
        <form onSubmit={onSend} className="flex gap-2">
          <Input
            value={content}
            onChange={e => onContentChange(e.target.value)}
            placeholder="Type broadcast message..."
            className="flex-1 bg-secondary border-none rounded-xl h-11"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!content.trim() || selectedBroadcastUsers.length === 0 || isPending}
            className="rounded-xl h-11 w-11 shrink-0 bg-primary hover:bg-primary/90"
          >
            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </form>
      </div>
    </div>
  );
}
