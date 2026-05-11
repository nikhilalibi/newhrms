import { useUser } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Users, CheckSquare, Clock, CalendarDays,
  MessageSquare, Megaphone, TrendingUp, UserCheck,
  AlertCircle, Loader2,
} from "lucide-react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
} from "recharts";

// ── Types ─────────────────────────────────────────────────────────────────────

interface AnalyticsData {
  totalUsers: number;
  activeUsers: number;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  pendingTasks: number;
  totalLeaves: number;
  totalMessages: number;
  totalAnnouncements: number;
  completionRate: number;
  leavesByStatus: { status: string; count: number }[];
  tasksByPriority: { priority: string; count: number }[];
}

// ── Colour palette ────────────────────────────────────────────────────────────

const PRIORITY_COLORS: Record<string, string> = {
  high: "#ef4444",
  medium: "#f59e0b",
  low: "#22c55e",
};

const STATUS_COLORS: Record<string, string> = {
  approved: "#22c55e",
  pending: "#f59e0b",
  pending_hr: "#3b82f6",
  pending_manager: "#8b5cf6",
  rejected: "#ef4444",
};

const TASK_PIE_COLORS = ["#22c55e", "#3b82f6", "#f59e0b"];

// ── Card fade-in variants ─────────────────────────────────────────────────────

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.07, duration: 0.35 } }),
};

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({
  title, value, icon: Icon, color, bg, subtitle, index,
}: {
  title: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  bg: string;
  subtitle?: string;
  index: number;
}) {
  return (
    <motion.div custom={index} initial="hidden" animate="visible" variants={cardVariants}>
      <Card className="glass-card border-none bg-secondary/30 h-full">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${bg}`}>
            <Icon className={`w-5 h-5 ${color}`} />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-display font-bold">{value}</div>
          {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ── Completion ring ───────────────────────────────────────────────────────────

function CompletionRing({ rate }: { rate: number }) {
  const data = [
    { name: "Completed", value: rate },
    { name: "Remaining", value: 100 - rate },
  ];

  return (
    <div className="relative flex items-center justify-center w-40 h-40">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={52}
            outerRadius={70}
            startAngle={90}
            endAngle={-270}
            dataKey="value"
            strokeWidth={0}
          >
            <Cell fill="#22c55e" />
            <Cell fill="#1e293b" />
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-display font-bold text-green-500">{rate}%</span>
        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Done</span>
      </div>
    </div>
  );
}

// ── Custom tooltip ────────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-popover border border-border rounded-lg px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold mb-1 capitalize">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color }}>{p.name}: <span className="font-bold">{p.value}</span></p>
      ))}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function Analytics() {
  const { data: user } = useUser();

  const { data, isLoading, isError } = useQuery<AnalyticsData>({
    queryKey: ["/api/admin/analytics"],
    queryFn: async () => {
      const res = await fetch("/api/admin/analytics");
      if (!res.ok) throw new Error("Failed to fetch analytics");
      return res.json();
    },
    refetchInterval: 30_000,
  });

  if (!user) return null;

  if (user.role !== "admin") {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4 text-muted-foreground">
        <AlertCircle className="w-16 h-16 opacity-20" />
        <p className="text-lg font-medium">Admin access required</p>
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

  if (isError || !data) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-3 text-muted-foreground">
        <AlertCircle className="w-12 h-12 opacity-30" />
        <p>Failed to load analytics data.</p>
      </div>
    );
  }

  const statCards = [
    {
      title: "Total Users",
      value: data.totalUsers,
      icon: Users,
      color: "text-blue-500",
      bg: "bg-blue-500/10",
      subtitle: `${data.activeUsers} active`,
    },
    {
      title: "Active Users",
      value: data.activeUsers,
      icon: UserCheck,
      color: "text-green-500",
      bg: "bg-green-500/10",
      subtitle: `${data.totalUsers - data.activeUsers} inactive`,
    },
    {
      title: "Total Tasks",
      value: data.totalTasks,
      icon: CheckSquare,
      color: "text-primary",
      bg: "bg-primary/10",
      subtitle: `${data.completionRate}% completion rate`,
    },
    {
      title: "Completed Tasks",
      value: data.completedTasks,
      icon: TrendingUp,
      color: "text-green-500",
      bg: "bg-green-500/10",
      subtitle: `of ${data.totalTasks} total`,
    },
    {
      title: "Pending Tasks",
      value: data.pendingTasks,
      icon: Clock,
      color: "text-amber-500",
      bg: "bg-amber-500/10",
      subtitle: `${data.inProgressTasks} in progress`,
    },
    {
      title: "Leave Requests",
      value: data.totalLeaves,
      icon: CalendarDays,
      color: "text-purple-500",
      bg: "bg-purple-500/10",
      subtitle: "all time",
    },
    {
      title: "Messages Sent",
      value: data.totalMessages,
      icon: MessageSquare,
      color: "text-cyan-500",
      bg: "bg-cyan-500/10",
      subtitle: "direct messages",
    },
    {
      title: "Announcements",
      value: data.totalAnnouncements,
      icon: Megaphone,
      color: "text-rose-500",
      bg: "bg-rose-500/10",
      subtitle: "posted",
    },
  ];

  // Task status pie data
  const taskStatusData = [
    { name: "Completed", value: data.completedTasks },
    { name: "In Progress", value: data.inProgressTasks },
    { name: "Pending", value: data.pendingTasks },
  ].filter(d => d.value > 0);

  // Priority bar data
  const priorityData = data.tasksByPriority.map(p => ({
    priority: p.priority.charAt(0).toUpperCase() + p.priority.slice(1),
    count: p.count,
    fill: PRIORITY_COLORS[p.priority] ?? "#6b7280",
  }));

  // Leave status bar data
  const leaveStatusData = data.leavesByStatus.map(l => ({
    status: l.status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
    count: l.count,
    fill: STATUS_COLORS[l.status] ?? "#6b7280",
  }));

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-display font-bold text-gradient">Analytics</h1>
        <p className="text-muted-foreground mt-1">System-wide overview — admin only</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map((card, i) => (
          <StatCard key={card.title} {...card} index={i} />
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* Task Completion Ring */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
        >
          <Card className="glass-card border-none bg-secondary/30 h-full">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">Task Completion</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-4">
              <CompletionRing rate={data.completionRate} />
              <div className="w-full space-y-2 text-sm">
                {taskStatusData.map((d, i) => (
                  <div key={d.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ background: TASK_PIE_COLORS[i] }}
                      />
                      <span className="text-muted-foreground">{d.name}</span>
                    </div>
                    <span className="font-semibold">{d.value}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Task Priority Bar */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.62 }}
        >
          <Card className="glass-card border-none bg-secondary/30 h-full">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">Tasks by Priority</CardTitle>
            </CardHeader>
            <CardContent>
              {priorityData.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">No tasks yet</p>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={priorityData} barCategoryGap="35%">
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="priority" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={28} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--secondary))" }} />
                    <Bar dataKey="count" name="Tasks" radius={[6, 6, 0, 0]}>
                      {priorityData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Leave Status Bar */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.69 }}
        >
          <Card className="glass-card border-none bg-secondary/30 h-full">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">Leave Requests by Status</CardTitle>
            </CardHeader>
            <CardContent>
              {leaveStatusData.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">No leave requests yet</p>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={leaveStatusData} barCategoryGap="35%" layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="status" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={90} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--secondary))" }} />
                    <Bar dataKey="count" name="Requests" radius={[0, 6, 6, 0]}>
                      {leaveStatusData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Footer note */}
      <p className="text-[11px] text-muted-foreground text-right">
        Data auto-refreshes every 30 seconds
      </p>
    </motion.div>
  );
}
