import { useState } from "react";
import {
  useLeaveRequests, useCreateLeaveRequest, useUpdateLeaveStatus,
  useLeaveBalance, useCompOffRequests, useCreateCompOffRequest, useUpdateCompOffStatus
} from "@/hooks/use-leaves";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Loader2, Check, X, Building2, Users, Clock, AlertCircle, Calendar, Briefcase } from "lucide-react";
import type { LeaveRequest, User, CompOffRequest } from "@shared/schema";

type LeaveWithStaff = LeaveRequest & { staff: User };
type CompOffWithUser = CompOffRequest & { user?: User };

// ─── Status helpers ─────────────────────────────────────────────────────────

function getStatusColor(status: string) {
  if (status === 'approved') return 'bg-green-500/20 text-green-400';
  if (status === 'rejected') return 'bg-red-500/20 text-red-400';
  if (status === 'pending_hr') return 'bg-blue-500/20 text-blue-400';
  if (status === 'pending_director') return 'bg-purple-500/20 text-purple-400';
  if (status === 'pending_manager' || status === 'pending') return 'bg-orange-500/20 text-orange-400';
  return 'bg-orange-500/20 text-orange-400';
}

function getStatusLabel(status: string) {
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'pending_hr') return 'Pending HR Approval';
  if (status === 'pending_director') return 'Pending Director Approval';
  if (status === 'pending_manager' || status === 'pending') return 'Pending Manager Approval';
  return status;
}

function getStatusIcon(status: string) {
  if (status === 'approved') return <Check className="w-3 h-3" />;
  if (status === 'rejected') return <X className="w-3 h-3" />;
  return <Clock className="w-3 h-3" />;
}

function getLeaveTypeLabel(type: string) {
  if (type === 'casual_leave') return 'Casual Leave';
  if (type === 'sick_leave') return 'Sick Leave';
  if (type === 'comp_off') return 'Comp Off';
  return type;
}

function getLeaveTypeBadge(type: string) {
  if (type === 'casual_leave') return 'bg-violet-500/20 text-violet-400';
  if (type === 'sick_leave') return 'bg-cyan-500/20 text-cyan-400';
  if (type === 'comp_off') return 'bg-amber-500/20 text-amber-400';
  return 'bg-secondary text-muted-foreground';
}

// ─── Leave Balance Card ─────────────────────────────────────────────────────

function LeaveBalanceCard({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className={`glass-panel rounded-xl p-4 flex flex-col items-center justify-center gap-1 border border-border/40`}>
      <span className={`text-3xl font-bold ${color}`}>{count}</span>
      <span className="text-xs text-muted-foreground text-center">{label}</span>
    </div>
  );
}

// ─── Leave table ─────────────────────────────────────────────────────────────

