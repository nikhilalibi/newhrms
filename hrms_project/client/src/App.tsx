import { useState } from "react";
import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "./components/layout";
import { SplashScreen } from "./components/splash-screen";
import { NotificationProvider } from "./context/notification-context";
import { ThemeProvider } from "./context/theme-context";
import { useUser } from "@/hooks/use-auth";
import { Loader2 } from "lucide-react";
import NotFound from "@/pages/not-found";
import Forbidden from "@/pages/forbidden";

import Login from "./pages/login";
import Dashboard from "./pages/dashboard";
import Tasks from "./pages/tasks";
import Messages from "./pages/messages";
import Attendance from "./pages/attendance";
import Leaves from "./pages/leaves";
import Users from "./pages/users";
import Logs from "./pages/logs";
import Profile from "./pages/profile";
import Announcements from "./pages/announcements";
import MyFiles from "./pages/files";
import Analytics from "./pages/analytics";
import Performance from "./pages/performance";
import Notifications from "./pages/notifications";
import Holidays from "./pages/holidays";

type Role = "admin" | "hr" | "manager" | "director" | "staff";
const ALL_ROLES: Role[] = ["admin", "hr", "manager", "director", "staff"];

interface ProtectedRouteProps {
  path: string;
  component: React.ComponentType;
  allowedRoles?: Role[];
}

/**
 * ProtectedRoute
 * - Not authenticated     → redirect to /login
 * - Wrong role            → render Forbidden page inside Layout
 * - Correct role          → render Component inside Layout
 */
function ProtectedRoute({
  path,
  component: Component,
  allowedRoles = ALL_ROLES,
}: ProtectedRouteProps) {
  return (
    <Route path={path}>
      <ProtectedRouteInner Component={Component} allowedRoles={allowedRoles} />
    </Route>
  );
}

function ProtectedRouteInner({
  Component,
  allowedRoles,
}: {
  Component: React.ComponentType;
  allowedRoles: Role[];
}) {
  const { data: user, isLoading } = useUser();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Redirect to="/login" />;
  }

  const hasAccess = allowedRoles.includes(user.role as Role);

  return (
    <Layout>
      {hasAccess ? <Component /> : <Forbidden />}
    </Layout>
  );
}

function Router() {
  return (
    <Switch>
      {/* Root redirect */}
      <Route path="/">
        <Redirect to="/dashboard" />
      </Route>

      {/* Public */}
      <Route path="/login" component={Login} />

      {/* All authenticated roles */}
      <ProtectedRoute path="/dashboard"     component={Dashboard}     allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/messages"      component={Messages}      allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/attendance"    component={Attendance}    allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/leaves"        component={Leaves}        allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/holidays"     component={Holidays}      allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/announcements" component={Announcements} allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/my-files"      component={MyFiles}       allowedRoles={ALL_ROLES} />
      <ProtectedRoute path="/profile"       component={Profile}       allowedRoles={ALL_ROLES} />

      {/* Task module — all roles including admin */}
      <ProtectedRoute path="/tasks"         component={Tasks}         allowedRoles={["admin", "hr", "director", "staff", "manager"]} />

      {/* HR + Admin */}
      <ProtectedRoute path="/users"         component={Users}         allowedRoles={["admin", "hr"]} />

      {/* Admin + HR + Manager + Director */}
      <ProtectedRoute path="/performance"   component={Performance}   allowedRoles={["admin", "hr", "manager", "director"]} />

      {/* Task notifications — all roles */}
      <ProtectedRoute path="/notifications"  component={Notifications}  allowedRoles={ALL_ROLES} />

      {/* Admin only */}
      <ProtectedRoute path="/logs"          component={Logs}          allowedRoles={["admin"]} />
      <ProtectedRoute path="/admin/analytics" component={Analytics}   allowedRoles={["admin"]} />

      {/* 404 */}
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const [splashDone, setSplashDone] = useState(false);

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <NotificationProvider>
            <Toaster />
            <SplashScreen onComplete={() => setSplashDone(true)} />
            {splashDone && <Router />}
          </NotificationProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
