import { useState, useRef } from "react";
import {
  useTasks, useCreateTask, useUpdateTask, useDeleteTask, useTaskAssignees,
} from "@/hooks/use-tasks";
import { useUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import { format, isValid } from "date-fns";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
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
} from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
];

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
      data-testid="link-task-attachment"
      title={isImage ? 'View image' : 'Download file'}
    >
      <AttachmentIcon name={filename} />
      <span className="truncate">{isImage ? 'Image' : ext.toUpperCase() || 'File'}</span>
    </a>
  );
}

/** Format a date safely — never throws even on null/undefined/bad value. */
function safeFormatDate(raw: Date | string | null | undefined): string {
  if (!raw) return 'No date';
  try {
    const d = raw instanceof Date ? raw : new Date(raw);
    return isValid(d) ? format(d, 'MMM d, h:mm a') : 'Invalid date';
  } catch {
    return 'Invalid date';
  }
}

/** Returns true only when the task is genuinely past-due and not yet completed. */
function isPastDue(raw: Date | string | null | undefined, status: string): boolean {
  if (!raw || status === 'completed') return false;
  try {
    const d = raw instanceof Date ? raw : new Date(raw);
    return isValid(d) && d < new Date();
  } catch {
    return false;
  }
}

/* ── component ───────────────────────────────────────────────────────────── */

const EMPTY_FORM = {
  title: '',
  description: '',
  assignedTo: '',   // always a string — "" means nothing selected
  dueDate: '',
  dueTime: '',
  priority: 'medium',
};

