import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface SplashScreenProps {
  onComplete: () => void;
}

const STEPS = [
  "Initializing workspace…",
  "Loading secure modules…",
  "Preparing dashboard…",
  "Verifying session…",
  "Ready.",
];

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const [visible,   setVisible]   = useState(true);
  const [stepIndex, setStepIndex] = useState(0);
  const [progress,  setProgress]  = useState(0);

  useEffect(() => {
    const stepInterval = setInterval(() =>
      setStepIndex(i => Math.min(i + 1, STEPS.length - 1)), 360);

    const progInterval = setInterval(() =>
      setProgress(p => (p >= 100 ? 100 : p + (p < 72 ? 3.5 : 1.1))), 55);

    const dismiss = setTimeout(() => setVisible(false), 2300);

    return () => {
      clearInterval(stepInterval);
      clearInterval(progInterval);
      clearTimeout(dismiss);
    };
  }, []);

  return (
    <AnimatePresence onExitComplete={onComplete}>
      {visible && (
        <motion.div
          key="splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5, ease: "easeInOut" }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center"
          style={{
            background:
              "linear-gradient(160deg, hsl(224 44% 5%) 0%, hsl(222 42% 7%) 55%, hsl(218 38% 6%) 100%)",
          }}
        >
          {/* Soft background bloom behind logo */}
          <div
            className="absolute pointer-events-none"
            style={{
              width: "480px",
              height: "480px",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -55%)",
              background:
                "radial-gradient(ellipse, hsl(213 90% 58% / 0.09) 0%, transparent 65%)",
              filter: "blur(60px)",
            }}
          />

          {/* Main content stack */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            className="flex flex-col items-center gap-8 px-8"
            style={{ maxWidth: 360 }}
          >
            {/* ── Logo — primary focal point ── */}
            <div className="flex flex-col items-center gap-6">
              {/* Ring pulse wrapper */}
              <div className="logo-ring-pulse" style={{ padding: "36px" }}>
                {/* Inner card */}
                <div
                  style={{
                    background: "hsl(213 90% 58% / 0.07)",
                    border: "1px solid hsl(213 90% 58% / 0.18)",
                    borderRadius: "20px",
                    padding: "22px 28px",
                    boxShadow:
                      "0 0 0 1px hsl(213 90% 58% / 0.06), 0 12px 40px rgba(0,0,0,0.55)",
                  }}
                >
                  <img
                    src="/logo.png"
                    alt="Alibi"
                    className="logo-float block h-auto object-contain"
                    style={{ width: "clamp(110px, 22vw, 148px)" }}
                  />
                </div>
              </div>

              {/* Brand text — visible and strong */}
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.42 }}
                className="flex flex-col items-center gap-1.5 text-center"
              >
                <span
                  className="font-display font-bold tracking-[0.22em] uppercase"
                  style={{ fontSize: "15px", color: "rgba(255,255,255,0.92)" }}
                >
                  ALIBI WORK MANAGEMENT
                </span>
                <span
                  className="tracking-[0.18em] uppercase"
                  style={{ fontSize: "10px", color: "rgba(255,255,255,0.30)" }}
                >
                  Secure Operations Portal
                </span>
              </motion.div>
            </div>

            {/* ── Progress area ── */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5, duration: 0.38 }}
              className="flex flex-col items-center gap-2.5 w-full"
              style={{ maxWidth: 260 }}
            >
              {/* Step text */}
              <AnimatePresence mode="wait">
                <motion.span
                  key={stepIndex}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.2 }}
                  style={{ fontSize: "11.5px", color: "rgba(255,255,255,0.32)" }}
                >
                  {STEPS[stepIndex]}
                </motion.span>
              </AnimatePresence>

              {/* Progress bar */}
              <div
                className="w-full rounded-full overflow-hidden"
                style={{ height: "2px", background: "rgba(255,255,255,0.07)" }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${progress}%`,
                    background:
                      "linear-gradient(90deg, hsl(213 90% 52%), hsl(213 90% 68%))",
                    transition: "width 0.06s linear",
                    boxShadow: "0 0 8px hsl(213 90% 58% / 0.5)",
                  }}
                />
              </div>
            </motion.div>
          </motion.div>

          {/* Footer */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.9, duration: 0.4 }}
            className="absolute bottom-6 tracking-widest uppercase"
            style={{ fontSize: "9.5px", color: "rgba(255,255,255,0.11)" }}
          >
            © {new Date().getFullYear()} Alibi Global
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
