import { useLocation } from "wouter";
import { ShieldX, ArrowLeft, Home } from "lucide-react";
import { motion } from "framer-motion";

export default function Forbidden() {
  const [, navigate] = useLocation();

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: "easeOut" }}
      className="min-h-[70vh] flex flex-col items-center justify-center px-6 text-center"
    >
      {/* Icon */}
      <div
        className="mb-6 flex items-center justify-center rounded-2xl"
        style={{
          width: 72,
          height: 72,
          background: "hsl(var(--destructive) / 0.08)",
          border: "1px solid hsl(var(--destructive) / 0.18)",
        }}
      >
        <ShieldX className="w-9 h-9 text-destructive" strokeWidth={1.6} />
      </div>

      {/* Code */}
      <span
        className="text-[11px] uppercase tracking-[0.24em] font-semibold mb-2"
        style={{ color: "hsl(var(--destructive) / 0.7)" }}
      >
        403 — Access Forbidden
      </span>

      {/* Heading */}
      <h1 className="text-2xl sm:text-3xl font-display font-bold text-foreground mb-3 leading-tight">
        You don't have permission
        <br />
        to view this page
      </h1>

      {/* Description */}
      <p className="text-sm text-muted-foreground max-w-[380px] leading-relaxed mb-8">
        Your current role doesn't grant access to this section. If you believe
        this is an error, please contact your administrator.
      </p>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={() => window.history.back()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-border/60 bg-secondary/50 text-foreground hover:bg-secondary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Go Back
        </button>
        <button
          onClick={() => navigate("/dashboard")}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
        >
          <Home className="w-4 h-4" />
          Back to Dashboard
        </button>
      </div>
    </motion.div>
  );
}
