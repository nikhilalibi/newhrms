import { useState, useRef } from "react";
import {
  useTasks, useCreateTask, useUpdateTask, useDeleteTask, useTaskAssignees,
  useTaskRemarks, useCreateRemark,
} from "@/hooks/use-tasks";
import { useUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import { format, isValid } from "date-fns";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Plus, Loader2, CheckCircle2, Clock, PlayCircle, Calendar, Trash2,
  AlertCircle, CheckSquare, Paperclip, FileText, FileImage, FileSpreadsheet, X,
  Eye, ChevronDown, ChevronUp, Send, Pencil, ArrowRight, MessageSquare,
} from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { Task, User } from "@shared/schema";

const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
];

type TaskWithUsers = Task & { assigner: User; assignee: User };

/* ── helpers ─────────────────────────────────────────────────────────────── */

function AttachmentIcon({ name }: { name: string }) {
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return <FileImage className="w-3.5 h-3.5" />;
  if (ext === 'pdf') return <FileText className="w-3.5 h-3.5" />;
  if (['xlsx', 'xls'].includes(ext)) return <FileSpreadsheet className="w-3.5 h-3.5" />;
  return <Paperclip className="w-3.5 h-3.5" />;
}

function AttachmentChip({ url }: { url: string }) {
  const filename = decodeURIComponent(url.split('/').pop() ?? 'attachment');
  const ext = (filename.split('.').pop() ?? '').toLowerCase();
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={e => e.stopPropagation()}
      className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors max-w-[140px] truncate"
      title={isImage ? 'View image' : 'Download file'}
    >
      <AttachmentIcon name={filename} />
      <span className="truncate">{isImage ? 'Image' : ext.toUpperCase() || 'File'}</span>
    </a>
  );
}

function safeFormatDate(raw: Date | string | null | undefined): string {
  if (!raw) return 'No date';
  try {
    const d = raw instanceof Date ? raw : new Date(raw);
    return isValid(d) ? format(d, 'MMM d, h:mm a') : 'Invalid date';
  } catch {
    return 'Invalid date';
  }
}

function safeFormatDateInput(raw: Date | string | null | undefined): { date: string; time: string } {
  if (!raw) return { date: '', time: '' };
  try {
    const d = raw instanceof Date ? raw : new Date(raw);
    if (!isValid(d)) return { date: '', time: '' };
    return {
      date: format(d, 'yyyy-MM-dd'),
      time: format(d, 'HH:mm'),
    };
  } catch {
    return { date: '', time: '' };
  }
}

function isPastDue(raw: Date | string | null | undefined, status: string): boolean {
  if (!raw || status === 'completed') return false;
  try {
    const d = raw instanceof Date ? raw : new Date(raw);
    return isValid(d) && d < new Date();
  } catch {
    return false;
  }
}

