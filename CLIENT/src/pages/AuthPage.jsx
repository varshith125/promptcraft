// src/AuthPage.jsx
import React, { useState, useEffect } from "react";
import { FaUser, FaLock, FaEnvelope, FaEye, FaEyeSlash, FaArrowLeft, FaRobot, FaTags, FaHistory, FaShieldAlt } from "react-icons/fa";
import axios from "axios";
import { useNavigate, useSearchParams } from "react-router-dom";
import { API_BASE, saveTokens } from "../api/client";
import GoogleSignIn from "../components/GoogleSignIn";
import { motion, AnimatePresence } from "framer-motion";

const REGISTER_URL = `${API_BASE}/register/`;
const LOGIN_URL = `${API_BASE}/login/`;

const HIGHLIGHTS = [
  { icon: FaRobot, title: "Switch & compare models", text: "Pick Gemini, Groq or OpenRouter models and compare two answers side by side." },
  { icon: FaTags, title: "Organise by category", text: "File the prompts that work into your own categories." },
  { icon: FaHistory, title: "Search & reuse", text: "Every prompt is saved. Find it and reload it in one click." },
  { icon: FaShieldAlt, title: "Private & secure", text: "JWT login, hashed passwords and data only you can see." },
];

const EMPTY_FORM = { first_name: "", last_name: "", username: "", email: "", password: "", rememberMe: false };

