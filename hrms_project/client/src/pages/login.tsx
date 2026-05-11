import { useState } from "react";
import { useLogin } from "@/hooks/use-auth";
import { Label } from "@/components/ui/label";
import { Loader2, Lock, Eye, EyeOff } from "lucide-react";
import { motion } from "framer-motion";

export default function Login() {
  const [email,        setEmail]        = useState("");
  const [password,     setPassword]     = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const { mutate: login, isPending }    = useLogin();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login({ email, password });
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center relative overflow-hidden p-4 sm:p-6"
      style={{
        background:
          "linear-gradient(160deg, hsl(224 44% 5%) 0%, hsl(222 42% 7%) 55%, hsl(218 38% 6%) 100%)",
      }}
    >
      {/* Background bloom */}
      <div
        className="absolute pointer-events-none"
        style={{
          width: "700px",
          height: "500px",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -55%)",
          background:
            "radial-gradient(ellipse, hsl(213 90% 58% / 0.07) 0%, transparent 62%)",
          filter: "blur(60px)",
        }}
      />

      {/* Card */}
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.48, ease: "easeOut" }}
        className="w-full relative"
        style={{ maxWidth: "440px" }}
      >
        <div
          className="relative overflow-hidden"
          style={{
            background: "hsl(224 44% 9%)",
            borderRadius: "20px",
            border: "1px solid hsl(217 32% 18%)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.05)," +
              "0 28px 56px rgba(0,0,0,0.58)," +
              "0 8px 18px rgba(0,0,0,0.32)",
            padding: "44px 36px 36px",
          }}
        >
          {/* Hairline top accent */}
          <div
            className="absolute top-0 left-0 w-full"
            style={{
              height: "1px",
              background:
                "linear-gradient(90deg, transparent 0%, hsl(213 90% 58% / 0.60) 50%, transparent 100%)",
            }}
          />

          {/* ── LOGO — central brand focus ── */}
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.52, ease: [0.34, 1.26, 0.64, 1], delay: 0.08 }}
            className="flex flex-col items-center mb-9"
          >
            {/* Logo container */}
            <div
              className="mb-6"
              style={{
                background: "hsl(213 90% 58% / 0.07)",
                border: "1px solid hsl(213 90% 58% / 0.16)",
                borderRadius: "18px",
                padding: "20px 26px",
                boxShadow:
                  "0 0 0 1px hsl(213 90% 58% / 0.05), 0 8px 28px rgba(0,0,0,0.45)",
                transition: "transform 0.22s ease, box-shadow 0.22s ease",
                cursor: "default",
                display: "inline-block",
              }}
              onMouseEnter={e => {
                const el = e.currentTarget as HTMLDivElement;
                el.style.transform = "scale(1.03)";
                el.style.boxShadow = "0 0 0 1px hsl(213 90% 58% / 0.10), 0 14px 36px rgba(0,0,0,0.52)";
              }}
              onMouseLeave={e => {
                const el = e.currentTarget as HTMLDivElement;
                el.style.transform = "scale(1)";
                el.style.boxShadow = "0 0 0 1px hsl(213 90% 58% / 0.05), 0 8px 28px rgba(0,0,0,0.45)";
              }}
            >
              <img
                src="/logo.png"
                alt="Alibi Logo"
                className="logo-float block h-auto object-contain"
                style={{ width: "clamp(110px, 24vw, 148px)" }}
              />
            </div>

            {/* Brand name */}
            <h1
              className="font-display font-bold tracking-widest uppercase leading-tight text-center mb-2"
              style={{ fontSize: "clamp(12px, 2vw, 15px)", color: "rgba(255,255,255,0.88)" }}
            >
              ALIBI{" "}
              <span style={{ color: "hsl(213 90% 66%)" }}>WORK MANAGEMENT</span>
            </h1>
            <p style={{ fontSize: "12.5px", color: "rgba(255,255,255,0.32)" }}>
              Sign in to your secure workspace
            </p>
          </motion.div>

          {/* ── Form ── */}
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-5"
            data-testid="form-login"
          >
            {/* Email */}
            <div className="flex flex-col gap-2">
              <Label
                htmlFor="email"
                className="font-semibold uppercase tracking-wider"
                style={{ fontSize: "11px", color: "rgba(255,255,255,0.36)" }}
              >
                Email Address
              </Label>
              <input
                id="email"
                data-testid="input-email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@alibi.in"
                className="w-full outline-none transition-all duration-200"
                style={{
                  height: "44px",
                  padding: "0 14px",
                  borderRadius: "12px",
                  background: "hsl(217 32% 13%)",
                  border: "1px solid hsl(217 32% 22%)",
                  color: "rgba(255,255,255,0.86)",
                  fontSize: "13.5px",
                  letterSpacing: "0.01em",
                }}
                onFocus={e => {
                  e.currentTarget.style.borderColor = "hsl(213 90% 58% / 0.65)";
                  e.currentTarget.style.boxShadow = "0 0 0 3px hsl(213 90% 58% / 0.12)";
                  e.currentTarget.style.background = "hsl(217 32% 15%)";
                }}
                onBlur={e => {
                  e.currentTarget.style.borderColor = "hsl(217 32% 22%)";
                  e.currentTarget.style.boxShadow = "none";
                  e.currentTarget.style.background = "hsl(217 32% 13%)";
                }}
              />
            </div>

            {/* Password */}
            <div className="flex flex-col gap-2">
              <Label
                htmlFor="password"
                className="font-semibold uppercase tracking-wider"
                style={{ fontSize: "11px", color: "rgba(255,255,255,0.36)" }}
              >
                Password
              </Label>
              <div className="relative">
                <input
                  id="password"
                  data-testid="input-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full outline-none transition-all duration-200"
                  style={{
                    height: "44px",
                    padding: "0 42px 0 14px",
                    borderRadius: "12px",
                    background: "hsl(217 32% 13%)",
                    border: "1px solid hsl(217 32% 22%)",
                    color: "rgba(255,255,255,0.86)",
                    fontSize: "13.5px",
                  }}
                  onFocus={e => {
                    e.currentTarget.style.borderColor = "hsl(213 90% 58% / 0.65)";
                    e.currentTarget.style.boxShadow = "0 0 0 3px hsl(213 90% 58% / 0.12)";
                    e.currentTarget.style.background = "hsl(217 32% 15%)";
                  }}
                  onBlur={e => {
                    e.currentTarget.style.borderColor = "hsl(217 32% 22%)";
                    e.currentTarget.style.boxShadow = "none";
                    e.currentTarget.style.background = "hsl(217 32% 13%)";
                  }}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                  style={{ color: "rgba(255,255,255,0.26)" }}
                  onMouseEnter={e => (e.currentTarget.style.color = "rgba(255,255,255,0.52)")}
                  onMouseLeave={e => (e.currentTarget.style.color = "rgba(255,255,255,0.26)")}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              data-testid="btn-login"
              disabled={isPending}
              className="w-full font-semibold text-white transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                height: "44px",
                borderRadius: "12px",
                background: "hsl(213 90% 50%)",
                boxShadow: "0 2px 10px hsl(213 90% 52% / 0.32), inset 0 1px 0 rgba(255,255,255,0.14)",
                fontSize: "13.5px",
                marginTop: "4px",
                border: "none",
              }}
              onMouseEnter={e => {
                const el = e.currentTarget as HTMLButtonElement;
                el.style.background = "hsl(213 90% 54%)";
                el.style.boxShadow = "0 4px 16px hsl(213 90% 52% / 0.42), inset 0 1px 0 rgba(255,255,255,0.18)";
              }}
              onMouseLeave={e => {
                const el = e.currentTarget as HTMLButtonElement;
                el.style.background = "hsl(213 90% 50%)";
                el.style.boxShadow = "0 2px 10px hsl(213 90% 52% / 0.32), inset 0 1px 0 rgba(255,255,255,0.14)";
              }}
            >
              {isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing in…
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <Lock className="w-3.5 h-3.5" />
                  Sign In
                </span>
              )}
            </button>
          </form>

          {/* Bottom divider + tag */}
          <div
            className="mt-7 pt-5 text-center"
            style={{ borderTop: "1px solid hsl(217 32% 17%)" }}
          >
            <p
              className="uppercase tracking-widest"
              style={{ fontSize: "10.5px", color: "rgba(255,255,255,0.13)" }}
            >
              Alibi Global · Digital Forensics &amp; Cyber Intelligence
            </p>
          </div>
        </div>

        {/* Page footer */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.38, delay: 0.5 }}
          className="mt-6 text-center uppercase tracking-widest"
          style={{ fontSize: "10px", color: "rgba(255,255,255,0.12)" }}
        >
          © {new Date().getFullYear()} Alibi Work Management · Secure Portal
        </motion.p>
      </motion.div>
    </div>
  );
}