function RoleBadge({ role }: { role: string }) {
  const colours: Record<string, string> = {
    admin: 'bg-purple-500/20 text-purple-400',
    hr: 'bg-pink-500/20 text-pink-400',
    director: 'bg-amber-500/20 text-amber-400',
    manager: 'bg-blue-500/20 text-blue-400',
    staff: 'bg-green-500/20 text-green-400',
  };
  return (
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md capitalize ${colours[role] ?? 'bg-secondary text-muted-foreground'}`}>
      {role}
    </span>
  );
}

/* ── Expandable description ──────────────────────────────────────────────── */
function ExpandableText({ text, maxLen = 200 }: { text: string; maxLen?: number }) {
  const [expanded, setExpanded] = useState(false);
  if (text.length <= maxLen) return <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap">{text}</p>;
  return (
    <div>
      <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap">
        {expanded ? text : text.slice(0, maxLen) + '…'}
      </p>
      <button
        onClick={() => setExpanded(v => !v)}
        className="mt-1 text-xs text-primary hover:underline flex items-center gap-1"
      >
        {expanded ? <><ChevronUp className="w-3 h-3" />Show less</> : <><ChevronDown className="w-3 h-3" />View more</>}
      </button>
    </div>
  );
}

/* ── Remarks thread ──────────────────────────────────────────────────────── */
function RemarksThread({ taskId, currentUserId }: { taskId: number; currentUserId: number }) {
  const { data: remarks = [], isLoading } = useTaskRemarks(taskId);
  const { mutate: addRemark, isPending } = useCreateRemark(taskId);
  const [text, setText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    addRemark(text.trim(), { onSuccess: () => setText('') });
  };

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-primary" />
        Remarks & Discussion
        {remarks.length > 0 && (
          <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded-full">{remarks.length}</span>
        )}
      </h4>

      {/* Thread */}
      <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
            <Loader2 className="w-3 h-3 animate-spin" /> Loading remarks…
          </div>
        ) : remarks.length === 0 ? (
          <p className="text-xs text-muted-foreground italic py-2">No remarks yet. Be the first to add one.</p>
        ) : (
          remarks.map(r => {
            const isMine = r.userId === currentUserId;
            return (
              <div key={r.id} className={`flex gap-2 ${isMine ? 'flex-row-reverse' : ''}`}>
                <div className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                  isMine ? 'bg-primary/10 text-primary border-primary/20' : 'bg-secondary text-foreground border-border'
                }`}>
                  {r.userName.charAt(0).toUpperCase()}
                </div>
                <div className={`max-w-[75%] ${isMine ? 'items-end' : 'items-start'} flex flex-col gap-0.5`}>
                  <div className={`flex items-center gap-1.5 ${isMine ? 'flex-row-reverse' : ''}`}>
                    <span className="text-xs font-semibold text-foreground">{isMine ? 'You' : r.userName}</span>
                    <RoleBadge role={r.userRole} />
                    <span className="text-[10px] text-muted-foreground">
                      {safeFormatDate(r.createdAt)}
                    </span>
                  </div>
                  <div className={`text-xs px-3 py-2 rounded-2xl leading-relaxed ${
                    isMine
                      ? 'bg-primary text-primary-foreground rounded-tr-sm'
                      : 'bg-secondary text-foreground rounded-tl-sm'
                  }`}>
                    {r.message}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-2 pt-1">
        <Input
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Add a remark or question…"
          className="bg-secondary/50 border-border rounded-xl text-sm h-9 flex-1"
          disabled={isPending}
        />
        <Button
          type="submit"
          size="icon"
          disabled={isPending || !text.trim()}
          className="h-9 w-9 rounded-xl shrink-0"
        >
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </Button>
      </form>
    </div>
  );
}

/* ── Task detail dialog ──────────────────────────────────────────────────── */
interface TaskDetailDialogProps {
  task: TaskWithUsers;
  user: User;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  canEdit: boolean;
  canDelete: boolean;
}

