import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/hooks/use-auth";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CalendarDays, Plus, Pencil, Trash2, Upload, Search, Loader2 } from "lucide-react";

interface Holiday {
  id: number;
  holidayDate: string;
  holidayName: string;
  holidayDay: string | null;
  source: string;
  reminderSent: boolean;
  createdAt: string;
}

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

function cleanDate(dateStr: string): string {
  // Slice to YYYY-MM-DD in case backend sends a full ISO timestamp
  return dateStr ? dateStr.slice(0, 10) : "";
}

function formatDisplayDate(dateStr: string) {
  const clean = cleanDate(dateStr);
  if (!clean) return "-";
  const d = new Date(clean + "T00:00:00");
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function dayOfWeek(dateStr: string) {
  const clean = cleanDate(dateStr);
  if (!clean) return "";
  const d = new Date(clean + "T00:00:00");
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { weekday: "long" });
}

function isPast(dateStr: string) {
  const clean = cleanDate(dateStr);
  if (!clean) return false;
  return new Date(clean + "T00:00:00") < new Date(new Date().toDateString());
}

export default function HolidaysPage() {
  const { data: user } = useUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const isAdminHr = user && ["admin", "hr"].includes(user.role);

  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [form, setForm] = useState({ holidayDate: "", holidayName: "", holidayDay: "" });
  const [editTarget, setEditTarget] = useState<Holiday | null>(null);

  const { data: holidays = [], isLoading } = useQuery<Holiday[]>({
    queryKey: ["/api/holidays"],
    queryFn: () => fetch("/api/holidays", { credentials: "include" }).then(r => r.json()),
  });

  const addMutation = useMutation({
    mutationFn: (body: typeof form) =>
      fetch("/api/holidays", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(async r => { if (!r.ok) throw new Error((await r.json()).message); return r.json(); }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/holidays"] });
      queryClient.invalidateQueries({ queryKey: ["/api/holidays/upcoming"] });
      toast({ title: "Holiday added" });
      setAddOpen(false);
      setForm({ holidayDate: "", holidayName: "", holidayDay: "" });
    },
    onError: (e: Error) => toast({ variant: "destructive", title: "Error", description: e.message }),
  });

  const editMutation = useMutation({
    mutationFn: (body: typeof form & { id: number }) =>
      fetch(`/api/holidays/${body.id}`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(async r => { if (!r.ok) throw new Error((await r.json()).message); return r.json(); }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/holidays"] });
      queryClient.invalidateQueries({ queryKey: ["/api/holidays/upcoming"] });
      toast({ title: "Holiday updated" });
      setEditOpen(false);
      setEditTarget(null);
    },
    onError: (e: Error) => toast({ variant: "destructive", title: "Error", description: e.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      fetch(`/api/holidays/${id}`, { method: "DELETE", credentials: "include" })
        .then(async r => { if (!r.ok) throw new Error((await r.json()).message); return r.json(); }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/holidays"] });
      queryClient.invalidateQueries({ queryKey: ["/api/holidays/upcoming"] });
      toast({ title: "Holiday deleted" });
      setDeleteId(null);
    },
    onError: (e: Error) => toast({ variant: "destructive", title: "Error", description: e.message }),
  });

  const openEdit = (h: Holiday) => {
    setEditTarget(h);
    setForm({ holidayDate: h.holidayDate, holidayName: h.holidayName, holidayDay: h.holidayDay || "" });
    setEditOpen(true);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/holidays/import", { method: "POST", credentials: "include", body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.message);
      queryClient.invalidateQueries({ queryKey: ["/api/holidays"] });
      queryClient.invalidateQueries({ queryKey: ["/api/holidays/upcoming"] });
      toast({
        title: "Import complete",
        description: `${data.imported} imported, ${data.skipped} skipped, ${data.failed} failed`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Import failed";
      toast({ variant: "destructive", title: "Import failed", description: msg });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const filtered = holidays.filter(h =>
    h.holidayName.toLowerCase().includes(search.toLowerCase()) ||
    h.holidayDate.includes(search)
  );

  // Group by month
  const grouped: Record<number, Holiday[]> = {};
  for (const h of filtered) {
    const month = new Date(cleanDate(h.holidayDate) + "T00:00:00").getMonth();
    if (!grouped[month]) grouped[month] = [];
    grouped[month].push(h);
  }

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Holiday Calendar</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {holidays.length} holidays scheduled · {holidays.filter(h => !isPast(h.holidayDate)).length} upcoming
          </p>
        </div>
        {isAdminHr && (
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="gap-2 rounded-xl text-[13px]"
              onClick={() => fileRef.current?.click()}
              disabled={importing}
            >
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Import CSV
            </Button>
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleImport} />
            <Button
              size="sm"
              className="gap-2 rounded-xl text-[13px]"
              onClick={() => { setForm({ holidayDate: "", holidayName: "", holidayDay: "" }); setAddOpen(true); }}
            >
              <Plus className="w-3.5 h-3.5" /> Add Holiday
            </Button>
          </div>
        )}
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search holidays..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9 bg-secondary/50 border-border h-10 rounded-xl text-[13px]"
        />
      </div>

      {/* CSV format hint for admin/hr */}
      {isAdminHr && (
        <p className="text-[11px] text-muted-foreground">
          CSV format: <code className="bg-muted px-1 py-0.5 rounded text-[10px]">holiday_date,holiday_name,holiday_day</code>
          &nbsp;(header row required, date as YYYY-MM-DD)
        </p>
      )}

      {/* Calendar */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="glass-card border-none bg-secondary/20">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <CalendarDays className="w-12 h-12 text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground text-sm">No holidays found</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {MONTHS.map((monthName, idx) => {
            const monthHolidays = grouped[idx];
            if (!monthHolidays?.length) return null;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
              >
                <Card className="glass-card border-none bg-secondary/20">
                  <CardHeader className="px-6 pt-5 pb-3">
                    <CardTitle className="font-display text-base flex items-center gap-2">
                      <span>{monthName}</span>
                      <Badge variant="secondary" className="text-[10px]">{monthHolidays.length}</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-6 pb-5 space-y-2">
                    {monthHolidays.map(h => {
                      const isToday = cleanDate(h.holidayDate) === today;
                      const isTomorrow = cleanDate(h.holidayDate) === tomorrow;
                      const past = isPast(h.holidayDate) && !isToday;
                      return (
                        <div
                          key={h.id}
                          className={`flex items-center justify-between p-3.5 rounded-xl border transition-colors ${
                            isToday
                              ? "bg-blue-500/10 border-blue-500/30"
                              : isTomorrow
                              ? "bg-amber-500/8 border-amber-500/25"
                              : past
                              ? "bg-background/30 border-border/30 opacity-50"
                              : "bg-background/50 border-border/50 hover:border-border"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="shrink-0 w-10 h-10 rounded-xl bg-primary/8 border border-primary/12 flex items-center justify-center">
                              <CalendarDays className="w-4 h-4 text-primary/70" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-[13px] text-foreground">{h.holidayName}</span>
                                {isToday && (
                                  <Badge className="text-[9px] bg-blue-500 text-white px-1.5 py-0">Today</Badge>
                                )}
                                {isTomorrow && (
                                  <Badge className="text-[9px] bg-amber-500 text-white px-1.5 py-0">Tomorrow</Badge>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {formatDisplayDate(h.holidayDate)}
                                {h.holidayDay && ` · ${h.holidayDay}`}
                              </p>
                            </div>
                          </div>
                          {isAdminHr && (
                            <div className="flex items-center gap-1.5 shrink-0 ml-2">
                              <Button
                                variant="ghost" size="icon"
                                className="w-7 h-7 rounded-lg text-muted-foreground hover:text-foreground"
                                onClick={() => openEdit(h)}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="ghost" size="icon"
                                className="w-7 h-7 rounded-lg text-muted-foreground hover:text-destructive"
                                onClick={() => setDeleteId(h.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Add Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Add Holiday</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Date <span className="text-destructive">*</span></Label>
              <Input type="date" value={form.holidayDate}
                onChange={e => setForm(f => ({ ...f, holidayDate: e.target.value }))}
                className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Holiday Name <span className="text-destructive">*</span></Label>
              <Input placeholder="e.g. Republic Day" value={form.holidayName}
                onChange={e => setForm(f => ({ ...f, holidayName: e.target.value }))}
                className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Day of Week <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input placeholder="e.g. Monday"
                value={form.holidayDay || (form.holidayDate ? dayOfWeek(form.holidayDate) : "")}
                onChange={e => setForm(f => ({ ...f, holidayDay: e.target.value }))}
                className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)} className="rounded-xl text-[13px]">Cancel</Button>
            <Button
              onClick={() => addMutation.mutate(form)}
              disabled={!form.holidayDate || !form.holidayName.trim() || addMutation.isPending}
              className="rounded-xl text-[13px]"
            >
              {addMutation.isPending ? <><Loader2 className="w-3.5 h-3.5 animate-spin mr-2" />Adding…</> : "Add Holiday"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Holiday</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Date <span className="text-destructive">*</span></Label>
              <Input type="date" value={form.holidayDate}
                onChange={e => setForm(f => ({ ...f, holidayDate: e.target.value }))}
                className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Holiday Name <span className="text-destructive">*</span></Label>
              <Input value={form.holidayName}
                onChange={e => setForm(f => ({ ...f, holidayName: e.target.value }))}
                className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Day of Week</Label>
              <Input value={form.holidayDay}
                onChange={e => setForm(f => ({ ...f, holidayDay: e.target.value }))}
                className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} className="rounded-xl text-[13px]">Cancel</Button>
            <Button
              onClick={() => editTarget && editMutation.mutate({ ...form, id: editTarget.id })}
              disabled={!form.holidayDate || !form.holidayName.trim() || editMutation.isPending}
              className="rounded-xl text-[13px]"
            >
              {editMutation.isPending ? <><Loader2 className="w-3.5 h-3.5 animate-spin mr-2" />Saving…</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={deleteId !== null} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Holiday</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the holiday. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 rounded-xl"
              onClick={() => deleteId !== null && deleteMutation.mutate(deleteId)}
            >
              {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}