export default function Tasks() {
  const { data: user } = useUser();

  // Derive canCreate before any conditional hook usage
  const canCreate = user
    ? ['hr', 'director', 'admin', 'manager'].includes(user.role)
    : false;

  const { data: tasks = [], isLoading: tasksLoading } = useTasks();

  // Only fetch assignees when the logged-in role can create tasks.
  // useTaskAssignees already sanitises: active users only, valid id + name.
  const {
    data: assignableUsers = [],
    isError: assigneesError,
    isLoading: assigneesLoading,
  } = useTaskAssignees(canCreate);

  const { mutate: updateTask } = useUpdateTask();
  const { mutate: createTask, isPending: isCreating } = useCreateTask();
  const { mutate: deleteTask, isPending: isDeleting } = useDeleteTask();
  const { toast } = useToast();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Nothing to render until we know who the user is
  if (!user) return null;

  /* ── event handlers ─────────────────────────────────────────────────────── */

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) { setAttachmentFile(null); return; }
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast({
        variant: 'destructive',
        title: 'Invalid file type',
        description: 'Only PDF, images, DOCX, and XLSX files are allowed.',
      });
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'File too large',
        description: 'Maximum file size is 10 MB.',
      });
      e.target.value = '';
      return;
    }
    setAttachmentFile(file);
  };

  const clearFile = () => {
    setAttachmentFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const resetDialog = () => {
    setFormData(EMPTY_FORM);
    clearFile();
    setIsDialogOpen(false);
  };

  /**
   * Form submit handler. We do NOT rely on native browser validation for the
   * assignee Select — Radix UI Select renders a hidden <input required> that
   * can throw a non-Error DOMException when native validation fires, which
   * React cannot catch and surfaces as the "An uncaught exception occurred but
   * the error was not an Error object" crash. All validation is manual here.
   */
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    // Prevent native validation from ever firing on hidden Radix inputs
    e.stopPropagation();

    // Manual validation — covers the Select too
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
        const res = await fetch('/api/tasks/upload', {
          method: 'POST',
          body: fd,
          credentials: 'include',
        });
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
      { onSuccess: resetDialog },
    );
  };

  /* ── badge helpers ───────────────────────────────────────────────────────── */

  const getPriorityBadge = (priority: string | null | undefined) => {
    switch (priority) {
      case 'high':   return <Badge className="bg-red-500/20 text-red-500 border-none capitalize">{priority}</Badge>;
      case 'low':    return <Badge className="bg-blue-500/20 text-blue-500 border-none capitalize">{priority}</Badge>;
      default:       return <Badge className="bg-orange-500/20 text-orange-500 border-none capitalize">{priority ?? 'medium'}</Badge>;
    }
  };

  const getStatusBadge = (status: string | null | undefined) => {
    switch (status) {
      case 'completed':   return <Badge className="bg-green-500/20 text-green-500 border-none capitalize">{status}</Badge>;
      case 'in progress': return <Badge className="bg-blue-500/20 text-blue-500 border-none capitalize">{status}</Badge>;
      default:            return <Badge className="bg-orange-500/20 text-orange-500 border-none capitalize">{status ?? 'pending'}</Badge>;
    }
  };

  const isBusy = isCreating || isUploading;

  /* ── render ──────────────────────────────────────────────────────────────── */

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">

      {/* Header + New Task button */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Tasks</h1>
          <p className="text-muted-foreground mt-1">Manage and track work assignments.</p>
        </div>

        {canCreate && (
          <Dialog open={isDialogOpen} onOpenChange={open => { if (!open) resetDialog(); else setIsDialogOpen(true); }}>
            <DialogTrigger asChild>
              <Button
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl shadow-lg hover-elevate transition-all"
                data-testid="btn-new-task"
              >
                <Plus className="w-5 h-5 mr-2" /> New Task
              </Button>
            </DialogTrigger>

            <DialogContent className="bg-card border-border sm:max-w-[500px] rounded-3xl overflow-hidden shadow-2xl">
              <DialogHeader>
                <DialogTitle className="text-2xl font-display">Assign New Task</DialogTitle>
              </DialogHeader>

              {/*
                IMPORTANT: no `required` on the Radix UI <Select>.
                Radix renders a hidden <input type="hidden" required> which causes the browser
                to fire native validation events that throw a non-Error DOMException.
                React cannot catch that object → "An uncaught exception occurred but the error
                was not an Error object" crash. All validation is handled manually above.
              */}
              <form
                onSubmit={handleCreate}
                noValidate               // disable ALL native browser validation
                className="space-y-5 py-4"
              >
                {/* Title */}
                <div className="space-y-2">
                  <Label>Title <span className="text-destructive">*</span></Label>
                  <Input
                    value={formData.title}
                    onChange={e => setFormData({ ...formData, title: e.target.value })}
                    className="bg-secondary/50 border-border h-12 rounded-xl focus:ring-primary/20"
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
                    className="bg-secondary/50 border-border rounded-xl focus:ring-primary/20"
                    rows={3}
                    placeholder="Task details..."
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

                {/* Assign To — fully controlled, no required prop */}
                <div className="space-y-2">
                  <Label>Assign To <span className="text-destructive">*</span></Label>

                  {assigneesError ? (
                    // Inline error instead of a crash
                    <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-xl px-4 py-3">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      Unable to load employees. Please close and reopen the dialog.
                    </div>
                  ) : (
                    <Select
                      value={formData.assignedTo || undefined}
                      onValueChange={value => setFormData({ ...formData, assignedTo: value })}
                    >
                      <SelectTrigger
                        className="bg-secondary/50 border-border h-12 rounded-xl"
                        data-testid="select-task-assignee"
                      >
                        <SelectValue placeholder="Select employee" />
                      </SelectTrigger>
                      <SelectContent>
                        {assigneesLoading ? (
                          <div className="px-3 py-2 text-sm text-muted-foreground flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading employees…
                          </div>
                        ) : assignableUsers.length === 0 ? (
                          <div className="px-3 py-2 text-sm text-muted-foreground">
                            No assignable employees found
                          </div>
                        ) : (
                          assignableUsers
                            // Extra safety guard: only render items with valid string id + name
                            .filter(u => u && u.id && u.name && u.name.trim())
                            .map(u => (
                              <SelectItem key={String(u.id)} value={String(u.id)}>
                                {u.name.trim()}
                                {' '}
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
                  <Select
                    value={formData.priority}
                    onValueChange={v => setFormData({ ...formData, priority: v })}
                  >
                    <SelectTrigger
                      className="bg-secondary/50 border-border h-12 rounded-xl"
                      data-testid="select-task-priority"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* File Attachment */}
                <div className="space-y-2">
                  <Label>
                    Attachment{' '}
                    <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <div
                    className={`relative flex items-center gap-3 rounded-xl border-2 border-dashed transition-colors px-4 py-3 cursor-pointer ${
                      attachmentFile
                        ? 'border-primary/50 bg-primary/5'
                        : 'border-border/50 bg-secondary/30 hover:border-primary/30'
                    }`}
                    onClick={() => fileInputRef.current?.click()}
                    data-testid="dropzone-task-attachment"
                  >
                    <Paperclip className="w-4 h-4 text-muted-foreground shrink-0" />
                    {attachmentFile ? (
                      <div className="flex-1 flex items-center justify-between min-w-0">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate text-foreground">{attachmentFile.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {(attachmentFile.size / 1024).toFixed(1)} KB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); clearFile(); }}
                          className="ml-2 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                          data-testid="btn-clear-attachment"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Click to attach — PDF, Image, DOCX, XLSX (max 10 MB)
                      </p>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.docx,.doc,.xlsx,.xls"
                      onChange={handleFileChange}
                      data-testid="input-task-attachment-file"
                    />
                  </div>
                </div>

                <DialogFooter className="pt-4">
                  <Button
                    type="submit"
                    disabled={isBusy}
                    className="w-full h-12 rounded-xl text-lg font-semibold active-elevate-2"
                    data-testid="btn-create-task"
                  >
                    {isUploading ? (
                      <><Loader2 className="w-5 h-5 animate-spin mr-2" /> Uploading…</>
                    ) : isCreating ? (
                      <><Loader2 className="w-5 h-5 animate-spin mr-2" /> Creating…</>
                    ) : (
                      'Create Task'
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Task table */}
      {tasksLoading ? (
        <div className="flex justify-center p-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <div className="glass-panel rounded-3xl overflow-hidden border-border/50 shadow-xl min-w-[680px]">
            <Table>
              <TableHeader className="bg-secondary/30">
                <TableRow className="border-border/50 hover:bg-transparent">
                  <TableHead className="font-semibold py-5">Task Title</TableHead>
                  <TableHead className="font-semibold">From / Assigned To</TableHead>
                  <TableHead className="font-semibold">Priority</TableHead>
                  <TableHead className="font-semibold">Status</TableHead>
                  <TableHead className="font-semibold">Due Date</TableHead>
                  <TableHead className="font-semibold">Attachment</TableHead>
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
                    // Skip any malformed task rows that would crash render
                    if (!task || !task.id) return null;

                    const overdue = isPastDue(task.dueDate, task.status ?? 'pending');

                    // Status update: exact match with backend PATCH rules.
                    // admin/hr → any task | creator → own task | assignee → own task
                    // Director/manager only see status control for tasks they personally created/are assigned.
                    const canUpdateStatus =
                      ['admin', 'hr'].includes(user.role) ||
                      task.assignedTo === user.id ||
                      task.assignedBy === user.id;

                    // Delete: creator or admin only
                    const canDelete =
                      task.assignedBy === user.id || user.role === 'admin';

                    const safeStatus = task.status ?? 'pending';
                    const assigneeName = task.assignee?.name ?? 'Unknown user';
                    const assignerName = task.assigner?.name ?? 'Unknown user';

                    return (
                      <TableRow
                        key={task.id}
                        className="border-border/50 hover:bg-secondary/10 transition-colors group"
                      >
                        {/* Title */}
                        <TableCell className="py-5">
                          <div className="flex flex-col">
                            <span className="font-semibold text-foreground group-hover:text-primary transition-colors">
                              {task.title}
                            </span>
                            <span className="text-xs text-muted-foreground line-clamp-1">
                              {task.description}
                            </span>
                          </div>
                        </TableCell>

                        {/* From / Assigned To */}
                        <TableCell>
                          {task.assignedBy === user.id ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
                                Assigned To
                              </span>
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary border border-primary/20">
                                  {assigneeName.charAt(0).toUpperCase()}
                                </div>
                                <span className="text-sm font-medium">{assigneeName}</span>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
                                From
                              </span>
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-secondary/80 flex items-center justify-center text-[10px] font-bold text-foreground border border-border">
                                  {assignerName.charAt(0).toUpperCase()}
                                </div>
                                <span className="text-sm font-medium">{assignerName}</span>
                              </div>
                            </div>
                          )}
                        </TableCell>

                        {/* Priority */}
                        <TableCell>{getPriorityBadge(task.priority)}</TableCell>

                        {/* Status */}
                        <TableCell>{getStatusBadge(safeStatus)}</TableCell>

                        {/* Due Date */}
                        <TableCell>
                          <div
                            className={`flex items-center gap-2 text-sm ${
                              overdue ? 'text-destructive font-bold' : 'text-muted-foreground'
                            }`}
                          >
                            <Calendar className="w-4 h-4" />
                            {safeFormatDate(task.dueDate)}
                            {overdue && <AlertCircle className="w-4 h-4 animate-pulse" />}
                          </div>
                        </TableCell>

                        {/* Attachment */}
                        <TableCell>
                          {task.attachment ? (
                            <AttachmentChip url={task.attachment} />
                          ) : (
                            <span className="text-xs text-muted-foreground/40">—</span>
                          )}
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="text-right pr-6">
                          <div className="flex justify-end items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            {/* Status dropdown — only shown when the user is actually allowed by backend */}
                            {canUpdateStatus && (
                              <Select
                                value={safeStatus}
                                onValueChange={v =>
                                  updateTask({ id: task.id, status: v })
                                }
                              >
                                <SelectTrigger className="h-8 w-[130px] text-xs bg-secondary/50 border-border rounded-lg">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="pending">
                                    <span className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-orange-400" />Pending
                                    </span>
                                  </SelectItem>
                                  <SelectItem value="in progress">
                                    <span className="flex items-center gap-1.5">
                                      <PlayCircle className="w-3.5 h-3.5 text-blue-400" />In Progress
                                    </span>
                                  </SelectItem>
                                  <SelectItem value="completed">
                                    <span className="flex items-center gap-1.5">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />Completed
                                    </span>
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            )}

                            {/* Delete button */}
                            {canDelete && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 hover-elevate"
                                onClick={() => setDeleteConfirmId(task.id)}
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

      {/* Delete confirmation dialog */}
      <Dialog
        open={deleteConfirmId !== null}
        onOpenChange={open => { if (!open) setDeleteConfirmId(null); }}
      >
        <DialogContent className="bg-card border-border sm:max-w-[400px] rounded-3xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-display">Delete Task?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm py-2">
            Are you sure you want to delete this task? This action cannot be undone.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => setDeleteConfirmId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="rounded-xl"
              disabled={isDeleting}
              onClick={() => {
                if (deleteConfirmId !== null) {
                  deleteTask(deleteConfirmId, { onSuccess: () => setDeleteConfirmId(null) });
                }
              }}
            >
              {isDeleting
                ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Deleting…</>
                : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