function TaskDetailDialog({ task, user, onClose, onEdit, onDelete, canEdit, canDelete }: TaskDetailDialogProps) {
  const safeStatus = task.status ?? 'pending';
  const overdue = isPastDue(task.dueDate, safeStatus);
  const { mutate: updateTask } = useUpdateTask();

  const canUpdateStatus =
    ['admin', 'hr'].includes(user.role) ||
    task.assignedTo === user.id ||
    task.assignedBy === user.id ||
    user.role === 'director' ||
    user.role === 'manager';

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="bg-card border-border sm:max-w-[600px] rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start justify-between gap-3 pr-6">
            <DialogTitle className="text-xl font-display leading-snug">{task.title}</DialogTitle>
            <div className="flex gap-2 shrink-0 mt-0.5">
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-xl text-xs gap-1.5"
                  onClick={onEdit}
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </Button>
              )}
              {canDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 rounded-xl text-xs gap-1.5 text-destructive hover:bg-destructive/10"
                  onClick={onDelete}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Meta row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-secondary/40 rounded-xl p-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-1">Priority</p>
              <div>{getPriorityBadge(task.priority)}</div>
            </div>
            <div className="bg-secondary/40 rounded-xl p-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-1">Status</p>
              <div>{getStatusBadge(safeStatus)}</div>
            </div>
            <div className={`rounded-xl p-3 col-span-2 ${overdue ? 'bg-destructive/10' : 'bg-secondary/40'}`}>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-1">Due Date</p>
              <div className={`flex items-center gap-1.5 text-sm font-medium ${overdue ? 'text-destructive' : 'text-foreground'}`}>
                <Calendar className="w-3.5 h-3.5" />
                {safeFormatDate(task.dueDate)}
                {overdue && <AlertCircle className="w-3.5 h-3.5 animate-pulse" />}
              </div>
            </div>
          </div>

          {/* Assigned To / From */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-secondary/40 rounded-xl p-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-2">Assigned From</p>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-bold border border-border">
                  {(task.assigner?.name ?? '?').charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-medium">{task.assigner?.name ?? 'Unknown'}</p>
                  <RoleBadge role={task.assigner?.role ?? 'staff'} />
                </div>
              </div>
            </div>
            <div className="bg-primary/5 rounded-xl p-3 border border-primary/10">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-2">Assigned To</p>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary border border-primary/20">
                  {(task.assignee?.name ?? '?').charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-medium">{task.assignee?.name ?? 'Unknown'}</p>
                  <RoleBadge role={task.assignee?.role ?? 'staff'} />
                </div>
              </div>
            </div>
          </div>

          {/* Full description */}
          <div className="bg-secondary/30 rounded-xl p-4">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-2">Description</p>
            <ExpandableText text={task.description} />
          </div>

          {/* Attachment */}
          {task.attachment && (
            <div className="bg-secondary/30 rounded-xl p-4">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-2">Attachment</p>
              <AttachmentChip url={task.attachment} />
            </div>
          )}

          {/* Status update */}
          {canUpdateStatus && (
            <div className="bg-secondary/30 rounded-xl p-4">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-semibold mb-2">Update Status</p>
              <Select
                value={safeStatus}
                onValueChange={v => updateTask({ id: task.id, status: v })}
              >
                <SelectTrigger className="h-9 bg-secondary/50 border-border rounded-xl text-sm w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending"><span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-orange-400" />Pending</span></SelectItem>
                  <SelectItem value="in progress"><span className="flex items-center gap-1.5"><PlayCircle className="w-3.5 h-3.5 text-blue-400" />In Progress</span></SelectItem>
                  <SelectItem value="completed"><span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-green-400" />Completed</span></SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Divider */}
          <div className="border-t border-border/50" />

          {/* Remarks */}
          <RemarksThread taskId={task.id} currentUserId={user.id} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── Edit task dialog ────────────────────────────────────────────────────── */
interface EditTaskDialogProps {
  task: TaskWithUsers;
  assignableUsers: { id: number; name: string; role: string; department?: string | null }[];
  onClose: () => void;
}

function EditTaskDialog({ task, assignableUsers, onClose }: EditTaskDialogProps) {
  const { mutate: updateTask, isPending } = useUpdateTask();
  const { toast } = useToast();
  const { date: initDate, time: initTime } = safeFormatDateInput(task.dueDate);
  const [assignedTo, setAssignedTo] = useState(String(task.assignedTo));
  const [dueDate, setDueDate] = useState(initDate);
  const [dueTime, setDueTime] = useState(initTime);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueDate || !dueTime) {
      toast({ variant: 'destructive', title: 'Missing Field', description: 'Due date and time are required.' });
      return;
    }
    const dueDateTime = new Date(`${dueDate}T${dueTime}`);
    if (!isValid(dueDateTime)) {
      toast({ variant: 'destructive', title: 'Invalid date', description: 'Please enter a valid due date and time.' });
      return;
    }
    updateTask(
      { id: task.id, assignedTo: parseInt(assignedTo, 10), dueDate: dueDateTime },
      { onSuccess: onClose }
    );
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="bg-card border-border sm:max-w-[440px] rounded-3xl shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-display">Edit Task</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-5 py-4">
          <div className="space-y-2">
            <Label>Assign To</Label>
            <Select value={assignedTo} onValueChange={setAssignedTo}>
              <SelectTrigger className="bg-secondary/50 border-border h-11 rounded-xl">
                <SelectValue placeholder="Select employee" />
              </SelectTrigger>
              <SelectContent>
                {assignableUsers.filter(u => u.id && u.name?.trim()).map(u => (
                  <SelectItem key={String(u.id)} value={String(u.id)}>
                    {u.name.trim()}{' '}
                    <span className="text-muted-foreground text-xs">
                      ({u.role}{u.department ? ` · ${u.department}` : ''})
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Due Date</Label>
              <Input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="bg-secondary/50 border-border h-11 rounded-xl"
              />
            </div>
            <div className="space-y-2">
              <Label>Due Time</Label>
              <Input
                type="time"
                value={dueTime}
                onChange={e => setDueTime(e.target.value)}
                className="bg-secondary/50 border-border h-11 rounded-xl"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-xl" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={isPending} className="rounded-xl">
              {isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Saving…</> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── Badge helpers (module-level so TaskDetailDialog can use them) ─────────── */
function getPriorityBadge(priority: string | null | undefined) {
  switch (priority) {
    case 'high':   return <Badge className="bg-red-500/20 text-red-500 border-none capitalize">{priority}</Badge>;
    case 'low':    return <Badge className="bg-blue-500/20 text-blue-500 border-none capitalize">{priority}</Badge>;
    default:       return <Badge className="bg-orange-500/20 text-orange-500 border-none capitalize">{priority ?? 'medium'}</Badge>;
  }
}

function getStatusBadge(status: string | null | undefined) {
  switch (status) {
    case 'completed':   return <Badge className="bg-green-500/20 text-green-500 border-none capitalize">{status}</Badge>;
    case 'in progress': return <Badge className="bg-blue-500/20 text-blue-500 border-none capitalize">{status}</Badge>;
    default:            return <Badge className="bg-orange-500/20 text-orange-500 border-none capitalize">{status ?? 'pending'}</Badge>;
  }
}

/* ── Main component ───────────────────────────────────────────────────────── */

const EMPTY_FORM = {
  title: '',
  description: '',
  assignedTo: '',
  dueDate: '',
  dueTime: '',
  priority: 'medium',
};

export default function Tasks() {
  const { data: user } = useUser();

  // ALL roles can create tasks (staff → same-dept staff only, enforced server-side)
  const canCreate = !!user;

  const { data: tasks = [], isLoading: tasksLoading } = useTasks();

  const {
    data: assignableUsers = [],
    isError: assigneesError,
    isLoading: assigneesLoading,
  } = useTaskAssignees(canCreate);

  const { mutate: createTask, isPending: isCreating } = useCreateTask();
  const { mutate: deleteTask, isPending: isDeleting } = useDeleteTask();
  const { toast } = useToast();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [viewTask, setViewTask] = useState<TaskWithUsers | null>(null);
  const [editTask, setEditTask] = useState<TaskWithUsers | null>(null);
  const [deleteConfirmTask, setDeleteConfirmTask] = useState<TaskWithUsers | null>(null);

  if (!user) return null;

  /* ── permission helpers ────────────────────────────────────────────────── */
  const canEditTask = (task: TaskWithUsers) =>
    task.assignedBy === user.id ||
    user.role === 'director' ||
    user.role === 'manager' ||
    user.role === 'admin';

  const canDeleteTask = (task: TaskWithUsers) =>
    task.assignedBy === user.id ||
    user.role === 'admin' ||
    user.role === 'director' ||
    user.role === 'manager';

  /* ── file handlers ─────────────────────────────────────────────────────── */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) { setAttachmentFile(null); return; }
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast({ variant: 'destructive', title: 'Invalid file type', description: 'Only PDF, images, DOCX, and XLSX files are allowed.' });
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ variant: 'destructive', title: 'File too large', description: 'Maximum file size is 10 MB.' });
      e.target.value = '';
      return;
    }
    setAttachmentFile(file);
  };

  const clearFile = () => {
    setAttachmentFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const resetCreate = () => {
    setFormData(EMPTY_FORM);
    clearFile();
    setIsCreateOpen(false);
  };

  /* ── create task ───────────────────────────────────────────────────────── */
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!formData.title.trim()) {
      toast({ variant: 'destructive', title: 'Missing Field', description: 'Task title is required.' });
      return;
    }
    if (!formData.description.trim()) {
      toast({ variant: 'destructive', title: 'Missing Field', description: 'Task description is required.' });
      return;
    }
    if (!formData.dueDate || !formData.dueTime) {
      toast({ variant: 'destructive', title: 'Missing Field', description: 'Due date and time are required.' });
      return;
    }
    if (!formData.assignedTo) {
      toast({ variant: 'destructive', title: 'Missing Field', description: 'Please select an employee to assign the task to.' });
      return;
    }

    const dueDateTime = new Date(`${formData.dueDate}T${formData.dueTime}`);
    if (!isValid(dueDateTime)) {
      toast({ variant: 'destructive', title: 'Invalid date', description: 'Please enter a valid due date and time.' });
      return;
    }

    let attachmentUrl: string | null = null;
    if (attachmentFile) {
      setIsUploading(true);
      try {
        const fd = new FormData();
        fd.append('file', attachmentFile);
        const res = await fetch('/api/tasks/upload', { method: 'POST', body: fd, credentials: 'include' });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ message: 'Upload failed' }));
          throw new Error(err.message ?? 'Upload failed');
        }
        const data = await res.json();
        attachmentUrl = data.url;
      } catch (err: any) {
        toast({ variant: 'destructive', title: 'Upload failed', description: err.message });
        setIsUploading(false);
        return;
      } finally {
        setIsUploading(false);
      }
    }

    createTask(
      {
        title: formData.title.trim(),
        description: formData.description.trim(),
        assignedBy: user.id,
        assignedTo: parseInt(formData.assignedTo, 10),
        status: 'pending',
        priority: formData.priority,
        dueDate: dueDateTime,
        ...(attachmentUrl ? { attachment: attachmentUrl } : {}),
      },
      { onSuccess: resetCreate },
    );
  };

  const isBusy = isCreating || isUploading;

  /* ── render ──────────────────────────────────────────────────────────────── */
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Tasks</h1>
          <p className="text-muted-foreground mt-1">Manage and track work assignments.</p>
        </div>

        {canCreate && (
          <Button
            onClick={() => setIsCreateOpen(true)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl shadow-lg hover-elevate transition-all"
            data-testid="btn-new-task"
          >
            <Plus className="w-5 h-5 mr-2" /> New Task
          </Button>
        )}
      </div>

      {/* Task table */}
      {tasksLoading ? (
        <div className="flex justify-center p-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <div className="glass-panel rounded-3xl overflow-hidden border-border/50 shadow-xl min-w-[720px]">
            <Table>
              <TableHeader className="bg-secondary/30">
                <TableRow className="border-border/50 hover:bg-transparent">
                  <TableHead className="font-semibold py-5">Task</TableHead>
                  <TableHead className="font-semibold">Assigned From</TableHead>
                  <TableHead className="font-semibold">Assigned To</TableHead>
                  <TableHead className="font-semibold">Priority</TableHead>
                  <TableHead className="font-semibold">Status</TableHead>
                  <TableHead className="font-semibold">Due Date</TableHead>
                  <TableHead className="font-semibold text-right pr-8">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tasks.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-20 text-muted-foreground">
                      <CheckSquare className="w-12 h-12 mx-auto mb-4 opacity-10" />
                      No tasks found.
                    </TableCell>
                  </TableRow>
                ) : (
                  tasks.map(task => {
                    if (!task || !task.id) return null;
                    const overdue = isPastDue(task.dueDate, task.status ?? 'pending');
                    const safeStatus = task.status ?? 'pending';
                    const assigneeName = task.assignee?.name ?? 'Unknown';
                    const assignerName = task.assigner?.name ?? 'Unknown';

                    return (
                      <TableRow
                        key={task.id}
                        className="border-border/50 hover:bg-secondary/10 transition-colors group cursor-pointer"
                        onClick={() => setViewTask(task as TaskWithUsers)}
                      >
                        {/* Title + short description */}
                        <TableCell className="py-4 max-w-[220px]" onClick={e => e.stopPropagation()}>
                          <div
                            className="flex flex-col cursor-pointer"
                            onClick={() => setViewTask(task as TaskWithUsers)}
                          >
                            <span className="font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                              {task.title}
                            </span>
                            <span className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                              {task.description.length > 60
                                ? task.description.slice(0, 60) + '…'
                                : task.description}
                            </span>
                          </div>
                        </TableCell>

                        {/* Assigned From */}
                        <TableCell onClick={e => e.stopPropagation()}>
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-secondary/80 flex items-center justify-center text-[10px] font-bold text-foreground border border-border shrink-0">
                              {assignerName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-medium leading-none">{assignerName}</p>
                              <p className="text-[10px] text-muted-foreground capitalize mt-0.5">{task.assigner?.role ?? ''}</p>
                            </div>
                          </div>
                        </TableCell>

                        {/* Assigned To */}
                        <TableCell onClick={e => e.stopPropagation()}>
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary border border-primary/20 shrink-0">
                              {assigneeName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-medium leading-none">{assigneeName}</p>
                              <p className="text-[10px] text-muted-foreground capitalize mt-0.5">{task.assignee?.role ?? ''}</p>
                            </div>
                          </div>
                        </TableCell>

                        {/* Priority */}
                        <TableCell onClick={e => e.stopPropagation()}>
                          {getPriorityBadge(task.priority)}
                        </TableCell>

                        {/* Status */}
                        <TableCell onClick={e => e.stopPropagation()}>
                          {getStatusBadge(safeStatus)}
                        </TableCell>

                        {/* Due Date */}
                        <TableCell onClick={e => e.stopPropagation()}>
                          <div className={`flex items-center gap-1.5 text-sm ${overdue ? 'text-destructive font-bold' : 'text-muted-foreground'}`}>
                            <Calendar className="w-4 h-4" />
                            {safeFormatDate(task.dueDate)}
                            {overdue && <AlertCircle className="w-4 h-4 animate-pulse" />}
                          </div>
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="text-right pr-6" onClick={e => e.stopPropagation()}>
                          <div className="flex justify-end items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg"
                              title="View task"
                              onClick={() => setViewTask(task as TaskWithUsers)}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            {canEditTask(task as TaskWithUsers) && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg"
                                title="Edit task"
                                onClick={() => setEditTask(task as TaskWithUsers)}
                              >
                                <Pencil className="w-4 h-4" />
                              </Button>
                            )}
                            {canDeleteTask(task as TaskWithUsers) && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                                title="Delete task"
                                onClick={() => setDeleteConfirmTask(task as TaskWithUsers)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ── Create Task Dialog ─────────────────────────────────────────────── */}
      <Dialog open={isCreateOpen} onOpenChange={open => { if (!open) resetCreate(); else setIsCreateOpen(true); }}>
        <DialogContent className="bg-card border-border sm:max-w-[500px] rounded-3xl overflow-hidden shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-2xl font-display">Assign New Task</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} noValidate className="space-y-5 py-4">
            {/* Title */}
            <div className="space-y-2">
              <Label>Title <span className="text-destructive">*</span></Label>
              <Input
                value={formData.title}
                onChange={e => setFormData({ ...formData, title: e.target.value })}
                className="bg-secondary/50 border-border h-12 rounded-xl"
                placeholder="Task heading"
                data-testid="input-task-title"
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label>Description <span className="text-destructive">*</span></Label>
              <Textarea
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                className="bg-secondary/50 border-border rounded-xl"
                rows={3}
                placeholder="Task details…"
                data-testid="input-task-description"
              />
            </div>

            {/* Due Date + Time */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Due Date <span className="text-destructive">*</span></Label>
                <Input
                  type="date"
                  value={formData.dueDate}
                  onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
                  className="bg-secondary/50 border-border h-12 rounded-xl"
                  data-testid="input-task-due-date"
                />
              </div>
              <div className="space-y-2">
                <Label>Due Time <span className="text-destructive">*</span></Label>
                <Input
                  type="time"
                  value={formData.dueTime}
                  onChange={e => setFormData({ ...formData, dueTime: e.target.value })}
                  className="bg-secondary/50 border-border h-12 rounded-xl"
                  data-testid="input-task-due-time"
                />
              </div>
            </div>

            {/* Assign To */}
            <div className="space-y-2">
              <Label>Assign To <span className="text-destructive">*</span></Label>
              {user.role === 'staff' && assignableUsers.length === 0 && !assigneesLoading && (
                <div className="flex items-center gap-2 text-sm text-amber-500 bg-amber-500/10 rounded-xl px-4 py-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  No staff in your department to assign tasks to.
                </div>
              )}
              {assigneesError ? (
                <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-xl px-4 py-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  Unable to load employees. Please close and reopen.
                </div>
              ) : (
                <Select
                  value={formData.assignedTo || undefined}
                  onValueChange={value => setFormData({ ...formData, assignedTo: value })}
                >
                  <SelectTrigger className="bg-secondary/50 border-border h-12 rounded-xl" data-testid="select-task-assignee">
                    <SelectValue placeholder="Select employee" />
                  </SelectTrigger>
                  <SelectContent>
                    {assigneesLoading ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…
                      </div>
                    ) : assignableUsers.length === 0 ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No assignable employees found</div>
                    ) : (
                      assignableUsers
                        .filter(u => u && u.id && u.name && u.name.trim())
                        .map(u => (
                          <SelectItem key={String(u.id)} value={String(u.id)}>
                            {u.name.trim()}{' '}
                            <span className="text-muted-foreground text-xs">
                              ({u.role}{u.department ? ` · ${u.department}` : ''})
                            </span>
                          </SelectItem>
                        ))
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Priority */}
            <div className="space-y-2">
              <Label>Priority</Label>
              <Select value={formData.priority} onValueChange={v => setFormData({ ...formData, priority: v })}>
                <SelectTrigger className="bg-secondary/50 border-border h-12 rounded-xl" data-testid="select-task-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Attachment */}
            <div className="space-y-2">
              <Label>Attachment <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <div
                className={`relative flex items-center gap-3 rounded-xl border-2 border-dashed transition-colors px-4 py-3 cursor-pointer ${
                  attachmentFile ? 'border-primary/50 bg-primary/5' : 'border-border/50 bg-secondary/30 hover:border-primary/30'
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="w-4 h-4 text-muted-foreground shrink-0" />
                {attachmentFile ? (
                  <div className="flex-1 flex items-center justify-between min-w-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{attachmentFile.name}</p>
                      <p className="text-xs text-muted-foreground">{(attachmentFile.size / 1024).toFixed(1)} KB</p>
                    </div>
                    <button type="button" onClick={e => { e.stopPropagation(); clearFile(); }} className="ml-2 text-muted-foreground hover:text-destructive transition-colors shrink-0">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Click to attach — PDF, Image, DOCX, XLSX (max 10 MB)</p>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.docx,.doc,.xlsx,.xls"
                  onChange={handleFileChange}
                />
              </div>
            </div>

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" className="rounded-xl" onClick={resetCreate}>Cancel</Button>
              <Button type="submit" disabled={isBusy} className="h-12 rounded-xl text-base font-semibold px-8">
                {isUploading ? <><Loader2 className="w-5 h-5 animate-spin mr-2" />Uploading…</>
                  : isCreating ? <><Loader2 className="w-5 h-5 animate-spin mr-2" />Creating…</>
                  : 'Create Task'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Task detail dialog ─────────────────────────────────────────────── */}
      {viewTask && (
        <TaskDetailDialog
          task={viewTask}
          user={user}
          onClose={() => setViewTask(null)}
          onEdit={() => { setEditTask(viewTask); setViewTask(null); }}
          onDelete={() => { setDeleteConfirmTask(viewTask); setViewTask(null); }}
          canEdit={canEditTask(viewTask)}
          canDelete={canDeleteTask(viewTask)}
        />
      )}

      {/* ── Edit task dialog ───────────────────────────────────────────────── */}
      {editTask && (
        <EditTaskDialog
          task={editTask}
          assignableUsers={assignableUsers}
          onClose={() => setEditTask(null)}
        />
      )}

      {/* ── Delete confirmation dialog ─────────────────────────────────────── */}
      <Dialog open={deleteConfirmTask !== null} onOpenChange={open => { if (!open) setDeleteConfirmTask(null); }}>
        <DialogContent className="bg-card border-border sm:max-w-[400px] rounded-3xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-display">Delete Task?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm py-2">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-foreground">"{deleteConfirmTask?.title}"</span>?
            This action cannot be undone.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => setDeleteConfirmTask(null)}>Cancel</Button>
            <Button
              variant="destructive"
              className="rounded-xl"
              disabled={isDeleting}
              onClick={() => {
                if (deleteConfirmTask) {
                  deleteTask(deleteConfirmTask.id, { onSuccess: () => setDeleteConfirmTask(null) });
                }
              }}
            >
              {isDeleting ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Deleting…</> : 'Delete Task'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