// Simple password strength score (0-4) shown while signing up
const passwordScore = (pw) =>
  [pw.length >= 8, /[A-Z]/.test(pw), /\d/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;

const Field = ({ icon: Icon, label, right, ...props }) => (
  <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
    <label className="mb-2 block text-[0.95rem] font-semibold text-slate-700">{label}</label>
    <div className="relative">
      <Icon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
      <input {...props} className="input-field py-3 pl-11 pr-12 text-[0.95rem] text-slate-900 placeholder:text-slate-400" />
      {right}
    </div>
  </motion.div>
);

const AuthPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isLogin, setIsLogin] = useState(searchParams.get("mode") !== "signup");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [highlight, setHighlight] = useState(0);

  // Already logged in? Go straight to the dashboard
  useEffect(() => {
    if (localStorage.getItem("access_token")) navigate("/dashboard");
  }, [navigate]);

  // Rotate the highlight cards on the left panel
  useEffect(() => {
    const t = setInterval(() => setHighlight((h) => (h + 1) % HIGHLIGHTS.length), 3200);
    return () => clearInterval(t);
  }, []);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isLogin) {
        const { data } = await axios.post(LOGIN_URL, {
          username: formData.username,
          password: formData.password,
        });
        saveTokens(data);
        navigate("/dashboard");
      } else {
        const payload = {
          first_name: formData.first_name,
          last_name: formData.last_name,
          username: formData.username,
          email: formData.email,
          password: formData.password,
        };
        await axios.post(REGISTER_URL, payload);

        // Auto-login after register
        const loginRes = await axios.post(LOGIN_URL, { username: payload.username, password: payload.password });
        saveTokens(loginRes.data);
        navigate("/dashboard");
      }
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.non_field_errors?.[0] ||
        err.response?.data?.username?.[0] ||
        err.response?.data?.password?.[0] ||
        err.response?.data?.email?.[0] ||
        err.message ||
        "Something went wrong. Please try again.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // "Continue with Google": the backend verifies Google's ID token and returns our JWT tokens
  const handleGoogle = async (credential) => {
    setError("");
    setLoading(true);
    try {
      const { data } = await axios.post(`${API_BASE}/auth/google/`, { credential });
      saveTokens(data);
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "Google sign-in failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (login) => {
    if (login === isLogin) return;
    setIsLogin(login);
    setError("");
    setFormData(EMPTY_FORM);
  };

  const eye = (
    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-zinc-700" aria-label="Show password">
      {showPassword ? <FaEyeSlash /> : <FaEye />}
    </button>
  );

  const score = passwordScore(formData.password);
  const strength = ["Too weak", "Weak", "Fair", "Good", "Strong"][score];
  const H = HIGHLIGHTS[highlight];

  return (
    <div className="flex min-h-screen bg-white">
      {/* ---------- LEFT: brand panel ---------- */}
      <div className="relative hidden w-[44%] overflow-hidden border-r border-zinc-200 bg-zinc-50 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="dot-bg absolute inset-0" />

        <button onClick={() => navigate("/")} className="relative flex w-fit items-center gap-2.5">
          <img src="/logo.svg" alt="" className="h-9 w-9" />
          <span className="text-xl font-semibold tracking-tight text-zinc-900">PromptCraft</span>
        </button>

        <div className="relative">
          <h2 className="text-[2.6rem] font-semibold leading-tight text-zinc-900">
            Your prompts,<br />organised and reusable.
          </h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-zinc-500">
            Chat with Gemini, compare models, keep what works and reuse it any time, all in one private workspace.
          </p>

          <div className="relative mt-10 h-28 max-w-md">
            <AnimatePresence mode="wait">
              <motion.div
                key={highlight}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="card absolute inset-0 flex items-center gap-4 p-5"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-blue-600">
                  <H.icon />
                </div>
                <div>
                  <p className="font-semibold text-zinc-900">{H.title}</p>
                  <p className="mt-0.5 text-[0.95rem] text-zinc-500">{H.text}</p>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="mt-5 flex gap-1.5">
            {HIGHLIGHTS.map((_, i) => (
              <button key={i} onClick={() => setHighlight(i)} aria-label={`Show highlight ${i + 1}`}
                className={`h-1.5 rounded-full transition-all duration-500 ${i === highlight ? "w-8 bg-zinc-900" : "w-3 bg-zinc-300"}`} />
            ))}
          </div>
        </div>

        <p className="relative text-sm text-zinc-400">&copy; {new Date().getFullYear()} PromptCraft</p>
      </div>

      {/* ---------- RIGHT: form ---------- */}
      <div className="flex flex-1 items-center justify-center p-6 md:p-12">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md"
        >
          <button onClick={() => navigate("/")} className="mb-8 flex items-center gap-2 font-medium text-slate-500 transition-colors hover:text-zinc-900">
            <FaArrowLeft className="text-sm" /> Back to home
          </button>

          <h1 className="text-[2.1rem] font-semibold text-zinc-900">
            {isLogin ? "Welcome back" : "Create your account"}
          </h1>
          <p className="mt-2 text-lg text-slate-500">
            {isLogin ? "Sign in to continue to your prompt library." : "Start building your personal prompt library."}
          </p>

          {/* Sign in / Sign up switch */}
          <div className="relative mt-8 grid grid-cols-2 rounded-xl bg-zinc-100 p-1">
            {[["Sign in", true], ["Sign up", false]].map(([label, val]) => (
              <button key={label} type="button" onClick={() => switchMode(val)}
                className={`relative z-10 rounded-lg py-2 font-medium transition-colors ${isLogin === val ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-800"}`}>
                {isLogin === val && (
                  <motion.span layoutId="auth-pill" className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm ring-1 ring-zinc-200"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                )}
                {label}
              </button>
            ))}
          </div>

          <div className="mt-8">
            <GoogleSignIn text={isLogin ? "signin_with" : "signup_with"} onCredential={handleGoogle} />
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <AnimatePresence mode="popLayout" initial={false}>
              {!isLogin && (
                <motion.div key="names" layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                  className="grid grid-cols-2 gap-4">
                  <Field icon={FaUser} label="First name" name="first_name" value={formData.first_name} onChange={handleInputChange} placeholder="John" required />
                  <Field icon={FaUser} label="Last name" name="last_name" value={formData.last_name} onChange={handleInputChange} placeholder="Doe" required />
                </motion.div>
              )}

              <Field key="username" icon={FaUser} label="Username" name="username" value={formData.username} onChange={handleInputChange} placeholder="johndoe" autoComplete="username" required />

              {!isLogin && (
                <Field key="email" icon={FaEnvelope} label="Email address" type="email" name="email" value={formData.email} onChange={handleInputChange} placeholder="you@example.com" required />
              )}

              <Field key="password" icon={FaLock} label="Password" type={showPassword ? "text" : "password"} name="password"
                value={formData.password} onChange={handleInputChange} placeholder="••••••••" autoComplete={isLogin ? "current-password" : "new-password"} right={eye} required />

              {!isLogin && formData.password && (
                <motion.div key="strength" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <div className="flex gap-1.5">
                    {[0, 1, 2, 3].map((i) => (
                      <motion.span key={i} className="h-1.5 flex-1 rounded-full bg-slate-200" animate={{ backgroundColor: i < score ? ["#f43f5e", "#f97316", "#eab308", "#10b981"][score - 1] : "#e2e8f0" }} />
                    ))}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-500">Password strength: <span className="font-semibold text-slate-700">{strength}</span></p>
                </motion.div>
              )}

              {isLogin ? (
                <motion.label key="remember" layout className="flex items-center gap-2.5 text-slate-600">
                  <input type="checkbox" name="rememberMe" checked={formData.rememberMe} onChange={handleInputChange} className="h-4 w-4 accent-zinc-900" />
                  Remember me
                </motion.label>
              ) : (
                <motion.label key="terms" layout className="flex items-start gap-2.5 text-slate-600">
                  <input type="checkbox" required className="mt-1 h-4 w-4 accent-zinc-900" />
                  <span>I agree to the Terms of Service and Privacy Policy</span>
                </motion.label>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {error && (
                <motion.div initial={{ opacity: 0, y: -8, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700">
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button whileHover={{ scale: loading ? 1 : 1.015 }} whileTap={{ scale: 0.98 }} type="submit" disabled={loading}
              className="btn-dark flex w-full items-center justify-center gap-3 rounded-xl py-3 text-[0.98rem] font-semibold">
              {loading && <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              {loading ? "Please wait..." : isLogin ? "Sign In" : "Create Account"}
            </motion.button>
          </form>

          <p className="mt-8 text-center text-slate-500">
            {isLogin ? "New to PromptCraft? " : "Already have an account? "}
            <button type="button" onClick={() => switchMode(!isLogin)} className="font-semibold text-zinc-900 underline-offset-4 hover:underline">
              {isLogin ? "Create an account" : "Sign in"}
            </button>
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default AuthPage;
