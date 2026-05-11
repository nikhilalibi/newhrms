import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/routes";
import type { Log, User } from "@shared/schema";

type LogWithUser = Log & { user: User };

export function useLogs() {
  return useQuery<LogWithUser[]>({
    queryKey: [api.logs.list.path],
    queryFn: async () => {
      const res = await fetch(api.logs.list.path);
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    }
  });
}
