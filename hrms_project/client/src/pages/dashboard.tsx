import { useState, useEffect } from "react";
import { useUser } from "@/hooks/use-auth";
import { useTasks, useTaskSummary } from "@/hooks/use-tasks";
import { useUsers } from "@/hooks/use-users";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  Activity, Users, CheckSquare, Umbrella, Loader2, Scissors, Wifi,
  AlertTriangle, CalendarDays, CalendarClock, TrendingUp, X, ArrowRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface Holiday {
  id: number;
  holidayDate: string;
  holidayName: string;
  holidayDay: string | null;
}

function formatHolidayDate(dateStr: string) {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10); // guard against ISO timestamp from backend
  const d = new Date(clean + "T00:00:00");
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function Dashboard() {
  const { data: user }          = useUser();
  const { data: tasks  = [] }   = useTasks();
  const { data: users  = [] }   = useUsers();
  const { data: taskSummary, isLoading: summaryLoading } = useTaskSummary();
  const { toast }               = useToast();
  const queryClient             = useQueryClient();

  const { data: upcomingHolidays = [] } = useQuery<Holiday[]>({
    queryKey: ["/api/holidays/upcoming"],
    queryFn: () => fetch("/api/holidays/upcoming", { credentials: "include" }).then(r => r.json()),
    staleTime: 5 * 60 * 1000,
  });

  const [adjForm, setAdjForm]     = useState({ employeeId: "", leaveType: "CL", days: "", reason: "" });
  const [adjLoading, setAdjLoading] = useState(false);

  // Holiday popup — show once per session if today or tomorrow is a holiday
  const [holidayPopup, setHolidayPopup]   = useState<{ name: string; isToday: boolean } | null>(null);
  const [popupDismissed, setPopupDismissed] = useState(false);

  useEffect(() => {
    if (popupDismissed || upcomingHolidays.length === 0) return;
    const todayStr    = new Date().toISOString().slice(0, 10);
    const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const todayHol    = upcomingHolidays.find(h => (h.holidayDate || "").slice(0, 10) === todayStr);
    const tomorrowHol = upcomingHolidays.find(h => (h.holidayDate || "").slice(0, 10) === tomorrowStr);
    if (todayHol)    setHolidayPopup({ name: todayHol.holidayName,    isToday: true });
    else if (tomorrowHol) setHolidayPopup({ name: tomorrowHol.holidayName, isToday: false });
  }, [upcomingHolidays, popupDismissed]);

  if (!user) return null;

  const pendingTasks  = tasks.filter(t =>
    t.status !== "completed" && (user.role === "staff" ? t.assignedTo === user.id : true)
  );
  const activeUsers   = users.filter(u => u.status === "active");
  const cl = (user as any).casualLeave ?? 0;
  const sl = (user as any).sickLeave   ?? 0;
  const clColor = cl >= 8 ? "text-emerald-500" : cl >= 4 ? "text-amber-500" : "text-red-500";
  const slColor = sl >= 8 ? "text-emerald-500" : sl >= 4 ? "text-amber-500" : "text-red-500";

  const stats = [
    {
      title: user.role === "staff" ? "My Pending Tasks" : "Pending Tasks",
      value: pendingTasks.length,
      icon:  CheckSquare,
      iconBg: "bg-blue-500/10",
      iconColor: "text-blue-500",
      show: ["staff","hr","director","admin","manager"],
    },
    {
      title: "Active Users",
      value: activeUsers.length,
      icon:  Users,
      iconBg: "bg-emerald-500/10",
      iconColor: "text-emerald-500",
      show: ["admin","hr"],
    },
    {
      title: "System Status",
      value: "Online",
      icon:  Wifi,
      iconBg: "bg-primary/10",
      iconColor: "text-primary",
      show: ["admin","director"],
    },
  ];

  const handleLeaveAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjForm.employeeId || !adjForm.leaveType || !adjForm.days || !adjForm.reason.trim()) {
      toast({ variant: "destructive", title: "Missing Fields", description: "All fields are required." });
      return;
    }
    setAdjLoading(true);
    try {
      const res  = await fetch("/api/leave/adjust", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          employeeId: Number(adjForm.employeeId),
          leaveType:  adjForm.leaveType,
          days:       Number(adjForm.days),
          reason:     adjForm.reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to adjust leave");
      toast({ title: "Leave Adjusted", description: data.message });
      setAdjForm({ employeeId: "", leaveType: "CL", days: "", reason: "" });
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    } finally {
      setAdjLoading(false);
    }
  };

  const isHrAdmin       = ["hr","admin"].includes(user.role);
  const adjustableUsers = users.filter(u => u.status === "active" && u.id !== user.id);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="space-y-8"
    >
      {/* Holiday Popup Banner */}
      <AnimatePresence>
        {holidayPopup && !popupDismissed && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3 }}
            className={`flex items-center justify-between px-5 py-3.5 rounded-2xl border gap-3 ${
              holidayPopup.isToday
                ? "bg-blue-500/10 border-blue-500/25 text-blue-700 dark:text-blue-300"
                : "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300"
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-xl">📅</span>
              <p className="text-[13px] font-medium">
                {holidayPopup.isToday
                  ? `Today is ${holidayPopup.name}. Happy Holiday! 🎉`
                  : `Reminder: Tomorrow is ${holidayPopup.name}.`}
              </p>
            </div>
            <Button
              variant="ghost" size="icon"
              className="w-6 h-6 rounded-lg shrink-0 hover:bg-black/10"
              onClick={() => { setPopupDismissed(true); setHolidayPopup(null); }}
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Page header */}
      <div>
        <h1 className="text-3xl font-display font-bold text-gradient">Dashboard</h1>
        <p className="text-muted-foreground mt-1.5 text-sm">
          Welcome back, <span className="text-foreground font-medium">{user.name}</span>. Here's your overview.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {stats.filter(s => s.show.includes(user.role)).map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: i * 0.05 }}
          >
            <Card className="stat-card">
              <CardHeader className="flex flex-row items-center justify-between pb-2 pt-5 px-5">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.title}
                </CardTitle>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${stat.iconBg}`}>
                  <stat.icon className={`w-4.5 h-4.5 ${stat.iconColor}`} />
                </div>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <div className="text-3xl font-display font-bold">{stat.value}</div>
              </CardContent>
            </Card>
          </motion.div>
        ))}

        {/* Leave balance */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.15 }}
        >
          <Card className="stat-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2 pt-5 px-5">
              <CardTitle className="text-sm font-medium text-muted-foreground">Leave Balance</CardTitle>
              <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-teal-500/10">
                <Umbrella className="w-4 h-4 text-teal-500" />
              </div>
            </CardHeader>
            <CardContent className="px-5 pb-5 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm">🏖</span>
                <span className="text-xs text-muted-foreground">Casual:</span>
                <span className={`text-xl font-display font-bold ${clColor}`}>{cl}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm">🤒</span>
                <span className="text-xs text-muted-foreground">Sick:</span>
                <span className={`text-xl font-display font-bold ${slColor}`}>{sl}</span>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Task Health Summary */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <h2 className="text-base font-semibold text-foreground/80 tracking-tight">Task Health</h2>
          {summaryLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {/* Overdue Tasks */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.05 }}
          >
            <Card className="stat-card border-red-500/20 hover:border-red-500/40 transition-colors">
              <CardHeader className="flex flex-row items-center justify-between pb-2 pt-5 px-5">
                <CardTitle className="text-xs font-medium text-muted-foreground leading-tight">
                  Overdue Tasks
                </CardTitle>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-red-500/10 shrink-0">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                </div>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <div className={`text-3xl font-display font-bold ${
                  (taskSummary?.overdue ?? 0) > 0 ? 'text-red-500' : 'text-foreground'
                }`}>
                  {summaryLoading ? <span className="text-muted-foreground text-xl">…</span> : (taskSummary?.overdue ?? 0)}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Past deadline, not completed</p>
              </CardContent>
            </Card>
          </motion.div>

          {/* Due Today */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.1 }}
          >
            <Card className="stat-card border-amber-500/20 hover:border-amber-500/40 transition-colors">
              <CardHeader className="flex flex-row items-center justify-between pb-2 pt-5 px-5">
                <CardTitle className="text-xs font-medium text-muted-foreground leading-tight">
                  Due Today
                </CardTitle>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-amber-500/10 shrink-0">
                  <CalendarDays className="w-4 h-4 text-amber-500" />
                </div>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <div className={`text-3xl font-display font-bold ${
                  (taskSummary?.dueToday ?? 0) > 0 ? 'text-amber-500' : 'text-foreground'
                }`}>
                  {summaryLoading ? <span className="text-muted-foreground text-xl">…</span> : (taskSummary?.dueToday ?? 0)}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Deadline is today</p>
              </CardContent>
            </Card>
          </motion.div>

          {/* Due in 2 Days */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.15 }}
          >
            <Card className="stat-card border-orange-500/20 hover:border-orange-500/40 transition-colors">
              <CardHeader className="flex flex-row items-center justify-between pb-2 pt-5 px-5">
                <CardTitle className="text-xs font-medium text-muted-foreground leading-tight">
                  Due in 2 Days
                </CardTitle>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-orange-500/10 shrink-0">
                  <CalendarClock className="w-4 h-4 text-orange-500" />
                </div>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <div className={`text-3xl font-display font-bold ${
                  (taskSummary?.dueSoon ?? 0) > 0 ? 'text-orange-500' : 'text-foreground'
                }`}>
                  {summaryLoading ? <span className="text-muted-foreground text-xl">…</span> : (taskSummary?.dueSoon ?? 0)}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Approaching deadline</p>
              </CardContent>
            </Card>
          </motion.div>

          {/* Escalated Tasks */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.2 }}
          >
            <Card className="stat-card border-rose-500/20 hover:border-rose-500/40 transition-colors">
              <CardHeader className="flex flex-row items-center justify-between pb-2 pt-5 px-5">
                <CardTitle className="text-xs font-medium text-muted-foreground leading-tight">
                  Escalated Tasks
                </CardTitle>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-rose-500/10 shrink-0">
                  <TrendingUp className="w-4 h-4 text-rose-500" />
                </div>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <div className={`text-3xl font-display font-bold ${
                  (taskSummary?.escalated ?? 0) > 0 ? 'text-rose-500' : 'text-foreground'
                }`}>
                  {summaryLoading ? <span className="text-muted-foreground text-xl">…</span> : (taskSummary?.escalated ?? 0)}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Escalated to manager</p>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>

      {/* Upcoming Holidays Widget */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.28 }}
      >
        <Card className="glass-card border-none bg-secondary/20">
          <CardHeader className="flex flex-row items-center justify-between px-6 pt-5 pb-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" />
              <CardTitle className="font-display text-base">Upcoming Holidays</CardTitle>
            </div>
            <Link href="/holidays">
              <Button variant="ghost" size="sm" className="text-[12px] gap-1 text-primary hover:text-primary h-7 px-2 rounded-lg">
                View All <ArrowRight className="w-3 h-3" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="px-6 pb-5">
            {upcomingHolidays.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <CalendarDays className="w-8 h-8 mx-auto mb-2 opacity-20" />
                <p className="text-sm">No upcoming holidays</p>
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingHolidays.map((h, i) => {
                  const isToday = (h.holidayDate || "").slice(0, 10) === new Date().toISOString().slice(0, 10);
                  return (
                    <motion.div
                      key={h.id}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.3 + i * 0.04 }}
                      className={`flex items-center justify-between p-3 rounded-xl border transition-colors ${
                        isToday
                          ? "bg-blue-500/8 border-blue-500/25"
                          : "bg-background/50 border-border/50"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-base">📅</span>
                        <div>
                          <p className="text-[13px] font-semibold text-foreground">{h.holidayName}</p>
                          {h.holidayDay && (
                            <p className="text-[10px] text-muted-foreground">{h.holidayDay}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {isToday && (
                          <Badge className="text-[9px] bg-blue-500 text-white px-1.5 py-0">Today</Badge>
                        )}
                        <span className="text-xs font-medium text-muted-foreground shrink-0">
                          {formatHolidayDate(h.holidayDate)}
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Bottom grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* Recent tasks */}
        {["staff","hr","director","admin","manager"].includes(user.role) && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <Card className="glass-card border-none bg-secondary/20">
              <CardHeader className="flex flex-row items-center justify-between px-6 pt-5 pb-3">
                <CardTitle className="font-display text-base">Recent Tasks</CardTitle>
                <Badge variant="secondary" className="text-[11px] font-medium">
                  {pendingTasks.length} active
                </Badge>
              </CardHeader>
              <CardContent className="px-6 pb-5">
                {pendingTasks.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <CheckSquare className="w-10 h-10 mx-auto mb-3 opacity-20" />
                    <p className="text-sm">You're all caught up!</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pendingTasks.slice(0, 5).map((task, i) => (
                      <motion.div
                        key={task.id}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.25 + i * 0.04 }}
                        className="flex items-center justify-between p-3.5 rounded-xl bg-background/50 border border-border/50 hover:border-border transition-colors"
                      >
                        <div className="min-w-0">
                          <h4 className="font-semibold text-[13px] truncate">{task.title}</h4>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full capitalize font-medium ${
                              task.priority === "high"   ? "bg-red-500/12 text-red-500" :
                              task.priority === "low"    ? "bg-blue-500/12 text-blue-500" :
                                                          "bg-amber-500/12 text-amber-500"
                            }`}>
                              {task.priority}
                            </span>
                            <p className="text-xs text-muted-foreground line-clamp-1 truncate max-w-[160px]">
                              {task.description}
                            </p>
                          </div>
                        </div>
                        <span className="ml-3 shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-primary/10 text-primary capitalize">
                          {task.status}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* HR/Admin: manual leave adjustment | others: portal active */}
        {isHrAdmin ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            <Card className="glass-card border-none bg-secondary/20">
              <CardHeader className="flex flex-row items-center justify-between px-6 pt-5 pb-3">
                <CardTitle className="font-display text-base">Manual Leave Adjustment</CardTitle>
                <div className="w-9 h-9 rounded-xl bg-rose-500/10 flex items-center justify-center">
                  <Scissors className="w-4 h-4 text-rose-500" />
                </div>
              </CardHeader>
              <CardContent className="px-6 pb-5">
                <form onSubmit={handleLeaveAdjust} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Employee</Label>
                    <Select value={adjForm.employeeId} onValueChange={v => setAdjForm(f => ({ ...f, employeeId: v }))}>
                      <SelectTrigger className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]">
                        <SelectValue placeholder="Select employee" />
                      </SelectTrigger>
                      <SelectContent>
                        {adjustableUsers.map(u => (
                          <SelectItem key={u.id} value={u.id.toString()}>
                            {u.name} ({u.role}{u.department ? ` · ${u.department}` : ""})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Leave Type</Label>
                      <Select value={adjForm.leaveType} onValueChange={v => setAdjForm(f => ({ ...f, leaveType: v }))}>
                        <SelectTrigger className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="CL">Casual Leave (CL)</SelectItem>
                          <SelectItem value="SL">Sick Leave (SL)</SelectItem>
                          <SelectItem value="CO">Comp Off (CO)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Days to Deduct</Label>
                      <Input
                        type="number" min="1" step="1" placeholder="e.g. 1"
                        value={adjForm.days}
                        onChange={e => setAdjForm(f => ({ ...f, days: e.target.value }))}
                        className="bg-secondary/50 border-border h-10 rounded-xl text-[13px]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      Reason <span className="text-muted-foreground font-normal">(required)</span>
                    </Label>
                    <Textarea
                      placeholder="Reason for manual deduction..."
                      value={adjForm.reason}
                      onChange={e => setAdjForm(f => ({ ...f, reason: e.target.value }))}
                      className="bg-secondary/50 border-border rounded-xl resize-none text-[13px]"
                      rows={2}
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={adjLoading}
                    className="w-full h-10 rounded-xl font-semibold active-elevate-2 bg-rose-600 hover:bg-rose-700 text-white text-[13px]"
                  >
                    {adjLoading
                      ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Processing…</>
                      : "Deduct Leave"
                    }
                  </Button>
                </form>
              </CardContent>
            </Card>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            <Card className="glass-card border-none bg-secondary/20 flex flex-col items-center justify-center p-8 text-center min-h-[300px]">
              <div className="w-16 h-16 rounded-2xl bg-primary/8 flex items-center justify-center mb-5 border border-primary/12">
                <Activity className="w-8 h-8 text-primary/70" />
              </div>
              <h3 className="text-lg font-display font-bold mb-2">Portal Active</h3>
              <p className="text-muted-foreground text-[13px] max-w-xs leading-relaxed">
                All systems operational. Use the sidebar to navigate to your modules.
              </p>
            </Card>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
