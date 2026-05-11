import { useState } from "react";
import { useUsers, useCreateUser, useUpdateUser } from "@/hooks/use-users";
import { useUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { motion } from "framer-motion";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Loader2, Building2, BadgeCheck, Briefcase, Mail } from "lucide-react";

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

function roleColor(role: string) {
  if (role === "admin") return "bg-purple-500/20 text-purple-400";
  if (role === "director") return "bg-amber-500/20 text-amber-400";
  if (role === "hr") return "bg-pink-500/20 text-pink-400";
  if (role === "manager") return "bg-green-500/20 text-green-400";
  return "bg-blue-500/20 text-blue-400";
}

const isMultiDeptRole = (role: string) => ['manager', 'director'].includes(role);

export default function Users() {
  const { data: currentUser } = useUser();
  const { data: users = [], isLoading } = useUsers();
  const { mutate: createUser, isPending: isCreating } = useCreateUser();
  const { mutate: updateUser } = useUpdateUser();
  const { toast } = useToast();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: "", email: "", password: "", role: "staff",
    department: "General",
    departments: ["General"] as string[],
    dateOfBirth: "", employeeId: "", designation: ""
  });
  const [emailEditUser, setEmailEditUser] = useState<{ id: number; name: string; currentEmail: string } | null>(null);
  const [newEmailValue, setNewEmailValue] = useState("");
  const [isEmailUpdating, setIsEmailUpdating] = useState(false);

  if (!currentUser || !['admin', 'hr'].includes(currentUser.role)) {
    return <div className="p-8 text-center text-red-500">Access Denied</div>;
  }

  const isAdmin = currentUser.role === 'admin';
  const isHR = currentUser.role === 'hr';

  const requiresEmployeeId = formData.role !== 'admin';
  const requiresDesignation = formData.role !== 'admin';

  const handleRoleChange = (newRole: string) => {
    if (isMultiDeptRole(newRole)) {
      // Keep existing selection or default to current single department
      setFormData(prev => ({
        ...prev,
        role: newRole,
        departments: prev.departments.length > 0 ? prev.departments : [prev.department],
      }));
    } else {
      // Single dept: reset to first selected or "General"
      const single = formData.departments[0] || formData.department || "General";
      setFormData(prev => ({ ...prev, role: newRole, department: single, departments: [single] }));
    }
  };

  const toggleDepartment = (dept: string) => {
    setFormData(prev => {
      const already = prev.departments.includes(dept);
      const updated = already
        ? prev.departments.filter(d => d !== dept)
        : [...prev.departments, dept];
      return { ...prev, departments: updated };
    });
  };

  const deleteUser = async (userId: number, userName: string) => {
    if (!window.confirm(`Delete ${userName}? This cannot be undone.`)) return;
    try {
      await apiRequest("DELETE", `/api/users/${userId}`);
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "User deleted", description: `${userName} has been removed.` });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (requiresEmployeeId && !formData.employeeId.trim()) {
      toast({ variant: "destructive", title: "Employee ID required", description: "Please enter an Employee ID for this user." });
      return;
    }
    if (requiresDesignation && !formData.designation.trim()) {
      toast({ variant: "destructive", title: "Designation required", description: "Please enter a designation for this user." });
      return;
    }

    const isMulti = isMultiDeptRole(formData.role);
    const finalDepts = isMulti ? formData.departments : [formData.department];

    if (isMulti && finalDepts.length === 0) {
      toast({ variant: "destructive", title: "Department required", description: "Please select at least one department." });
      return;
    }

    createUser({
      name: formData.name,
      email: formData.email,
      password: formData.password,
      role: formData.role,
      department: finalDepts[0] || "General",
      departments: finalDepts,
      status: 'active',
      ...(formData.dateOfBirth ? { dateOfBirth: formData.dateOfBirth } : {}),
      ...(formData.employeeId.trim() ? { employeeId: formData.employeeId.trim() } : {}),
      ...(formData.designation.trim() ? { designation: formData.designation.trim() } : {}),
    } as any, {
      onSuccess: () => {
        setIsDialogOpen(false);
        setFormData({ name: "", email: "", password: "", role: "staff", department: "General", departments: ["General"], dateOfBirth: "", employeeId: "", designation: "" });
      }
    });
  };

  const toggleStatus = (id: number, currentStatus: string) => {
    updateUser({ id, status: currentStatus === 'active' ? 'blocked' : 'active' });
  };

  const handleEmailUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailEditUser) return;
    setIsEmailUpdating(true);
    try {
      await apiRequest("PUT", `/api/users/${emailEditUser.id}/email`, { email: newEmailValue });
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Email updated", description: `${emailEditUser.name}'s email has been changed.` });
      setEmailEditUser(null);
      setNewEmailValue("");
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    } finally {
      setIsEmailUpdating(false);
    }
  };

  const getDepartmentLabel = (u: any) => {
    if (isMultiDeptRole(u.role) && u.departments && u.departments.length > 0) {
      return u.departments.join(', ');
    }
    return u.department || "General";
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold text-gradient">Directory</h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-muted-foreground">Manage portal access and roles.</p>
            {isHR && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-pink-500/20 text-pink-400 border border-pink-500/30">
                HR Access Enabled
              </span>
            )}
          </div>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl"
              data-testid="btn-open-add-user"
            >
              <Plus className="w-5 h-5 mr-2" /> Add User
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-card border-border sm:max-w-[400px] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Register New User</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input
                  required
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="bg-secondary/50 border-border"
                  data-testid="input-user-name"
                />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  required
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="bg-secondary/50 border-border"
                  data-testid="input-user-email"
                />
              </div>
              <div className="space-y-2">
                <Label>Temporary Password</Label>
                <Input
                  type="password"
                  required
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  className="bg-secondary/50 border-border"
                  data-testid="input-user-password"
                />
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <Select
                  required
                  value={formData.role}
                  onValueChange={handleRoleChange}
                >
                  <SelectTrigger className="bg-secondary/50 border-border" data-testid="select-user-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="staff">Staff</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="hr">HR</SelectItem>
                    <SelectItem value="director">Director</SelectItem>
                    {isAdmin && <SelectItem value="admin">Admin</SelectItem>}
                  </SelectContent>
                </Select>
              </div>

              {/* Department — single select for staff/admin/hr, multi-select for manager/director */}
              <div className="space-y-2">
                <Label>
                  Department
                  {isMultiDeptRole(formData.role) && (
                    <span className="ml-1 text-xs text-muted-foreground">(select multiple)</span>
                  )}
                </Label>
                {isMultiDeptRole(formData.role) ? (
                  <div
                    className="rounded-lg border border-border bg-secondary/50 p-2 max-h-40 overflow-y-auto space-y-1"
                    data-testid="multi-select-departments"
                  >
                    {DEPARTMENTS.map(d => (
                      <label key={d} className="flex items-center gap-2.5 px-2 py-1.5 rounded cursor-pointer hover:bg-secondary/80 transition-colors text-sm">
                        <input
                          type="checkbox"
                          checked={formData.departments.includes(d)}
                          onChange={() => toggleDepartment(d)}
                          className="w-4 h-4 rounded accent-primary"
                        />
                        <span>{d}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <Select
                    required
                    value={formData.department}
                    onValueChange={v => setFormData({ ...formData, department: v, departments: [v] })}
                  >
                    <SelectTrigger className="bg-secondary/50 border-border" data-testid="select-user-department">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEPARTMENTS.map(d => (
                        <SelectItem key={d} value={d}>{d}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="space-y-2">
                <Label>
                  Employee ID{" "}
                  {requiresEmployeeId
                    ? <span className="text-red-400 text-xs">*required</span>
                    : <span className="text-muted-foreground text-xs">(optional for admin)</span>}
                </Label>
                <Input
                  value={formData.employeeId}
                  onChange={e => setFormData({ ...formData, employeeId: e.target.value })}
                  placeholder="e.g. EMP001"
                  className="bg-secondary/50 border-border"
                  data-testid="input-user-employee-id"
                />
              </div>
              <div className="space-y-2">
                <Label>
                  Designation{" "}
                  {requiresDesignation
                    ? <span className="text-red-400 text-xs">*required</span>
                    : <span className="text-muted-foreground text-xs">(optional for admin)</span>}
                </Label>
                <Input
                  value={formData.designation}
                  onChange={e => setFormData({ ...formData, designation: e.target.value })}
                  placeholder="e.g. Software Engineer, HR Executive"
                  className="bg-secondary/50 border-border"
                  data-testid="input-user-designation"
                />
              </div>
              <div className="space-y-2">
                <Label>Date of Birth <span className="text-muted-foreground text-xs">(optional)</span></Label>
                <Input
                  type="date"
                  value={formData.dateOfBirth}
                  onChange={e => setFormData({ ...formData, dateOfBirth: e.target.value })}
                  className="bg-secondary/50 border-border"
                  max={new Date().toISOString().split('T')[0]}
                  data-testid="input-user-dob"
                />
              </div>
              <DialogFooter className="pt-4">
                <Button
                  type="submit"
                  disabled={isCreating}
                  className="w-full"
                  data-testid="btn-submit-create-user"
                >
                  {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create Account"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {isLoading ? (
          <div className="col-span-full flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          users.map(u => (
            <div
              key={u.id}
              className={`glass-card rounded-2xl p-6 relative overflow-hidden ${u.status === 'blocked' ? 'opacity-60' : ''}`}
              data-testid={`card-user-${u.id}`}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary/20 to-blue-500/20 border border-primary/20 flex items-center justify-center text-lg font-bold text-foreground">
                  {u.name.charAt(0)}
                </div>
                <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${roleColor(u.role)}`}>
                  {u.role}
                </span>
              </div>

              <h3 className="font-display text-lg font-semibold">{u.name}</h3>
              <p className="text-sm text-muted-foreground">{u.email}</p>

              {/* Department badge */}
              <div className="flex items-start gap-1.5 mt-2 text-xs text-muted-foreground" data-testid={`text-dept-${u.id}`}>
                <Building2 className="w-3.5 h-3.5 opacity-60 mt-0.5 shrink-0" />
                <span className="leading-snug">{getDepartmentLabel(u)}</span>
              </div>

              {/* Employee ID */}
              {(u as any).employeeId && (
                <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground" data-testid={`text-empid-${u.id}`}>
                  <BadgeCheck className="w-3.5 h-3.5 opacity-60" />
                  <span>{(u as any).employeeId}</span>
                </div>
              )}

              {/* Designation */}
              {(u as any).designation && (
                <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground" data-testid={`text-designation-${u.id}`}>
                  <Briefcase className="w-3.5 h-3.5 opacity-60" />
                  <span>{(u as any).designation}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 mt-4 border-t border-border/50">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${u.status === 'active' ? 'bg-green-500' : 'bg-red-500'}`} />
                  <span className="text-xs text-muted-foreground capitalize">{u.status}</span>
                </div>

                {currentUser.id !== u.id && (isAdmin || (isHR && u.role !== 'admin')) && (
                  <div className="flex gap-2 flex-wrap">
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="outline" size="sm" className="h-8 px-3 text-xs" data-testid={`btn-reset-pwd-${u.id}`}>
                          Reset Pwd
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="sm:max-w-[300px]">
                        <DialogHeader><DialogTitle>Reset Password for {u.name}</DialogTitle></DialogHeader>
                        <div className="py-4 space-y-4">
                          <div className="space-y-2">
                            <Label>New Password</Label>
                            <Input
                              id={`new-pwd-${u.id}`}
                              type="password"
                              placeholder="Enter new password"
                              data-testid={`input-new-pwd-${u.id}`}
                            />
                          </div>
                          <Button
                            className="w-full"
                            data-testid={`btn-update-pwd-${u.id}`}
                            onClick={async () => {
                              const pwd = (document.getElementById(`new-pwd-${u.id}`) as HTMLInputElement).value;
                              if (!pwd) return;
                              try {
                                await apiRequest("PATCH", `/api/users/${u.id}`, { password: pwd });
                                toast({ title: "Password updated" });
                              } catch (err: any) {
                                toast({ variant: "destructive", title: "Error", description: err.message });
                              }
                            }}
                          >
                            Update
                          </Button>
                        </div>
                      </DialogContent>
                    </Dialog>
                    {isAdmin && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 px-3 text-xs"
                        onClick={() => { setEmailEditUser({ id: u.id, name: u.name, currentEmail: u.email }); setNewEmailValue(""); }}
                        data-testid={`btn-edit-email-${u.id}`}
                      >
                        <Mail className="w-3 h-3 mr-1" /> Edit Email
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-3 text-xs"
                      onClick={() => toggleStatus(u.id, u.status)}
                      data-testid={`btn-toggle-status-${u.id}`}
                    >
                      {u.status === 'active' ? 'Block Access' : 'Unblock'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-3 text-xs text-red-400 hover:text-red-500 hover:bg-red-500/10"
                      onClick={() => deleteUser(u.id, u.name)}
                      data-testid={`btn-delete-user-${u.id}`}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
      {/* Edit Email Dialog — Admin only */}
      <Dialog open={emailEditUser !== null} onOpenChange={open => { if (!open) { setEmailEditUser(null); setNewEmailValue(""); } }}>
        <DialogContent className="bg-card border-border sm:max-w-[360px] rounded-3xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-display flex items-center gap-2">
              <Mail className="w-5 h-5 text-primary" /> Edit Email
            </DialogTitle>
          </DialogHeader>
          {emailEditUser && (
            <form onSubmit={handleEmailUpdate} className="space-y-4 py-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">User</Label>
                <p className="font-semibold">{emailEditUser.name}</p>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">Current Email</Label>
                <p className="text-sm text-muted-foreground">{emailEditUser.currentEmail}</p>
              </div>
              <div className="space-y-2">
                <Label>New Email Address</Label>
                <Input
                  type="email"
                  required
                  autoFocus
                  placeholder="newaddress@example.com"
                  value={newEmailValue}
                  onChange={e => setNewEmailValue(e.target.value)}
                  className="bg-secondary/50 border-border h-11 rounded-xl"
                  data-testid="input-edit-email"
                />
              </div>
              <DialogFooter className="pt-2">
                <Button variant="outline" className="rounded-xl" type="button" onClick={() => { setEmailEditUser(null); setNewEmailValue(""); }}>Cancel</Button>
                <Button type="submit" disabled={isEmailUpdating} className="rounded-xl" data-testid="btn-save-email">
                  {isEmailUpdating ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Saving...</> : "Save Email"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
