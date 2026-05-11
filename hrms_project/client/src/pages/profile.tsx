import { useState, useMemo } from "react";
import { useUser } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck, Mail, Loader2, KeyRound, CheckCircle2, XCircle, Eye, EyeOff, Building2, Pencil, Cake, BadgeCheck, Briefcase } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const DEPARTMENTS = [
  "General",
  "Cyber Security",
  "Cyber Forensics",
  "Cyber Intelligence",
  "Human Resources",
  "Administration",
  "Operations",
  "Accounts",
];

function PasswordStrengthBar({ password }: { password: string }) {
  const checks = useMemo(() => ({
    length: password.length >= 8,
    letter: /[A-Za-z]/.test(password),
    number: /[0-9]/.test(password),
  }), [password]);

  const passed = Object.values(checks).filter(Boolean).length;
  const strength = passed === 0 ? null : passed === 1 ? "weak" : passed === 2 ? "fair" : "strong";
  const barColor = strength === "weak" ? "bg-red-500" : strength === "fair" ? "bg-yellow-500" : "bg-green-500";
  const barWidth = strength === "weak" ? "w-1/3" : strength === "fair" ? "w-2/3" : "w-full";

  if (!password) return null;

  return (
    <div className="space-y-2 mt-1">
      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-300 ${barColor} ${barWidth}`} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        <span className={`flex items-center gap-1 ${checks.length ? "text-green-500" : "text-muted-foreground"}`}>
          {checks.length ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
          8+ characters
        </span>
        <span className={`flex items-center gap-1 ${checks.letter ? "text-green-500" : "text-muted-foreground"}`}>
          {checks.letter ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
          Letter
        </span>
        <span className={`flex items-center gap-1 ${checks.number ? "text-green-500" : "text-muted-foreground"}`}>
          {checks.number ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
          Number
        </span>
      </div>
    </div>
  );
}

export default function Profile() {
  const { data: user } = useUser();
  const { toast } = useToast();
  const [passwords, setPasswords] = useState({ current: "", new: "", confirm: "" });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const isNewPasswordStrong = useMemo(() => {
    const p = passwords.new;
    return p.length >= 8 && /[A-Za-z]/.test(p) && /[0-9]/.test(p);
  }, [passwords.new]);

  const passwordsMatch = passwords.confirm === "" || passwords.new === passwords.confirm;
  const canSubmit =
    passwords.current.length > 0 &&
    isNewPasswordStrong &&
    passwords.new === passwords.confirm;

  const changePassword = useMutation({
    mutationFn: async (data: { currentPassword: string; newPassword: string }) => {
      const res = await fetch("/api/user/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "Failed to change password");
      return body;
    },
    onSuccess: () => {
      setPasswords({ current: "", new: "", confirm: "" });
      toast({ title: "Password changed successfully", description: "Your new password is active immediately." });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Failed to change password", description: err.message });
    },
  });

  const [editingDob, setEditingDob] = useState(false);
  const [selectedDob, setSelectedDob] = useState("");

  const updateDob = useMutation({
    mutationFn: async (dateOfBirth: string) => {
      const res = await apiRequest("PATCH", `/api/users/${user!.id}`, { dateOfBirth });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      setEditingDob(false);
      toast({ title: "Date of birth updated successfully" });
    },
    onError: () => {
      toast({ variant: "destructive", title: "Failed to update date of birth" });
    },
  });

  if (!user) return null;

  const canEditDepartment = ['admin', 'hr'].includes(user.role);
  const employeeId = (user as any).employeeId ?? null;
  const designation = (user as any).designation ?? null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    changePassword.mutate({ currentPassword: passwords.current, newPassword: passwords.new });
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-display font-bold text-gradient">Profile Settings</h1>
        <p className="text-muted-foreground mt-1">Manage your account details and security.</p>
      </div>

      {/* Profile Card */}
      <Card className="glass-card border-none bg-secondary/30 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-32 bg-gradient-to-r from-primary/20 via-blue-500/20 to-purple-500/20" />
        <CardContent className="pt-20 pb-8 px-8 flex flex-col sm:flex-row items-center sm:items-start gap-8 relative z-10">
          <div className="w-32 h-32 rounded-full bg-background border-4 border-card flex items-center justify-center text-4xl font-bold text-foreground shadow-2xl shrink-0">
            {user.name.charAt(0)}
          </div>
          <div className="flex-1 text-center sm:text-left pt-2">
            <h2 className="text-3xl font-display font-bold mb-2">{user.name}</h2>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-semibold uppercase tracking-wider mb-6">
              <ShieldCheck className="w-4 h-4" /> {user.role}
            </div>
            <div className="space-y-4">
              {/* Email */}
              <div className="flex items-center justify-center sm:justify-start gap-3 text-muted-foreground">
                <Mail className="w-5 h-5 opacity-70" />
                <span>{user.email}</span>
              </div>

              {/* Department — locked for regular users */}
              <div className="flex items-start justify-center sm:justify-start gap-3 text-muted-foreground">
                <Building2 className="w-5 h-5 opacity-70 mt-0.5 shrink-0" />
                {canEditDepartment ? (
                  <span className="text-sm text-muted-foreground italic">
                    {['manager', 'director'].includes(user.role) && (user as any).departments?.length > 0
                      ? `Departments: ${(user as any).departments.join(', ')}`
                      : `Department: ${user.department || 'General'}`
                    }{' '}
                    <span className="text-xs">(manage via Directory)</span>
                  </span>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {['manager', 'director'].includes(user.role) && (user as any).departments?.length > 0 ? (
                      <>
                        <span>{(user as any).departments.join(', ')}</span>
                        <span className="text-xs text-muted-foreground/60">Departments (Assigned by Admin/HR)</span>
                      </>
                    ) : (
                      <>
                        <span>{user.department || "General"}</span>
                        <span className="text-xs text-muted-foreground/60">Department (Assigned by Admin/HR)</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Employee ID — always read-only */}
              <div className="flex items-center justify-center sm:justify-start gap-3 text-muted-foreground">
                <BadgeCheck className="w-5 h-5 opacity-70" />
                <div className="flex flex-col gap-0.5">
                  <span>{employeeId ?? <span className="italic text-muted-foreground/50">Not assigned</span>}</span>
                  <span className="text-xs text-muted-foreground/60">Employee ID</span>
                </div>
              </div>

              {/* Designation — always read-only, assigned by HR/Admin */}
              <div className="flex items-center justify-center sm:justify-start gap-3 text-muted-foreground">
                <Briefcase className="w-5 h-5 opacity-70" />
                <div className="flex flex-col gap-0.5">
                  <span>{designation ?? <span className="italic text-muted-foreground/50">Not assigned</span>}</span>
                  <span className="text-xs text-muted-foreground/60">Designation (Assigned by HR)</span>
                </div>
              </div>

              {/* Date of Birth */}
              <div className="flex items-center justify-center sm:justify-start gap-3 text-muted-foreground">
                <Cake className="w-5 h-5 opacity-70" />
                {editingDob ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={selectedDob}
                      onChange={e => setSelectedDob(e.target.value)}
                      max={new Date().toISOString().split('T')[0]}
                      className="h-8 text-sm px-2 rounded-md bg-background/50 border border-border text-foreground outline-none focus:border-primary"
                      data-testid="input-dob"
                    />
                    <Button
                      size="sm"
                      onClick={() => {
                        if (selectedDob) updateDob.mutate(selectedDob);
                        else setEditingDob(false);
                      }}
                      disabled={updateDob.isPending}
                      className="h-8"
                      data-testid="btn-save-dob"
                    >
                      {updateDob.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "Save"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingDob(false)} className="h-8">
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span>
                      {(user as any).dateOfBirth
                        ? new Date((user as any).dateOfBirth + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
                        : <span className="italic text-muted-foreground/50">Not set</span>}
                    </span>
                    <button
                      onClick={() => { setSelectedDob((user as any).dateOfBirth || ""); setEditingDob(true); }}
                      className="text-muted-foreground/50 hover:text-primary transition-colors"
                      data-testid="btn-edit-dob"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Change Password Card */}
      <Card className="glass-panel border-none">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-primary" />
            Change Password
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Password must be at least 8 characters and contain a letter and a number.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Current Password */}
            <div className="space-y-2">
              <Label htmlFor="current-password">Current Password</Label>
              <div className="relative">
                <Input
                  id="current-password"
                  data-testid="input-current-password"
                  type={showCurrent ? "text" : "password"}
                  value={passwords.current}
                  onChange={e => setPasswords({ ...passwords, current: e.target.value })}
                  className="bg-background/50 pr-10"
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  tabIndex={-1}
                  aria-label="Toggle current password visibility"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div className="space-y-2">
              <Label htmlFor="new-password">New Password</Label>
              <div className="relative">
                <Input
                  id="new-password"
                  data-testid="input-new-password"
                  type={showNew ? "text" : "password"}
                  value={passwords.new}
                  onChange={e => setPasswords({ ...passwords, new: e.target.value })}
                  className="bg-background/50 pr-10"
                  placeholder="Enter your new password"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  tabIndex={-1}
                  aria-label="Toggle new password visibility"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <PasswordStrengthBar password={passwords.new} />
            </div>

            {/* Confirm Password */}
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirm New Password</Label>
              <div className="relative">
                <Input
                  id="confirm-password"
                  data-testid="input-confirm-password"
                  type={showConfirm ? "text" : "password"}
                  value={passwords.confirm}
                  onChange={e => setPasswords({ ...passwords, confirm: e.target.value })}
                  className={`bg-background/50 pr-10 ${!passwordsMatch ? "border-red-500 focus-visible:ring-red-500/20" : ""}`}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  tabIndex={-1}
                  aria-label="Toggle confirm password visibility"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {!passwordsMatch && (
                <p className="text-xs text-red-500 flex items-center gap-1">
                  <XCircle className="w-3 h-3" /> Passwords do not match
                </p>
              )}
              {passwordsMatch && passwords.confirm && passwords.new === passwords.confirm && (
                <p className="text-xs text-green-500 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Passwords match
                </p>
              )}
            </div>

            <Button
              type="submit"
              data-testid="btn-update-password"
              className="px-8"
              disabled={!canSubmit || changePassword.isPending}
            >
              {changePassword.isPending ? (
                <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Updating...</>
              ) : (
                "Update Password"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
}
