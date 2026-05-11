import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import {
  Heart, MessageCircle, Pin, PinOff, Paperclip, FileText, FileImage,
  Send, Loader2, Megaphone, ChevronDown, ChevronUp, X, Reply
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Announcement {
  id: number;
  userId: number;
  content: string;
  attachmentUrl: string | null;
  isPinned: boolean;
  createdAt: string;
  userName: string;
  userRole: string;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
}

interface Comment {
  id: number;
  announcementId: number;
  userId: number;
  parentCommentId: number | null;
  content: string;
  createdAt: string;
  userName: string;
  userRole: string;
  replies?: Comment[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return format(new Date(iso), "MMM d");
}

function roleColor(role: string) {
  if (role === "admin") return "bg-red-500/15 text-red-400";
  if (role === "hr") return "bg-violet-500/15 text-violet-400";
  if (role === "director") return "bg-amber-500/15 text-amber-400";
  return "bg-blue-500/15 text-blue-400";
}

function AttachmentPreview({ url }: { url: string }) {
  const ext = url.split(".").pop()?.toLowerCase() ?? "";
  const isImage = ["jpg", "jpeg", "png", "gif", "webp"].includes(ext);
  if (isImage) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block mt-3">
        <img
          src={url}
          alt="attachment"
          className="max-h-64 rounded-xl object-cover border border-border/40 hover:opacity-90 transition-opacity"
        />
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 mt-3 px-3 py-2 rounded-xl bg-secondary/60 border border-border/40 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
      data-testid="link-announcement-attachment"
    >
      <FileText className="w-4 h-4 shrink-0" />
      <span className="truncate max-w-[200px]">{ext.toUpperCase()} file</span>
    </a>
  );
}

// ─── Comment Component ────────────────────────────────────────────────────────
function CommentItem({
  comment, announcementId, currentUserId, onReplyPosted, depth = 0
}: {
  comment: Comment;
  announcementId: number;
  currentUserId: number;
  onReplyPosted: () => void;
  depth?: number;
}) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [isPosting, setIsPosting] = useState(false);
  const { toast } = useToast();

  const postReply = async () => {
    if (!replyText.trim()) return;
    setIsPosting(true);
    try {
      await apiRequest("POST", `/api/announcements/${announcementId}/comment`, {
        userId: currentUserId,
        content: replyText.trim(),
        parentCommentId: comment.id,
      });
      setReplyText("");
      setReplyOpen(false);
      onReplyPosted();
    } catch {
      toast({ variant: "destructive", title: "Failed to post reply" });
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <div className={`${depth > 0 ? "ml-6 border-l-2 border-border/30 pl-3" : ""}`}>
      <div className="flex gap-2.5 py-2">
        <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-[11px] font-bold text-primary shrink-0 mt-0.5">
          {comment.userName.charAt(0)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold">{comment.userName}</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium capitalize ${roleColor(comment.userRole)}`}>
              {comment.userRole}
            </span>
            <span className="text-[11px] text-muted-foreground">{timeAgo(comment.createdAt)}</span>
          </div>
          <p className="text-xs text-foreground/85 mt-1 leading-relaxed">{comment.content}</p>
          {depth === 0 && (
            <button
              onClick={() => setReplyOpen(v => !v)}
              className="flex items-center gap-1 mt-1 text-[11px] text-muted-foreground hover:text-primary transition-colors"
              data-testid={`btn-reply-${comment.id}`}
            >
              <Reply className="w-3 h-3" /> Reply
            </button>
          )}
          {replyOpen && (
            <div className="flex gap-2 mt-2">
              <Textarea
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                placeholder="Write a reply..."
                className="text-xs bg-secondary/40 border-border/50 rounded-xl resize-none min-h-[60px]"
                data-testid={`input-reply-${comment.id}`}
              />
              <Button
                size="icon"
                className="shrink-0 self-end h-8 w-8 rounded-xl"
                onClick={postReply}
                disabled={isPosting || !replyText.trim()}
                data-testid={`btn-submit-reply-${comment.id}`}
              >
                {isPosting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </Button>
            </div>
          )}
        </div>
      </div>
      {comment.replies?.map(r => (
        <CommentItem
          key={r.id}
          comment={r}
          announcementId={announcementId}
          currentUserId={currentUserId}
          onReplyPosted={onReplyPosted}
          depth={depth + 1}
        />
      ))}
    </div>
  );
}

// ─── Announcement Card ────────────────────────────────────────────────────────
function AnnouncementCard({
  ann, currentUser, onUpdate
}: {
  ann: Announcement;
  currentUser: { id: number; role: string };
  onUpdate: () => void;
}) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [isPostingComment, setIsPostingComment] = useState(false);
  const { toast } = useToast();

  const loadComments = async () => {
    setLoadingComments(true);
    try {
      const res = await fetch(`/api/announcements/${ann.id}/comments`, { credentials: "include" });
      const data = await res.json();
      setComments(data);
    } catch {
      toast({ variant: "destructive", title: "Failed to load comments" });
    } finally {
      setLoadingComments(false);
    }
  };

  const toggleComments = () => {
    if (!commentsOpen) loadComments();
    setCommentsOpen(v => !v);
  };

  const postComment = async () => {
    if (!commentText.trim()) return;
    setIsPostingComment(true);
    try {
      await apiRequest("POST", `/api/announcements/${ann.id}/comment`, {
        userId: currentUser.id,
        content: commentText.trim(),
        parentCommentId: null,
      });
      setCommentText("");
      loadComments();
      onUpdate();
    } catch {
      toast({ variant: "destructive", title: "Failed to post comment" });
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleLike = async () => {
    try {
      await apiRequest("POST", `/api/announcements/${ann.id}/like`, {});
      onUpdate();
    } catch {
      toast({ variant: "destructive", title: "Failed to update like" });
    }
  };

  const handlePin = async () => {
    try {
      await apiRequest("PATCH", `/api/announcements/${ann.id}/pin`, {});
      onUpdate();
    } catch {
      toast({ variant: "destructive", title: "Failed to update pin" });
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`glass-panel rounded-2xl p-5 border ${ann.isPinned ? "border-primary/30 bg-primary/5" : "border-border/40"}`}
      data-testid={`card-announcement-${ann.id}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center font-bold text-sm text-primary shrink-0">
            {ann.userName.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm">{ann.userName}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium capitalize ${roleColor(ann.userRole)}`}>
                {ann.userRole}
              </span>
              {ann.isPinned && (
                <span className="flex items-center gap-1 text-[10px] text-primary font-semibold" data-testid={`badge-pinned-${ann.id}`}>
                  <Pin className="w-3 h-3" /> Pinned
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{timeAgo(ann.createdAt)}</p>
          </div>
        </div>
        {currentUser.role === "admin" && (
          <button
            onClick={handlePin}
            className="text-muted-foreground hover:text-primary transition-colors shrink-0"
            title={ann.isPinned ? "Unpin" : "Pin"}
            data-testid={`btn-pin-${ann.id}`}
          >
            {ann.isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Content */}
      <p className="mt-3 text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap">{ann.content}</p>

      {/* Attachment */}
      {ann.attachmentUrl && <AttachmentPreview url={ann.attachmentUrl} />}

      {/* Actions */}
      <div className="flex items-center gap-4 mt-4 pt-3 border-t border-border/30">
        <button
          onClick={handleLike}
          className={`flex items-center gap-1.5 text-xs transition-colors ${ann.isLiked ? "text-red-500" : "text-muted-foreground hover:text-red-400"}`}
          data-testid={`btn-like-${ann.id}`}
        >
          <Heart className={`w-4 h-4 ${ann.isLiked ? "fill-red-500" : ""}`} />
          <span>{ann.likeCount}</span>
        </button>
        <button
          onClick={toggleComments}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors"
          data-testid={`btn-comments-${ann.id}`}
        >
          <MessageCircle className="w-4 h-4" />
          <span>{ann.commentCount} {ann.commentCount === 1 ? "comment" : "comments"}</span>
          {commentsOpen ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
        </button>
      </div>

      {/* Comments section */}
      <AnimatePresence>
        {commentsOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 pt-3 border-t border-border/30">
              {/* New comment input */}
              <div className="flex gap-2 mb-3">
                <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-[11px] font-bold text-primary shrink-0 mt-0.5">
                  {currentUser.id}
                </div>
                <div className="flex-1 flex gap-2">
                  <Textarea
                    value={commentText}
                    onChange={e => setCommentText(e.target.value)}
                    placeholder="Write a comment..."
                    className="text-xs bg-secondary/40 border-border/50 rounded-xl resize-none min-h-[60px]"
                    data-testid={`input-comment-${ann.id}`}
                  />
                  <Button
                    size="icon"
                    className="shrink-0 self-end h-8 w-8 rounded-xl"
                    onClick={postComment}
                    disabled={isPostingComment || !commentText.trim()}
                    data-testid={`btn-post-comment-${ann.id}`}
                  >
                    {isPostingComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  </Button>
                </div>
              </div>

              {/* Comments list */}
              {loadingComments ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : comments.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">No comments yet. Be the first!</p>
              ) : (
                <div className="divide-y divide-border/20">
                  {comments.map(c => (
                    <CommentItem
                      key={c.id}
                      comment={c}
                      announcementId={ann.id}
                      currentUserId={currentUser.id}
                      onReplyPosted={() => { loadComments(); onUpdate(); }}
                    />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function Announcements() {
  const { data: user } = useUser();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [postText, setPostText] = useState("");
  const [attachFile, setAttachFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: announcements = [], isLoading } = useQuery<Announcement[]>({
    queryKey: ["/api/announcements"],
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["/api/announcements"] });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    if (!f) { setAttachFile(null); return; }
    const allowed = ["image/jpeg","image/jpg","image/png","image/gif","image/webp","application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/msword"];
    if (!allowed.includes(f.type)) {
      toast({ variant: "destructive", title: "Invalid file type", description: "Only images, PDF, and DOCX are allowed." });
      e.target.value = ""; return;
    }
    if (f.size > 10 * 1024 * 1024) {
      toast({ variant: "destructive", title: "File too large", description: "Max 10 MB." });
      e.target.value = ""; return;
    }
    setAttachFile(f);
  };

  const handlePost = async () => {
    if (!postText.trim() || !user) return;
    setIsPosting(true);
    try {
      let attachmentUrl: string | undefined;
      if (attachFile) {
        setIsUploading(true);
        const fd = new FormData();
        fd.append("file", attachFile);
        const res = await fetch("/api/announcements/upload", { method: "POST", body: fd, credentials: "include" });
        if (!res.ok) throw new Error("Upload failed");
        const data = await res.json();
        attachmentUrl = data.url;
        setIsUploading(false);
      }
      await apiRequest("POST", "/api/announcements", {
        userId: user.id,
        content: postText.trim(),
        attachmentUrl: attachmentUrl ?? null,
        isPinned: false,
      });
      setPostText("");
      setAttachFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      refresh();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Post failed", description: err.message });
    } finally {
      setIsPosting(false);
      setIsUploading(false);
    }
  };

  if (!user) return null;

  const isBusy = isPosting || isUploading;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-display font-bold text-gradient flex items-center gap-3">
          <Megaphone className="w-8 h-8 text-primary" /> Announcements
        </h1>
        <p className="text-muted-foreground mt-1">Share updates with the entire team.</p>
      </div>

      {/* Post Box */}
      <div className="glass-panel rounded-2xl p-5 border border-border/40">
        <Textarea
          value={postText}
          onChange={e => setPostText(e.target.value)}
          placeholder="Share something with the team..."
          className="bg-secondary/40 border-border/50 rounded-xl resize-none min-h-[100px] focus:ring-primary/20"
          data-testid="input-announcement-content"
        />

        {/* File picker */}
        {attachFile ? (
          <div className="flex items-center gap-2 mt-3 px-3 py-2 rounded-xl bg-primary/5 border border-primary/20">
            <Paperclip className="w-4 h-4 text-primary shrink-0" />
            <span className="text-xs text-foreground font-medium truncate flex-1">{attachFile.name}</span>
            <span className="text-xs text-muted-foreground shrink-0">{(attachFile.size / 1024).toFixed(0)} KB</span>
            <button onClick={() => { setAttachFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
              className="text-muted-foreground hover:text-destructive transition-colors" data-testid="btn-clear-ann-file">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        <div className="flex items-center justify-between mt-3">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors"
            data-testid="btn-attach-ann-file"
          >
            <Paperclip className="w-4 h-4" /> Attach file
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.docx,.doc"
            onChange={handleFileChange}
            data-testid="input-ann-file"
          />
          <Button
            onClick={handlePost}
            disabled={isBusy || !postText.trim()}
            className="rounded-xl px-6 font-semibold"
            data-testid="btn-post-announcement"
          >
            {isUploading ? (
              <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Uploading...</>
            ) : isPosting ? (
              <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Posting...</>
            ) : (
              <><Send className="w-4 h-4 mr-2" /> Post</>
            )}
          </Button>
        </div>
      </div>

      {/* Feed */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : announcements.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Megaphone className="w-12 h-12 mx-auto mb-3 opacity-20" />
          <p>No announcements yet. Be the first to post!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {announcements.map(ann => (
            <AnnouncementCard
              key={ann.id}
              ann={ann}
              currentUser={{ id: user.id, role: user.role }}
              onUpdate={refresh}
            />
          ))}
        </div>
      )}
    </motion.div>
  );
}
