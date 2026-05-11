import { useLogs } from "@/hooks/use-logs";
import { useUser } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { Loader2, ShieldAlert } from "lucide-react";

export default function Logs() {
  const { data: user } = useUser();
  const { data: logs = [], isLoading } = useLogs();

  if (!user || user.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-destructive">
        <ShieldAlert className="w-16 h-16 mb-4 opacity-50" />
        <h2 className="text-2xl font-bold font-display">Access Denied</h2>
        <p className="text-muted-foreground">You do not have permission to view system logs.</p>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-display font-bold text-gradient">System Logs</h1>
        <p className="text-muted-foreground mt-1">Audit trail of platform activities.</p>
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">No logs found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-secondary/50">
                <tr>
                  <th className="px-6 py-4 font-medium">Timestamp</th>
                  <th className="px-6 py-4 font-medium">User</th>
                  <th className="px-6 py-4 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-secondary/20 transition-colors font-mono text-xs">
                    <td className="px-6 py-4 text-muted-foreground">
                      {log.timestamp ? format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm:ss') : '-'}
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-primary font-sans font-medium">{log.user?.email}</span>
                    </td>
                    <td className="px-6 py-4 text-gray-300">{log.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.div>
  );
}
