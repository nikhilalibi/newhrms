import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import type { LeaveRequest, InsertLeaveRequest, User, CompOffRequest } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";

type LeaveWithStaff = LeaveRequest & { staff: User };
type CompOffWithUser = CompOffRequest & { user?: User };
type LeaveStatus = 'pending' | 'pending_manager' | 'pending_hr' | 'approved' | 'rejected';

export function useLeaveRequests() {
  return useQuery<LeaveWithStaff[]>({
    queryKey: [api.leaveRequests.list.path],
    queryFn: async () => {
      const res = await fetch(api.leaveRequests.list.path);
      if (!res.ok) throw new Error("Failed to fetch leave requests");
      return res.json();
    }
  });
}

export function useLeaveBalance() {
  return useQuery<{ casualLeave: number; sickLeave: number; compOff: number }>({
    queryKey: ['/api/leave-balance'],
    queryFn: async () => {
      const res = await fetch('/api/leave-balance');
      if (!res.ok) throw new Error("Failed to fetch leave balance");
      return res.json();
    }
  });
}

export function useCreateLeaveRequest() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (data: InsertLeaveRequest) => {
      const res = await fetch(api.leaveRequests.create.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to submit leave request");
      }
      return res.json() as Promise<LeaveRequest>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.leaveRequests.list.path] });
      queryClient.invalidateQueries({ queryKey: ['/api/leave-balance'] });
      toast({ title: "Request Submitted", description: "Leave request sent for manager approval." });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  });
}

export function useUpdateLeaveStatus() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: LeaveStatus }) => {
      const url = buildUrl(api.leaveRequests.updateStatus.path, { id });
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to update status");
      }
      return res.json() as Promise<LeaveRequest>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.leaveRequests.list.path] });
      queryClient.invalidateQueries({ queryKey: ['/api/leaves/department'] });
      queryClient.invalidateQueries({ queryKey: ['/api/leave-balance'] });
      toast({ title: "Status Updated", description: "Leave request status updated." });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Action failed", description: err.message });
    }
  });
}

export function useCompOffRequests() {
  return useQuery<CompOffWithUser[]>({
    queryKey: ['/api/comp-off-requests'],
    queryFn: async () => {
      const res = await fetch('/api/comp-off-requests');
      if (!res.ok) throw new Error("Failed to fetch comp off requests");
      return res.json();
    }
  });
}

export function useCreateCompOffRequest() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (data: { reason: string }) => {
      const res = await fetch('/api/comp-off-requests', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to submit comp off request");
      }
      return res.json() as Promise<CompOffRequest>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/comp-off-requests'] });
      toast({ title: "Comp Off Submitted", description: "Your comp off request has been sent to HR." });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  });
}

export function useUpdateCompOffStatus() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: 'approved' | 'rejected' }) => {
      const res = await fetch(`/api/comp-off-requests/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to update comp off request");
      }
      return res.json() as Promise<CompOffRequest>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/comp-off-requests'] });
      toast({ title: "Updated", description: "Comp off request has been updated." });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Action failed", description: err.message });
    }
  });
}
