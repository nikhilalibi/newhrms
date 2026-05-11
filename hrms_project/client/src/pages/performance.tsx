import { useState } from "react";
import { useUser } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  TrendingUp, Users, CheckSquare, Clock,
  AlertCircle, Loader2, Search, CalendarDays,
  ShieldCheck, UserCircle, Briefcase,
} from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface EmployeePerformance {
  id: number;
  name: string;
  role: string;
  department: string;
  status: string;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  pendingTasks: number;
  leavesTaken: number;
  completionRate: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const VIEW_LABELS: Record<string, { label: string; color: string }> = {
  admin: { label: "Admin View", color: "bg-blue-500/10 text-blue-500 border-blue-500/20" },
  hr: { label: "HR View", color: "bg-purple-500/10 text-purple-500 border-purple-500/20" },
  manager: { label: "Manager View", color: "bg-amber-500/10 text-amber-500 border-amber-500/20" },
  director: { label: "Director View", color: "bg-cyan-500/10 text-cyan-500 border-cyan-500/20" },
};

const ROLE_ICONS: Record<string, React.ElementType> = {
  admin: ShieldCheck,
  hr: Briefcase,
  manager: UserCircle,
  director: TrendingUp,
  staff: UserCircle,
};

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-blue-500/10 text-blue-500",
  hr: "bg-purple-500/10 text-purple-500",
  manager: "bg-amber-500/10 text-amber-500",
  director: "bg-cyan-500/10 text-cyan-500",
  staff: "bg-slate-500/10 text-slate-400",
};

// ── Progress Bar ──────────────────────────────────────────────────────────────

