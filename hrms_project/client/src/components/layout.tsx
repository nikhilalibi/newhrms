import { ReactNode } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { useUser } from "@/hooks/use-auth";
import { Redirect } from "wouter";
import { Loader2, Sun, Moon } from "lucide-react";
import { NotificationBell } from "./notification-bell";
import { useTheme } from "@/context/theme-context";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function Layout({ children }: { children: ReactNode }) {
  const { data: user, isLoading } = useUser();
  const { theme, toggleTheme } = useTheme();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <Redirect to="/login" />;

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background text-foreground selection:bg-primary/25">
        <AppSidebar />

        <main className="flex-1 overflow-hidden flex flex-col relative">
          {/* Subtle ambient top-right glow */}
          <div
            className="absolute top-0 right-0 -z-10 w-80 h-80 rounded-full blur-[120px] pointer-events-none"
            style={{ background: "hsl(var(--primary) / 0.04)" }}
          />

          {/* Header */}
          <header
            className="h-14 sm:h-16 flex items-center px-3 sm:px-6 border-b border-border/40 sticky top-0 z-10 shrink-0 gap-2"
            style={{
              background:
                theme === "dark"
                  ? "hsl(224 44% 6% / 0.85)"
                  : "rgba(255,255,255,0.88)",
              backdropFilter: "blur(18px)",
              boxShadow:
                theme === "dark"
                  ? "0 1px 0 rgba(255,255,255,0.04), 0 2px 10px rgba(0,0,0,0.28)"
                  : "0 1px 0 rgba(0,0,0,0.06), 0 2px 8px rgba(0,0,0,0.06)",
            }}
          >
            <SidebarTrigger className="text-muted-foreground hover:text-foreground shrink-0" />

            {/* Logo in header */}
            <div className="hidden sm:flex items-center gap-2.5 ml-2">
              <img
                src="/logo.png"
                alt="Alibi Logo"
                className="logo-animate h-auto object-contain"
                style={{ width: "clamp(52px, 8vw, 66px)" }}
              />
              <div className="flex flex-col leading-tight">
                <span className="font-display font-bold text-[11px] tracking-widest uppercase text-foreground/80">
                  Alibi
                </span>
                <span className="text-[9px] uppercase tracking-wider text-primary/65 font-medium">
                  Work Management
                </span>
              </div>
            </div>

            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              {/* Theme toggle */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleTheme}
                    className="h-8 w-8 sm:h-9 sm:w-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors shrink-0"
                    aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                  >
                    {theme === "dark"
                      ? <Sun className="h-4 w-4 sm:h-[17px] sm:w-[17px]" />
                      : <Moon className="h-4 w-4 sm:h-[17px] sm:w-[17px]" />
                    }
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                </TooltipContent>
              </Tooltip>

              <NotificationBell />

              {/* Name + role */}
              <div className="text-right hidden sm:block">
                <p className="text-[13px] font-semibold leading-tight truncate max-w-[130px]">
                  {user.name}
                </p>
                <p className="text-[11px] text-primary/70 capitalize font-medium leading-tight">
                  {user.role}
                </p>
              </div>

              {/* Avatar */}
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-br from-primary/80 to-primary/50 flex items-center justify-center border border-primary/20 shrink-0 shadow-sm">
                <span className="font-bold text-[13px] text-white">
                  {user.name.charAt(0)}
                </span>
              </div>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
            {children}
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}
