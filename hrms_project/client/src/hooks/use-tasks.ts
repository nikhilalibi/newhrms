import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import type { Task, InsertTask, User } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";

type TaskWithUsers = Task & { assigner: User; assignee: User };

export type AssignableUser = Pick<User, 'id' | 'name' | 'role' | 'department' | 'status'>;

export interface TaskRemark {
  id: number;
  taskId: number;
  userId: number;
  message: string;
  createdAt: string;
  userName: string;
  userRole: string;
}

export function useTaskAssignees(enabled: boolean) {
  return useQuery<AssignableUser[]>({
    queryKey: ['/api/tasks/assignees'],
    queryFn: async () => {
      const res = await fetch('/api/tasks/assignees', { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to load assignable users');
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.filter(
        (u: any) =>
          u &&
          typeof u.id === 'number' &&
          u.id > 0 &&
          typeof u.name === 'string' &&
          u.name.trim().length > 0 &&
          u.status === 'active'
      );
    },
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}

export interface TaskSummary {
  overdue: number;
  dueToday: number;
  dueSoon: number;
  escalated: number;
}

export function useTaskSummary() {
  return useQuery<TaskSummary>({
    queryKey: ['/api/dashboard/task-summary'],
    queryFn: async () => {
      const res = await fetch('/api/dashboard/task-summary', { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch task summary');
      return res.json();
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function useTasks() {
  return useQuery<TaskWithUsers[]>({
    queryKey: [api.tasks.list.path],
    queryFn: async () => {
      const res = await fetch(api.tasks.list.path, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch tasks');
      return res.json();
    },
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (data: InsertTask) => {
      const res = await fetch(api.tasks.create.path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        credentials: 'include',
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ message: 'Failed to create task' }));
        throw new Error(errBody.message || 'Failed to create task');
      }
      return res.json() as Promise<Task>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      toast({ title: 'Task Created', description: 'Task has been assigned successfully.' });
    },
    onError: (err) => {
      toast({ variant: 'destructive', title: 'Task Creation Failed', description: err.message });
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<InsertTask> & { id: number }) => {
      const url = buildUrl(api.tasks.update.path, { id });
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
        credentials: 'include',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: 'Failed to update task' }));
        throw new Error(body.message || 'Failed to update task');
      }
      return res.json() as Promise<Task>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      toast({ title: 'Task Updated', description: 'Task updated successfully.' });
    },
    onError: (err: Error) => {
      toast({ variant: 'destructive', title: 'Update Failed', description: err.message });
    },
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/tasks/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: 'Failed to delete task' }));
        throw new Error(body.message || 'Failed to delete task');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      toast({ title: 'Task Deleted', description: 'The task has been removed.' });
    },
    onError: (err: Error) => {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err.message });
    },
  });
}

export function useTaskRemarks(taskId: number | null) {
  return useQuery<TaskRemark[]>({
    queryKey: ['/api/tasks/remarks', taskId],
    queryFn: async () => {
      const res = await fetch(`/api/tasks/${taskId}/remarks`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch remarks');
      return res.json();
    },
    enabled: taskId !== null,
    staleTime: 10_000,
  });
}

export function useCreateRemark(taskId: number) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (message: string) => {
      const res = await fetch(`/api/tasks/${taskId}/remarks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
        credentials: 'include',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: 'Failed to add remark' }));
        throw new Error(body.message || 'Failed to add remark');
      }
      return res.json() as Promise<TaskRemark>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/tasks/remarks', taskId] });
    },
    onError: (err: Error) => {
      toast({ variant: 'destructive', title: 'Failed to add remark', description: err.message });
    },
  });
}
