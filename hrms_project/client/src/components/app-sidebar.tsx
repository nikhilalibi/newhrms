import { Link, useLocation } from "wouter";
import { useUser, useLogout } from "@/hooks/use-auth";
import { useUnreadCounts } from "@/hooks/use-messages";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard, Users, CheckSquare, MessageSquare,
  CalendarDays, CalendarCheck, Clock, Activity, UserCircle, LogOut,
  Megaphone, FolderOpen, BarChart3, TrendingUp, Bell,
} from "lucide-react";
import { useNotifications } from "@/context/notification-context";
import { Button } from "./ui/button";

export function AppSidebar() {
  const { data: user } = useUser();
  const [location] = useLocation();
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  const { data: unreadCounts = {} } = useUnreadCounts();
  const { unreadCount: notifUnread } = useNotifications();
  const totalUnread = Object.values(unreadCounts).reduce((s: number, c: number) => s + c, 0);

  if (!user) return null;

  const routes = [
    { title: "Dashboard",      icon: LayoutDashboard, href: "/dashboard",        roles: ["admin","hr","director","staff","manager"] },
    { title: "Tasks",          icon: CheckSquare,     href: "/tasks",            roles: ["admin","hr","director","staff","manager"] },
    { title: "Messages",       icon: MessageSquare,   href: "/messages",         roles: ["hr","director","staff","manager"] },
    { title: "Attendance",     icon: Clock,           href: "/attendance",       roles: ["hr","director","staff","manager"] },
    { title: "Leave Requests", icon: CalendarDays,    href: "/leaves",           roles: ["hr","director","staff","manager"] },
    { title: "Holidays",       icon: CalendarCheck,   href: "/holidays",         roles: ["admin","hr","director","staff","manager"] },
    { title: "Announcements",  icon: Megaphone,       href: "/announcements",    roles: ["admin","hr","director","staff","manager"] },
    { title: "My Files",       icon: FolderOpen,      href: "/my-files",         roles: ["admin","hr","director","staff","manager"] },
    { title: "Notifications",  icon: Bell,            href: "/notifications",    roles: ["admin","hr","director","staff","manager"] },
    { title: "Users",          icon: Users,           href: "/users",            roles: ["admin","hr"] },
    { title: "Performance",    icon: TrendingUp,      href: "/performance",      roles: ["admin","hr","manager","director"] },
    { title: "System Logs",    icon: Activity,        href: "/logs",             roles: ["admin"] },
    { title: "Analytics",      icon: BarChart3,       href: "/admin/analytics",  roles: ["admin"] },
  ];

  const filteredRoutes = routes.filter(r => r.roles.includes(user.role));

  return (
    <Sidebar className="border-r border-border/50 bg-sidebar/95 backdrop-blur-xl">
      {/* Header */}
      <SidebarHeader className="px-4 py-4 border-b border-border/40">
        <div className="flex items-center gap-3 min-w-0">
          <div
            style={{
              background: "hsl(var(--primary) / 0.07)",
              border: "1px solid hsl(var(--primary) / 0.14)",
              borderRadius: "12px",
              padding: "6px 8px",
              display: "inline-block",
              flexShrink: 0,
            }}
          >
            <img
              src="/logo.png"
              alt="Alibi"
              className="logo-animate block h-auto object-contain"
              style={{ width: "clamp(52px, 10vw, 64px)" }}
            />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-display font-extrabold text-[11px] leading-tight tracking-widest uppercase text-foreground/90">
              Alibi
            </span>
            <span className="text-[8.5px] uppercase tracking-[0.18em] text-primary/80 font-semibold leading-tight">
              Work Management
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[9.5px] uppercase tracking-[0.18em] font-semibold text-muted-foreground/55 px-3 mb-0.5">
            Navigation
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {filteredRoutes.map(route => {
                const isActive  = location === route.href;
                const badgeCount =
                  route.href === "/messages"      ? (totalUnread > 0 ? totalUnread : 0) :
                  route.href === "/notifications" ? (notifUnread > 0 ? notifUnread : 0) :
                  0;
                const showBadge = badgeCount > 0;

                return (
                  <SidebarMenuItem key={route.href}>
                    <SidebarMenuButton asChild isActive={isActive} tooltip={route.title}>
                      <Link href={route.href} className="flex items-center gap-3 rounded-lg">
                        <route.icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isActive ? "text-primary" : "text-muted-foreground/70"
                          }`}
                        />
                        <span
                          className={`font-medium flex-1 text-[13px] transition-colors ${
                            isActive ? "text-foreground" : "text-muted-foreground/80"
                          }`}
                        >
                          {route.title}
                        </span>
                        {showBadge && (
                          <span className="ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                            {badgeCount > 99 ? "99+" : badgeCount}
                          </span>
                        )}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer */}
      <SidebarFooter className="p-4 border-t border-border/40">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={location === "/profile"}>
              <Link href="/profile" className="flex items-center gap-3">
                <UserCircle className="w-4 h-4 text-muted-foreground/70" />
                <span className="font-medium text-[13px] text-muted-foreground/80">Profile</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Button
              variant="ghost"
              className="w-full justify-start gap-3 mt-1 text-muted-foreground/70 hover:text-destructive hover:bg-destructive/8 text-[13px]"
              onClick={() => logout()}
              disabled={isLoggingOut}
            >
              <LogOut className="w-4 h-4" />
              <span className="font-medium">Sign Out</span>
            </Button>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
