import { useAttendance, useMarkAttendance } from "@/hooks/use-attendance";
import { useUser } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle, Clock } from "lucide-react";

export default function Attendance() {
  const { data: user } = useUser();
  const { data: records = [], isLoading } = useAttendance();
  const { mutate: markAttendance, isPending } = useMarkAttendance();

  if (!user) return null;

  const today = format(new Date(), 'yyyy-MM-dd');
  
  // My attendance records
  const myRecords = records.filter(r => r.staffId === user.id);
  const hasMarkedToday = myRecords.some(r => r.date === today);

  const handleMark = () => {
    markAttendance({ staffId: user.id, date: today, status: 'present' });
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-display font-bold text-gradient">Attendance</h1>
        <p className="text-muted-foreground mt-1">Track daily presence.</p>
      </div>

      {user.role === 'staff' && (
        <Card className="glass-card border-none bg-primary/5 border border-primary/20">
          <CardContent className="flex flex-col sm:flex-row items-center justify-between p-8 gap-6">
            <div>
              <h2 className="text-xl font-display font-semibold mb-2">Today's Status</h2>
              <p className="text-muted-foreground text-sm">{format(new Date(), 'EEEE, MMMM do, yyyy')}</p>
            </div>
            
            {hasMarkedToday ? (
              <div className="flex items-center gap-2 text-green-500 bg-green-500/10 px-6 py-3 rounded-full font-medium">
                <CheckCircle className="w-5 h-5" /> Present Today
              </div>
            ) : (
              <Button 
                size="lg" 
                className="bg-primary hover:bg-primary/90 text-white rounded-xl shadow-lg shadow-primary/20"
                onClick={handleMark}
                disabled={isPending}
              >
                {isPending ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Clock className="w-5 h-5 mr-2" />}
                Mark Present
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-border/50">
          <h3 className="font-semibold text-lg">{user.role === 'staff' ? 'My Attendance History' : 'Staff Attendance'}</h3>
        </div>
        
        {isLoading ? (
          <div className="p-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
        ) : records.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">No records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-secondary/50">
                <tr>
                  <th className="px-6 py-4 font-medium">Date</th>
                  {user.role !== 'staff' && <th className="px-6 py-4 font-medium">Staff Member</th>}
                  <th className="px-6 py-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {(user.role === 'staff' ? myRecords : records).map((record) => (
                  <tr key={record.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-6 py-4 font-medium">{format(new Date(record.date), 'MMM dd, yyyy')}</td>
                    {user.role !== 'staff' && (
                      <td className="px-6 py-4">{record.staff?.name}</td>
                    )}
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 capitalize">
                        {record.status}
                      </span>
                    </td>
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