function ProgressBar({ value, color = "bg-green-500" }: { value: number; color?: string }) {
  return (
    <div className="w-full bg-secondary rounded-full h-1.5 overflow-hidden">
      <motion.div
        className={`h-full rounded-full ${color}`}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(value, 100)}%` }}
        transition={{ duration: 0.7, ease: "easeOut" }}
      />
    </div>
  );
}

// ── Employee Card ─────────────────────────────────────────────────────────────

function EmployeeCard({ emp, index }: { emp: EmployeePerformance; index: number }) {
  const RoleIcon = ROLE_ICONS[emp.role] ?? UserCircle;
  const rateColor =
    emp.completionRate >= 80 ? "bg-green-500" :
    emp.completionRate >= 50 ? "bg-amber-500" :
    "bg-red-500";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
    >
      <Card className="glass-card border-none bg-secondary/30 h-full hover:bg-secondary/50 transition-colors">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-primary font-bold text-sm">{emp.name.charAt(0)}</span>
              </div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-semibold truncate">{emp.name}</CardTitle>
                <p className="text-xs text-muted-foreground truncate">{emp.department}</p>
              </div>
            </div>
            <Badge className={`shrink-0 text-[10px] capitalize border ${ROLE_COLORS[emp.role] ?? ROLE_COLORS.staff}`}>
              <RoleIcon className="w-2.5 h-2.5 mr-1" />
              {emp.role}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Completion rate */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs text-muted-foreground">Completion Rate</span>
              <span className={`text-xs font-bold ${
                emp.completionRate >= 80 ? "text-green-500" :
                emp.completionRate >= 50 ? "text-amber-500" : "text-red-500"
              }`}>
                {emp.completionRate}%
              </span>
            </div>
            <ProgressBar value={emp.completionRate} color={rateColor} />
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-background/40 rounded-lg p-2 text-center">
              <div className="flex items-center justify-center gap-1 mb-0.5">
                <CheckSquare className="w-3 h-3 text-green-500" />
                <span className="text-[10px] text-muted-foreground">Done</span>
              </div>
              <p className="text-lg font-display font-bold text-green-500">{emp.completedTasks}</p>
            </div>
            <div className="bg-background/40 rounded-lg p-2 text-center">
              <div className="flex items-center justify-center gap-1 mb-0.5">
                <Clock className="w-3 h-3 text-amber-500" />
                <span className="text-[10px] text-muted-foreground">Pending</span>
              </div>
              <p className="text-lg font-display font-bold text-amber-500">{emp.pendingTasks}</p>
            </div>
            <div className="bg-background/40 rounded-lg p-2 text-center">
              <div className="flex items-center justify-center gap-1 mb-0.5">
                <TrendingUp className="w-3 h-3 text-blue-500" />
                <span className="text-[10px] text-muted-foreground">Active</span>
              </div>
              <p className="text-lg font-display font-bold text-blue-500">{emp.inProgressTasks}</p>
            </div>
            <div className="bg-background/40 rounded-lg p-2 text-center">
              <div className="flex items-center justify-center gap-1 mb-0.5">
                <CalendarDays className="w-3 h-3 text-purple-500" />
                <span className="text-[10px] text-muted-foreground">Leaves</span>
              </div>
              <p className="text-lg font-display font-bold text-purple-500">{emp.leavesTaken}</p>
            </div>
          </div>

          {/* Total tasks footer */}
          <p className="text-[11px] text-muted-foreground text-center border-t border-border/30 pt-2">
            {emp.totalTasks} task{emp.totalTasks !== 1 ? "s" : ""} assigned total
          </p>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ── Summary Stat ──────────────────────────────────────────────────────────────

function SummaryStat({
  label, value, icon: Icon, color, bg,
}: {
  label: string; value: number | string; icon: React.ElementType; color: string; bg: string;
}) {
  return (
    <Card className="glass-card border-none bg-secondary/30">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${bg}`}>
          <Icon className={`w-4 h-4 ${color}`} />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-display font-bold">{value}</div>
      </CardContent>
    </Card>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function Performance() {
  const { data: user } = useUser();
  const [search, setSearch] = useState("");

  const { data = [], isLoading, isError } = useQuery<EmployeePerformance[]>({
    queryKey: ["/api/performance"],
    queryFn: async () => {
      const res = await fetch("/api/performance");
      if (!res.ok) throw new Error("Failed to fetch performance data");
      return res.json();
    },
    refetchInterval: 30_000,
    enabled: !!user && ["admin", "hr", "manager", "director"].includes(user.role),
  });

  if (!user) return null;

  // Access guard
  if (!["admin", "hr", "manager", "director"].includes(user.role)) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4 text-muted-foreground">
        <AlertCircle className="w-16 h-16 opacity-20" />
        <p className="text-lg font-medium">Access restricted</p>
        <p className="text-sm">This page is only available to Admin, HR, Manager, and Director roles.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-3 text-muted-foreground">
        <AlertCircle className="w-12 h-12 opacity-30" />
        <p>Failed to load performance data.</p>
      </div>
    );
  }

  // Filter by search query
  const filtered = data.filter(emp =>
    emp.name.toLowerCase().includes(search.toLowerCase()) ||
    emp.department.toLowerCase().includes(search.toLowerCase()) ||
    emp.role.toLowerCase().includes(search.toLowerCase())
  );

  // Summary totals
  const summary = {
    employees: data.length,
    totalTasks: data.reduce((s, e) => s + e.totalTasks, 0),
    completedTasks: data.reduce((s, e) => s + e.completedTasks, 0),
    avgCompletion: data.length > 0
      ? Math.round(data.reduce((s, e) => s + e.completionRate, 0) / data.length)
      : 0,
  };

  const viewMeta = VIEW_LABELS[user.role] ?? { label: "View", color: "" };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Performance</h1>
          <p className="text-muted-foreground mt-1">
            {["manager", "director"].includes(user.role)
              ? `Your department's performance overview`
              : "Organisation-wide employee performance"}
          </p>
        </div>
        <Badge className={`self-start sm:self-auto border text-xs px-3 py-1 ${viewMeta.color}`}>
          {viewMeta.label}
        </Badge>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <SummaryStat label="Employees" value={summary.employees} icon={Users} color="text-blue-500" bg="bg-blue-500/10" />
        <SummaryStat label="Total Tasks" value={summary.totalTasks} icon={CheckSquare} color="text-primary" bg="bg-primary/10" />
        <SummaryStat label="Completed" value={summary.completedTasks} icon={TrendingUp} color="text-green-500" bg="bg-green-500/10" />
        <SummaryStat label="Avg Completion" value={`${summary.avgCompletion}%`} icon={Clock} color="text-amber-500" bg="bg-amber-500/10" />
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by name, role, department…"
          className="pl-9 bg-secondary border-none rounded-xl"
        />
      </div>

      {/* Employee cards */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
          <Users className="w-14 h-14 opacity-15" />
          <p className="text-sm">
            {search ? "No employees match your search." : "No performance data available."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((emp, i) => (
            <EmployeeCard key={emp.id} emp={emp} index={i} />
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground text-right">
        Data auto-refreshes every 30 seconds
      </p>
    </motion.div>
  );
}
