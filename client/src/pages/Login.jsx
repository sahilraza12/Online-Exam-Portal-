import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  ShieldCheck,
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Webcam,
  Clock,
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';

export default function Login() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const loggedInUser = await login(formData.email.trim(), formData.password);
      if (loggedInUser.role === 'admin') {
        navigate('/admin');
      } else {
        navigate('/exam');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen min-h-screen w-full text-slate-100 flex items-center justify-center p-4 sm:p-8 relative">
      {/* Ambient Background Glows */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-violet-600/20 blur-[120px]" />

      {/* Top Right Theme Toggle */}
      <div className="fixed top-5 right-5 z-30">
        <ThemeToggle />
      </div>

      {/* Main Floating Split Modal Container */}
      <div className="login-layout relative z-10 w-full max-w-[1040px] rounded-[32px] border border-white/10 bg-[#11141d]/90 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.65)] p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* LEFT COLUMN: Clean Minimal Form */}
        <div className="login-form-panel lg:col-span-6 flex flex-col justify-between px-5 py-7 sm:px-10 sm:py-10">
          {/* Top Brand Pill */}
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5">
              <div className="grid h-6 w-6 place-items-center rounded-full bg-indigo-500 text-white shadow-sm">
                <ShieldCheck size={14} />
              </div>
              <span className="text-xs font-semibold tracking-wide text-slate-200">
                ProctorGuard
              </span>
            </div>

            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Portal Live
            </span>
          </div>

          {/* Form Header & Inputs */}
          <div className="my-8 sm:my-10">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Sign in to Exam Portal
            </h1>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Enter the registered Email ID and Password / Roll No sent to your inbox by the Exam Admin.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-slate-300 mb-1.5 ml-1"
                >
                  Registered Email
                </label>
                <div className="relative group">
                  <Mail
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-indigo-400 transition-colors"
                  />
                  <input
                    id="login-email"
                    type="email"
                    required
                    placeholder="student@college.edu"
                    autoComplete="email"
                    className="w-full rounded-2xl border border-white/10 bg-[#181c28] pl-11 pr-4 py-3.5 text-sm text-white placeholder:text-slate-500 outline-none transition-all focus:border-indigo-500 focus:bg-[#1c2130] focus:ring-4 focus:ring-indigo-500/15"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 ml-1 mr-1">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Password / Roll No.
                  </label>
                  <span className="text-[11px] text-slate-500">Check your invite email</span>
                </div>
                <div className="relative group">
                  <Lock
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-indigo-400 transition-colors"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="w-full rounded-2xl border border-white/10 bg-[#181c28] pl-11 pr-12 py-3.5 text-sm text-white placeholder:text-slate-500 outline-none transition-all focus:border-indigo-500 focus:bg-[#1c2130] focus:ring-4 focus:ring-indigo-500/15"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 w-full rounded-2xl bg-gradient-to-r from-indigo-500 via-indigo-600 to-violet-600 hover:from-indigo-400 hover:to-violet-500 py-3.5 px-5 text-sm font-semibold text-white shadow-[0_10px_25px_rgba(99,102,241,0.35)] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Verifying Credentials...' : 'Continue to Portal'}
                {!loading && <ArrowRight size={17} />}
              </button>
            </form>
          </div>

          {/* Bottom Security Note */}
          <div className="pt-4 border-t border-white/[0.07] flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <Lock size={12} className="text-indigo-400" />
              Single-device session lock active
            </span>
            <span>Admin-authorized access</span>
          </div>
        </div>

        {/* RIGHT COLUMN: Atmospheric Visual Showcase Panel */}
        <div className="login-showcase lg:col-span-6 relative rounded-[24px] overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-700 to-[#14162b] p-7 sm:p-9 flex flex-col justify-between min-h-[380px] lg:min-h-[540px]">
          {/* Decorative Mesh Circles */}
          <div className="pointer-events-none absolute -top-20 -right-20 h-72 w-72 rounded-full bg-fuchsia-400/25 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 left-0 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl" />
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.35) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          {/* Top Floating Glass Badge */}
          <div className="relative z-10 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-md border border-white/20 px-3.5 py-1.5 text-xs font-medium text-white">
              <Sparkles size={13} /> AI-Monitored Assessment
            </span>
            <span className="rounded-full bg-black/25 backdrop-blur-md px-3 py-1 text-[11px] font-mono text-indigo-100 border border-white/10">
              v2.0 · SECURE
            </span>
          </div>

          {/* Center Floating Glass Preview Card (Dribbble Layered Modal Look) */}
          <div className="relative z-10 my-6 space-y-3">
            <div className="rounded-2xl bg-white/12 backdrop-blur-xl border border-white/20 p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-emerald-400/20 border border-emerald-300/30 grid place-items-center text-emerald-200">
                    <Webcam size={18} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">Live Proctoring Active</p>
                    <p className="text-[11px] text-indigo-100/80">Webcam &amp; tab-switch shield</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200 border border-emerald-300/30">
                  Verified
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-black/25 backdrop-blur-xl border border-white/15 p-4 shadow-lg translate-x-2 sm:translate-x-4">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-indigo-400/20 border border-indigo-300/30 grid place-items-center text-indigo-200">
                  <Clock size={18} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white">Auto-Save &amp; Timed Window</p>
                  <p className="text-[11px] text-indigo-100/80">
                    Answers sync automatically every few seconds
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Editorial Headline */}
          <div className="relative z-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-white leading-tight tracking-tight">
              Focused exams.
              <br />
              Fair outcomes.
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-indigo-100/85 max-w-sm leading-relaxed">
              Your schedule, live proctoring status, and exam progress—all unified in one distraction-free workspace.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-white/90">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-300" /> Instant Sync
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-300" /> Anti-Tab Switch
              </span>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