function LeaveTable({
  rows,
  showEmployee,
  viewerRole,
  viewerUserId,
  onAction,
}: {
  rows: LeaveWithStaff[];
  showEmployee: boolean;
  viewerRole: string;
  viewerUserId?: number;
  onAction?: (id: number, status: string) => void;
}) {
  if (rows.length === 0) {
    return <div className="p-12 text-center text-muted-foreground">No leave requests found.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="text-xs text-muted-foreground uppercase bg-secondary/50">
          <tr>
            {showEmployee && <th className="px-6 py-4 font-medium">Employee</th>}
            <th className="px-6 py-4 font-medium">Dates</th>
            <th className="px-6 py-4 font-medium">Type</th>
            <th className="px-6 py-4 font-medium">Reason</th>
            <th className="px-6 py-4 font-medium">Status</th>
            {(viewerRole === 'hr' || viewerRole === 'manager' || viewerRole === 'admin' || viewerRole === 'director') && (
              <th className="px-6 py-4 font-medium text-right">Actions</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map(req => {
            const isPendingManager = req.status === 'pending_manager' || req.status === 'pending';
            const isPendingHR = req.status === 'pending_hr';
            const isPendingDirector = req.status === 'pending_director';
            const isProcessed = req.status === 'approved' || req.status === 'rejected';

            return (
              <tr
                key={req.id}
                className="hover:bg-secondary/20 transition-colors"
                data-testid={`row-leave-${req.id}`}
              >
                {showEmployee && (
                  <td className="px-6 py-4 font-medium">{req.staff?.name}</td>
                )}
                <td className="px-6 py-4 whitespace-nowrap">
                  {format(new Date(req.startDate), 'MMM d')} – {format(new Date(req.endDate), 'MMM d, yyyy')}
                </td>
                <td className="px-6 py-4">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${getLeaveTypeBadge(req.leaveType || 'casual_leave')}`}>
                    {getLeaveTypeLabel(req.leaveType || 'casual_leave')}
                  </span>
                </td>
                <td className="px-6 py-4 max-w-[200px] truncate text-muted-foreground" title={req.reason}>
                  {req.reason}
                </td>
                <td className="px-6 py-4">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${getStatusColor(req.status)}`}
                    data-testid={`status-leave-${req.id}`}
                  >
                    {getStatusIcon(req.status)}
                    {getStatusLabel(req.status)}
                  </span>
                </td>

                {/* ── HR / Admin actions ── */}
                {(viewerRole === 'hr' || viewerRole === 'admin') && (
                  <td className="px-6 py-4 text-right">
                    {isProcessed ? (
                      <span className="text-xs text-muted-foreground">Processed</span>
                    ) : isPendingManager ? (
                      <div className="flex items-center justify-end gap-1.5 text-xs text-amber-500/80">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Waiting for Manager</span>
                      </div>
                    ) : isPendingHR ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="icon" variant="ghost"
                          className="h-8 w-8 text-green-500 hover:bg-green-500/20 hover:text-green-400"
                          onClick={() => onAction?.(req.id, 'approved')}
                          data-testid={`btn-approve-${req.id}`}
                          title="Approve"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon" variant="ghost"
                          className="h-8 w-8 text-red-500 hover:bg-red-500/20 hover:text-red-400"
                          onClick={() => onAction?.(req.id, 'rejected')}
                          data-testid={`btn-reject-${req.id}`}
                          title="Reject"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : null}
                  </td>
                )}

                {/* ── Manager actions ── */}
                {viewerRole === 'manager' && (
                  <td className="px-6 py-4 text-right">
                    {isProcessed || isPendingHR ? (
                      <span className="text-xs text-muted-foreground">
                        {isPendingHR ? 'Sent to HR' : 'Processed'}
                      </span>
                    ) : isPendingManager && viewerUserId !== req.staffId ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="icon" variant="ghost"
                          className="h-8 w-8 text-green-500 hover:bg-green-500/20 hover:text-green-400"
                          onClick={() => onAction?.(req.id, 'pending_hr')}
                          data-testid={`btn-approve-${req.id}`}
                          title="Forward to HR"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon" variant="ghost"
                          className="h-8 w-8 text-red-500 hover:bg-red-500/20 hover:text-red-400"
                          onClick={() => onAction?.(req.id, 'rejected')}
                          data-testid={`btn-reject-${req.id}`}
                          title="Reject"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : viewerUserId === req.staffId ? (
                      <span className="text-xs text-muted-foreground italic">Own request</span>
                    ) : null}
                  </td>
                )}

                {/* ── Director actions ── */}
                {viewerRole === 'director' && (
                  <td className="px-6 py-4 text-right">
                    {isProcessed ? (
                      <span className="text-xs text-muted-foreground">Processed</span>
                    ) : isPendingDirector && viewerUserId !== req.staffId ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="icon" variant="ghost"
                          className="h-8 w-8 text-green-500 hover:bg-green-500/20 hover:text-green-400"
                          onClick={() => onAction?.(req.id, 'approved')}
                          data-testid={`btn-approve-${req.id}`}
                          title="Approve"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon" variant="ghost"
                          className="h-8 w-8 text-red-500 hover:bg-red-500/20 hover:text-red-400"
                          onClick={() => onAction?.(req.id, 'rejected')}
                          data-testid={`btn-reject-${req.id}`}
                          title="Reject"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : isPendingManager || isPendingHR ? (
                      <span className="text-xs text-muted-foreground italic">In approval flow</span>
                    ) : viewerUserId === req.staffId ? (
                      <span className="text-xs text-muted-foreground italic">Own request</span>
                    ) : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Comp Off Tab ────────────────────────────────────────────────────────────

function CompOffTab({ user }: { user: User }) {
  const { data: requests = [], isLoading } = useCompOffRequests();
  const { mutate: createRequest, isPending: isCreating } = useCreateCompOffRequest();
  const { mutate: updateStatus } = useUpdateCompOffStatus();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [reason, setReason] = useState('');

  const canApply = user.role === 'staff' || user.role === 'manager';
  const isHRorAdmin = user.role === 'hr' || user.role === 'admin';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createRequest({ reason }, {
      onSuccess: () => {
        setIsDialogOpen(false);
        setReason('');
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {isHRorAdmin
            ? 'Review and manage employee comp off requests.'
            : 'Apply for compensatory leave for overtime worked.'}
        </p>
        {canApply && (
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl"
                data-testid="btn-apply-compoff"
              >
                <Plus className="w-4 h-4 mr-2" /> Apply Comp Off
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-card border-border sm:max-w-[450px]">
              <DialogHeader>
                <DialogTitle>Apply for Compensatory Leave</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Reason for Comp Off</Label>
                  <Textarea
                    required
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    className="bg-secondary/50 border-border"
                    rows={4}
                    placeholder="Describe the overtime work or reason for compensatory leave..."
                    data-testid="input-compoff-reason"
                  />
                </div>
                <DialogFooter className="pt-2">
                  <Button type="submit" disabled={isCreating} className="w-full" data-testid="btn-submit-compoff">
                    {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit Request"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : (requests as CompOffWithUser[]).length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">No comp off requests found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-secondary/50">
                <tr>
                  {isHRorAdmin && <th className="px-6 py-4 font-medium">Employee</th>}
                  <th className="px-6 py-4 font-medium">Reason</th>
                  <th className="px-6 py-4 font-medium">Date</th>
                  <th className="px-6 py-4 font-medium">Status</th>
                  {isHRorAdmin && <th className="px-6 py-4 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {(requests as CompOffWithUser[]).map(req => (
                  <tr key={req.id} className="hover:bg-secondary/20 transition-colors">
                    {isHRorAdmin && (
                      <td className="px-6 py-4 font-medium">{req.user?.name ?? `User #${req.userId}`}</td>
                    )}
                    <td className="px-6 py-4 max-w-[240px] truncate text-muted-foreground" title={req.reason}>
                      {req.reason}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                      {req.createdAt ? format(new Date(req.createdAt), 'MMM d, yyyy') : '-'}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${getStatusColor(req.status)}`}>
                        {getStatusIcon(req.status)}
                        <span className="capitalize">{req.status}</span>
                      </span>
                    </td>
                    {isHRorAdmin && (
                      <td className="px-6 py-4 text-right">
                        {req.status !== 'pending' ? (
                          <span className="text-xs text-muted-foreground">Processed</span>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="icon" variant="ghost"
                              className="h-8 w-8 text-green-500 hover:bg-green-500/20 hover:text-green-400"
                              onClick={() => updateStatus({ id: req.id, status: 'approved' })}
                              data-testid={`btn-approve-compoff-${req.id}`}
                              title="Approve"
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon" variant="ghost"
                              className="h-8 w-8 text-red-500 hover:bg-red-500/20 hover:text-red-400"
                              onClick={() => updateStatus({ id: req.id, status: 'rejected' })}
                              data-testid={`btn-reject-compoff-${req.id}`}
                              title="Reject"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Leaves() {
  const { data: user } = useUser();
  const { data: requests = [], isLoading } = useLeaveRequests();
  const { data: balance } = useLeaveBalance();
  const { mutate: createRequest, isPending: isCreating } = useCreateLeaveRequest();
  const { mutate: updateStatus } = useUpdateLeaveStatus();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [formData, setFormData] = useState({
    startDate: "",
    endDate: "",
    reason: "",
    leaveType: "casual_leave",
  });
  const [holidayWarning, setHolidayWarning] = useState<string | null>(null);

  async function checkHolidayDate(date: string) {
    if (!date) { setHolidayWarning(null); return; }
    try {
      const r = await fetch(`/api/holidays/check-date?date=${date}`, { credentials: "include" });
      const data = await r.json();
      if (data.isHoliday) {
        setHolidayWarning(`${date} is a public holiday: ${data.holiday.holidayName}`);
      } else {
        setHolidayWarning(null);
      }
    } catch { setHolidayWarning(null); }
  }

  const { data: deptLeaves = [], isLoading: isLoadingDept } = useQuery<LeaveWithStaff[]>({
    queryKey: ['/api/leaves/department'],
    enabled: user?.role === 'manager',
  });

  if (!user) return null;

  const isStaffLike = user.role === 'staff' || user.role === 'manager';
  const canApplyLeave = user.role === 'staff' || user.role === 'manager' || user.role === 'hr';

  const visibleRequests: LeaveWithStaff[] = isStaffLike
    ? (requests as LeaveWithStaff[]).filter(r => r.staffId === user.id)
    : (requests as LeaveWithStaff[]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createRequest({
      staffId: user.id,
      startDate: formData.startDate,
      endDate: formData.endDate,
      reason: formData.reason,
      leaveType: formData.leaveType,
      status: "pending_manager",
    }, {
      onSuccess: () => {
        setIsDialogOpen(false);
        setFormData({ startDate: "", endDate: "", reason: "", leaveType: "casual_leave" });
      }
    });
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Leave Management</h1>
          <p className="text-muted-foreground mt-1">Manage time off, leave requests, and comp off.</p>
        </div>

        {canApplyLeave && (
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl"
                data-testid="btn-apply-leave"
              >
                <Plus className="w-5 h-5 mr-2" /> Apply for Leave
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-card border-border sm:max-w-[500px]" onOpenAutoFocus={() => setHolidayWarning(null)}>
              <DialogHeader>
                <DialogTitle>Leave Application</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Leave Type</Label>
                  <Select
                    value={formData.leaveType}
                    onValueChange={v => setFormData({ ...formData, leaveType: v })}
                  >
                    <SelectTrigger className="bg-secondary/50 border-border" data-testid="select-leave-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="casual_leave">
                        Casual Leave {balance ? `(${balance.casualLeave} remaining)` : ''}
                      </SelectItem>
                      <SelectItem value="sick_leave">
                        Sick Leave {balance ? `(${balance.sickLeave} remaining)` : ''}
                      </SelectItem>
                      <SelectItem value="comp_off">
                        Comp Off {balance ? `(${balance.compOff} remaining)` : ''}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Start Date</Label>
                    <Input
                      type="date" required value={formData.startDate}
                      onChange={e => {
                        setFormData({ ...formData, startDate: e.target.value });
                        checkHolidayDate(e.target.value);
                      }}
                      className="bg-secondary/50 border-border"
                      data-testid="input-leave-start"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>End Date</Label>
                    <Input
                      type="date" required value={formData.endDate}
                      onChange={e => setFormData({ ...formData, endDate: e.target.value })}
                      className="bg-secondary/50 border-border"
                      data-testid="input-leave-end"
                    />
                  </div>
                </div>
                {holidayWarning && (
                  <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-500/10 border border-amber-500/25 rounded-xl text-amber-700 dark:text-amber-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="text-[12px]">
                      <span className="font-semibold">Holiday Warning: </span>{holidayWarning}. Consider adjusting your dates.
                    </p>
                  </div>
                )}
                <div className="space-y-2">
                  <Label>Reason</Label>
                  <Textarea
                    required value={formData.reason}
                    onChange={e => setFormData({ ...formData, reason: e.target.value })}
                    className="bg-secondary/50 border-border" rows={4}
                    placeholder="Please provide details..."
                    data-testid="input-leave-reason"
                  />
                </div>
                <DialogFooter className="pt-4">
                  <Button type="submit" disabled={isCreating} className="w-full" data-testid="btn-submit-leave">
                    {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit Request"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Leave Balance — Staff, Manager & HR */}
      {(user.role === 'staff' || user.role === 'manager' || user.role === 'hr') && balance && (
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
            <Calendar className="w-4 h-4" /> Leave Balance
          </h2>
          <div className="grid grid-cols-3 gap-4">
            <LeaveBalanceCard
              label="Casual Leave"
              count={balance.casualLeave}
              color={balance.casualLeave > 0 ? 'text-violet-400' : 'text-red-400'}
            />
            <LeaveBalanceCard
              label="Sick Leave"
              count={balance.sickLeave}
              color={balance.sickLeave > 0 ? 'text-cyan-400' : 'text-red-400'}
            />
            <LeaveBalanceCard
              label="Comp Off"
              count={balance.compOff}
              color={balance.compOff > 0 ? 'text-amber-400' : 'text-muted-foreground'}
            />
          </div>
        </div>
      )}

      {/* Tabs */}
      <Tabs defaultValue="leaves">
        <TabsList className="mb-4">
          <TabsTrigger value="leaves" className="flex items-center gap-2">
            <Calendar className="w-4 h-4" /> Leave Requests
          </TabsTrigger>
          <TabsTrigger value="compoff" className="flex items-center gap-2">
            <Briefcase className="w-4 h-4" /> Comp Off Requests
          </TabsTrigger>
        </TabsList>

        {/* ── Leave Requests Tab ── */}
        <TabsContent value="leaves" className="space-y-6">
          {/* My Leave Requests (for staff + manager own) */}
          <div>
            {user.role === 'manager' && (
              <h2 className="text-base font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                <Users className="w-4 h-4" /> My Leave Requests
              </h2>
            )}
            <div className="glass-panel rounded-2xl overflow-hidden">
              {isLoading ? (
                <div className="p-12 flex justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <LeaveTable
                  rows={visibleRequests}
                  showEmployee={!isStaffLike}
                  viewerRole={user.role}
                  viewerUserId={user.id}
                  onAction={(id, status) => updateStatus({ id, status: status as any })}
                />
              )}
            </div>
          </div>

          {/* Department Leave Requests — Manager only */}
          {user.role === 'manager' && (
            <div>
              <h2 className="text-base font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                Department Leave Requests
                <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                  {user.department || "General"}
                </span>
              </h2>
              <div className="glass-panel rounded-2xl overflow-hidden">
                {isLoadingDept ? (
                  <div className="p-12 flex justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <LeaveTable
                    rows={deptLeaves}
                    showEmployee={true}
                    viewerRole="manager"
                    viewerUserId={user.id}
                    onAction={(id, status) => updateStatus({ id, status: status as any })}
                  />
                )}
              </div>
            </div>
          )}
        </TabsContent>

        {/* ── Comp Off Tab ── */}
        <TabsContent value="compoff">
          <CompOffTab user={user} />
        </TabsContent>
      </Tabs>
    </motion.div>
  );
}
