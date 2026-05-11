import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Upload, Trash2, FileText, FileImage, File,
  Loader2, FolderOpen, HardDrive, Download, Eye,
  FileSpreadsheet, X,
} from "lucide-react";

type UserFile = {
  id: number;
  userId: number;
  fileName: string;
  filePath: string;
  fileSize: number;
  uploadedAt: string;
};

type StorageInfo = {
  used: number;
  limit: number;
  remaining: number;
};

const ALLOWED_EXTENSIONS = ".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.txt";
const IMAGE_EXTS = new Set(["jpg", "jpeg", "png"]);

function getExt(fileName: string): string {
  return (fileName.split(".").pop() || "").toLowerCase();
}

function isImage(fileName: string): boolean {
  return IMAGE_EXTS.has(getExt(fileName));
}

function getFileUrl(filePath: string): string {
  // filePath is stored as "uploads/user-files/uuid.ext" — make it root-relative
  return `/${filePath}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
  });
}

function getExtBadgeClass(ext: string): string {
  const map: Record<string, string> = {
    pdf:  "bg-red-500/20 text-red-400",
    docx: "bg-sky-500/20 text-sky-400",
    doc:  "bg-sky-500/20 text-sky-400",
    xlsx: "bg-green-500/20 text-green-400",
    xls:  "bg-green-500/20 text-green-400",
    jpg:  "bg-blue-500/20 text-blue-400",
    jpeg: "bg-blue-500/20 text-blue-400",
    png:  "bg-violet-500/20 text-violet-400",
    txt:  "bg-amber-500/20 text-amber-400",
  };
  return map[ext] || "bg-secondary text-muted-foreground";
}

function FileTypeIcon({ fileName, className = "w-8 h-8" }: { fileName: string; className?: string }) {
  const ext = getExt(fileName);
  if (["jpg", "jpeg", "png"].includes(ext)) return <FileImage className={`${className} text-blue-400`} />;
  if (ext === "pdf") return <FileText className={`${className} text-red-400`} />;
  if (["docx", "doc"].includes(ext)) return <FileText className={`${className} text-sky-400`} />;
  if (["xlsx", "xls"].includes(ext)) return <FileSpreadsheet className={`${className} text-green-400`} />;
  return <File className={`${className} text-muted-foreground`} />;
}

function getProgressColor(pct: number): string {
  if (pct >= 90) return "bg-red-500";
  if (pct >= 70) return "bg-amber-500";
  return "bg-primary";
}

// ─── Image Thumbnail ────────────────────────────────────────────────────────

function ImageThumb({ file, onPreview }: { file: UserFile; onPreview: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full h-32 rounded-lg bg-secondary/60 flex items-center justify-center">
        <FileTypeIcon fileName={file.fileName} />
      </div>
    );
  }
  return (
    <div
      className="w-full h-32 rounded-lg overflow-hidden bg-secondary/60 cursor-zoom-in relative group/thumb"
      onClick={onPreview}
    >
      <img
        src={getFileUrl(file.filePath)}
        alt={file.fileName}
        className="w-full h-full object-cover transition-transform duration-200 group-hover/thumb:scale-105"
        onError={() => setFailed(true)}
      />
      <div className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/30 transition-colors flex items-center justify-center">
        <Eye className="w-6 h-6 text-white opacity-0 group-hover/thumb:opacity-100 transition-opacity drop-shadow" />
      </div>
    </div>
  );
}

// ─── File Card ───────────────────────────────────────────────────────────────

function FileCard({
  file,
  onDelete,
  onPreview,
}: {
  file: UserFile;
  onDelete: () => void;
  onPreview: () => void;
}) {
  const ext = getExt(file.fileName);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.18 }}
    >
      <Card className="group/card bg-card/60 border-border/40 hover:border-primary/40 hover:shadow-md hover:shadow-primary/5 transition-all duration-200 overflow-hidden">
        <CardContent className="p-0">
          {/* Thumbnail area */}
          <div className="p-3 pb-0">
            {isImage(file.fileName) ? (
              <ImageThumb file={file} onPreview={onPreview} />
            ) : (
              <div className="w-full h-32 rounded-lg bg-secondary/60 flex items-center justify-center">
                <FileTypeIcon fileName={file.fileName} className="w-12 h-12 opacity-60" />
              </div>
            )}
          </div>

          {/* Info area */}
          <div className="p-3 space-y-2">
            {/* File name + badge */}
            <div className="flex items-start gap-1.5">
              <p className="text-sm font-medium leading-tight truncate flex-1 min-w-0" title={file.fileName}>
                {file.fileName}
              </p>
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 mt-0.5 ${getExtBadgeClass(ext)}`}>
                {ext.toUpperCase()}
              </span>
            </div>

            {/* Meta */}
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span>{formatFileSize(file.fileSize)}</span>
              <span className="opacity-40">·</span>
              <span>{formatDate(file.uploadedAt)}</span>
            </div>

            {/* Actions */}
            <div className="flex gap-1.5 pt-1">
              {isImage(file.fileName) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-7 text-xs gap-1 border-border/50 hover:border-primary/50"
                  onClick={onPreview}
                >
                  <Eye className="w-3 h-3" />
                  Preview
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="flex-1 h-7 text-xs gap-1 border-border/50 hover:border-primary/50"
                asChild
              >
                <a href={getFileUrl(file.filePath)} download={file.fileName}>
                  <Download className="w-3 h-3" />
                  Download
                </a>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex-shrink-0"
                onClick={onDelete}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function MyFiles() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserFile | null>(null);
  const [previewFile, setPreviewFile] = useState<UserFile | null>(null);

  const { data: files = [], isLoading } = useQuery<UserFile[]>({
    queryKey: ["/api/files"],
    queryFn: async () => {
      const res = await fetch("/api/files", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load files");
      return res.json();
    },
  });

  const { data: storageInfo } = useQuery<StorageInfo>({
    queryKey: ["/api/files/storage"],
    queryFn: async () => {
      const res = await fetch("/api/files/storage", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load storage info");
      return res.json();
    },
  });

  const usedPct = storageInfo ? Math.min(100, (storageInfo.used / storageInfo.limit) * 100) : 0;
  const isFull = storageInfo ? storageInfo.remaining === 0 : false;

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/files/upload", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      queryClient.invalidateQueries({ queryKey: ["/api/files/storage"] });
      toast({ title: "File uploaded", description: "Your file has been saved." });
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/files/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/files"] });
      queryClient.invalidateQueries({ queryKey: ["/api/files/storage"] });
      toast({ title: "File deleted" });
      setDeleteTarget(null);
    },
    onError: () => {
      toast({ title: "Delete failed", variant: "destructive" });
    },
  });

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    if (isFull) {
      toast({ title: "Storage full", description: "Please delete some files to free up space.", variant: "destructive" });
      return;
    }
    Array.from(fileList).forEach(f => uploadMutation.mutate(f));
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gradient">My Files</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Upload and manage your personal documents
          </p>
        </div>
        <Button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadMutation.isPending || isFull}
          className="gap-2 flex-shrink-0"
        >
          {uploadMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          {isFull ? "Storage Full" : "Upload File"}
        </Button>
      </div>

      {/* Storage usage bar */}
      {storageInfo && (
        <Card className="bg-card/60 border-border/40">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <HardDrive className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <span className="text-sm font-medium flex-1">Storage</span>
              <span className="text-xs text-muted-foreground">
                {formatFileSize(storageInfo.used)} / {formatFileSize(storageInfo.limit)}
              </span>
            </div>
            <div className="relative h-2 w-full rounded-full bg-secondary overflow-hidden">
              <motion.div
                className={`h-full rounded-full ${getProgressColor(usedPct)}`}
                initial={{ width: 0 }}
                animate={{ width: `${usedPct}%` }}
                transition={{ duration: 0.6, ease: "easeOut" }}
              />
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-xs text-muted-foreground">{usedPct.toFixed(1)}% used</span>
              <span className={`text-xs font-medium ${isFull ? "text-red-400" : "text-muted-foreground"}`}>
                {isFull ? "No space remaining" : `${formatFileSize(storageInfo.remaining)} remaining`}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={ALLOWED_EXTENSIONS}
        multiple
        className="hidden"
        onChange={e => handleFiles(e.target.files)}
      />

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); if (!isFull) setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !isFull && fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-6 text-center transition-all ${
          isFull
            ? "border-border/30 opacity-50 cursor-not-allowed"
            : isDragging
              ? "border-primary bg-primary/10 cursor-pointer scale-[1.01]"
              : "border-border/60 hover:border-primary/50 hover:bg-secondary/20 cursor-pointer"
        }`}
      >
        <Upload className="w-7 h-7 mx-auto mb-2 text-muted-foreground" />
        <p className="text-sm font-medium text-muted-foreground">
          {isFull
            ? "Storage limit reached — delete files to upload more"
            : isDragging
              ? "Drop files here"
              : "Drag & drop files or click to browse"}
        </p>
        <p className="text-xs text-muted-foreground/60 mt-1">
          PDF, DOCX, XLSX, JPG, PNG, TXT — up to 20 MB each
        </p>
      </div>

      {/* File grid */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mr-2" />
          Loading files...
        </div>
      ) : files.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
          <FolderOpen className="w-12 h-12 opacity-25" />
          <p className="text-sm font-medium">No files uploaded yet</p>
          <p className="text-xs opacity-60">Upload a file to get started</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider px-0.5">
            {files.length} {files.length === 1 ? "file" : "files"}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            <AnimatePresence initial={false}>
              {files.map(file => (
                <FileCard
                  key={file.id}
                  file={file}
                  onDelete={() => setDeleteTarget(file)}
                  onPreview={() => setPreviewFile(file)}
                />
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      <Dialog open={!!previewFile} onOpenChange={open => !open && setPreviewFile(null)}>
        <DialogContent className="max-w-3xl p-0 overflow-hidden bg-black/90 border-border/30">
          <DialogHeader className="absolute top-0 left-0 right-0 z-10 p-3 bg-gradient-to-b from-black/70 to-transparent">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-white text-sm font-medium truncate pr-4">
                {previewFile?.fileName}
              </DialogTitle>
              <div className="flex items-center gap-2 flex-shrink-0">
                {previewFile && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-white/80 hover:text-white hover:bg-white/10 gap-1"
                    asChild
                  >
                    <a href={getFileUrl(previewFile.filePath)} download={previewFile.fileName}>
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-white/70 hover:text-white hover:bg-white/10"
                  onClick={() => setPreviewFile(null)}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </DialogHeader>
          {previewFile && (
            <div className="flex items-center justify-center min-h-[300px] max-h-[80vh] p-6 pt-14">
              <PreviewImage file={previewFile} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete file?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium text-foreground">{deleteTarget?.fileName}</span> will be permanently deleted and cannot be recovered.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PreviewImage({ file }: { file: UserFile }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex flex-col items-center gap-3 text-white/50">
        <FileTypeIcon fileName={file.fileName} className="w-16 h-16" />
        <p className="text-sm">Unable to load preview</p>
      </div>
    );
  }
  return (
    <img
      src={getFileUrl(file.filePath)}
      alt={file.fileName}
      className="max-w-full max-h-full object-contain rounded-sm"
      onError={() => setFailed(true)}
    />
  );
}
