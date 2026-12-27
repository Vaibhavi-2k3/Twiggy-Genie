import { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  User,
  Wallet,
  Zap,
} from 'lucide-react';
import { api, setStoredToken } from '../api';
import { ALLERGEN_OPTIONS, CITIES, DIET_OPTIONS, type Diet, type UserProfile } from '../types';

interface Props {
  onAuthenticated: (user: UserProfile, token: string) => void;
  notice?: string | null;
  embedded?: boolean;
}

function ChefMascotSvg() {
  return (
    <svg viewBox="0 0 120 120" className="w-24 h-24" aria-hidden="true">
      {/* Soft warm backdrop blob */}
      <circle cx="60" cy="64" r="46" fill="#fff1ec" />
      {/* Shoulders / chef coat */}
      <path d="M24 106c4-20 18-30 36-30s32 10 36 30" fill="#ffffff" stroke="#e7e5e4" strokeWidth="2" />
      {/* Coral neckerchief */}
      <path d="M46 77l14 14 14-14c-4 2-9 3-14 3s-10-1-14-3z" fill="#f04a2a" />
      <circle cx="60" cy="91" r="3" fill="#dc2626" />
      {/* Face */}
      <circle cx="60" cy="58" r="19" fill="#fde2c7" />
      {/* Rosy cheeks */}
      <circle cx="49" cy="62" r="3" fill="#fda4af" opacity="0.6" />
      <circle cx="71" cy="62" r="3" fill="#fda4af" opacity="0.6" />
      {/* Smiling eyes */}
      <path d="M51 56c1.5-2.5 4.5-2.5 6 0" fill="none" stroke="#44403c" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M63 56c1.5-2.5 4.5-2.5 6 0" fill="none" stroke="#44403c" strokeWidth="2.2" strokeLinecap="round" />
      {/* Happy moustache & grin */}
      <path d="M51 66c3-2 6-1 9 1 3-2 6-3 9-1" fill="none" stroke="#57534e" strokeWidth="2" strokeLinecap="round" />
      <path d="M55 69c3 3 7 3 10 0" fill="none" stroke="#f04a2a" strokeWidth="2.2" strokeLinecap="round" />
      {/* Fluffy chef hat */}
      <path
        d="M39 42c-6-1-9-7-6-13 2-5 8-7 13-5 3-7 10-10 17-9 7-1 13 3 15 9 6-2 12 1 13 7 1 6-3 11-9 11H39z"
        fill="#ffffff"
        stroke="#f04a2a"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <rect x="40" y="39" width="40" height="7" rx="3" fill="#fef2f2" stroke="#f04a2a" strokeWidth="1.8" />
      {/* Sparkles */}
      <circle cx="26" cy="40" r="2.5" fill="#fbbf24" />
      <circle cx="94" cy="36" r="2" fill="#f04a2a" />
      <path d="M90 56l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fbbf24" />
    </svg>
  );
}

function ClocheSvg() {
  return (
    <svg viewBox="0 0 120 120" className="w-24 h-24" aria-hidden="true">
      <circle cx="60" cy="64" r="46" fill="#fff7ed" />
      {/* Gentle steam curls */}
      <path d="M46 38c-3-6 3-10 0-16" fill="none" stroke="#fb923c" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M60 33c-3-6 3-10 0-16" fill="none" stroke="#f04a2a" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M74 38c-3-6 3-10 0-16" fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
      {/* Handle knob */}
      <circle cx="60" cy="44" r="5" fill="#f04a2a" />
      {/* Silver dome */}
      <path d="M26 78c0-19 15-31 34-31s34 12 34 31H26z" fill="#e7e5e4" stroke="#78716c" strokeWidth="2.2" />
      {/* Glossy highlight */}
      <path d="M40 62c4-7 11-11 20-11" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
      {/* Coral tray base */}
      <rect x="18" y="78" width="84" height="7" rx="3.5" fill="#f04a2a" />
      <rect x="28" y="85" width="64" height="4" rx="2" fill="#fed7aa" />
      {/* Sparkles */}
      <path d="M27 50l2 3.5 3.5 2-3.5 2-2 3.5-2-3.5-3.5-2 3.5-2z" fill="#fbbf24" />
      <circle cx="94" cy="54" r="2.5" fill="#f04a2a" />
    </svg>
  );
}

export function AuthView({ onAuthenticated, notice, embedded = false }: Props) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [city, setCity] = useState<string>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const passwordChecks = [
    { label: '6+ chars', ok: password.length >= 6 },
    { label: 'A-Z', ok: /[A-Z]/.test(password) },
    { label: '0-9', ok: /[0-9]/.test(password) },
    { label: '@, _ symbol', ok: /[!@#$%^&*()_\-+=[\]{};:'",.<>?/\\|`~]/.test(password) },
  ];
  const isPasswordValid = passwordChecks.every((c) => c.ok);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && !isPasswordValid) {
      const missing = passwordChecks.filter((c) => !c.ok).map((c) => c.label).join(', ');
      setError(`Password needs: ${missing}.`);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email, password });
        setStoredToken(res.token);
        onAuthenticated(res.user, res.token);
      } else {
        const res = await api.signup({
          name: name || 'Twiggy Diner',
          email,
          password,
          city,
          diet,
          allergens,
          budget: Number(budget) || 500,
          address: address.trim() || undefined,
        });
        setStoredToken(res.token);
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickDemo() {
    setError(null);
    setBusy(true);
    try {
      const { token } = await api.createDemoToken({
        diet,
        allergens,
        city,
        budget: Number(budget) || 500,
      });
      setStoredToken(token);
      const { user } = await api.getProfile();
      onAuthenticated(user, token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create demo account');
    } finally {
      setBusy(false);
    }
  }

  const card = (
    <div className="w-full max-w-[430px] mx-auto bg-white rounded-[2rem] shadow-2xl border border-orange-100/80 overflow-hidden">
      {/* Top warm illustration header (switches between Chef Mascot & Serving Cloche!) */}
      <div className="relative bg-gradient-to-b from-orange-50/90 via-rose-50/40 to-white pt-5 pb-2 px-6 flex flex-col items-center">
        <div className="w-28 h-28 rounded-full bg-white shadow-md border border-orange-100 flex items-center justify-center overflow-hidden">
          {mode === 'signup' ? <ChefMascotSvg /> : <ClocheSvg />}
        </div>
        <h2 className="mt-3 text-xl font-extrabold tracking-tight text-stone-900">
          {mode === 'signup' ? 'Create Your Account' : 'Welcome Back!'}
        </h2>
        <p className="text-xs text-stone-500 mt-0.5">
          {mode === 'signup'
            ? 'Set your diet & allergen shield once — Genie enforces it every time.'
            : 'Log in to order safely with Twiggy Genie.'}
        </p>
      </div>

      <div className="px-6 pb-6 pt-3">
        {notice && (
          <div className="mb-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3.5 py-2.5">
            {notice}
          </div>
        )}

        {/* Pill Toggle (Register / Login) */}
        <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-full mb-4">
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(null); }}
            className={`py-2 text-xs font-bold rounded-full transition cursor-pointer ${
              mode === 'signup'
                ? 'bg-gradient-to-r from-[#f04a2a] to-orange-500 text-white shadow-md shadow-orange-500/25'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`py-2 text-xs font-bold rounded-full transition cursor-pointer ${
              mode === 'login'
                ? 'bg-gradient-to-r from-[#f04a2a] to-orange-500 text-white shadow-md shadow-orange-500/25'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            Login
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div className="relative">
              <User className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Full Name (e.g. Aarav Sharma)"
                className="w-full rounded-full border border-stone-200 bg-stone-50/70 pl-10 pr-4 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 transition"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="Email Address"
              className="w-full rounded-full border border-stone-200 bg-stone-50/70 pl-10 pr-4 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 transition"
            />
          </div>

          <div>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'signup' ? 6 : 1}
                placeholder={mode === 'signup' ? 'Password (e.g. Twiggy@123)' : 'Password'}
                className="w-full rounded-full border border-stone-200 bg-stone-50/70 pl-10 pr-10 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {mode === 'signup' && (
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {passwordChecks.map((rule) => (
                  <span
                    key={rule.label}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition ${
                      rule.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-stone-50 border-stone-200 text-stone-400'
                    }`}
                  >
                    {rule.ok ? '✓ ' : ''}{rule.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {mode === 'signup' && (
            <div className="rounded-2xl bg-[#fffaf5] border border-orange-100 p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-orange-700">
                <ShieldCheck className="w-3.5 h-3.5" />
                Your Food Safety Profile
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-full border border-stone-200 bg-white pl-8 pr-2 py-1.5 text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-orange-400"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-orange-400"
                >
                  {DIET_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-1">
                {ALLERGEN_OPTIONS.map((al) => {
                  const active = allergens.includes(al);
                  return (
                    <button
                      key={al}
                      type="button"
                      onClick={() => toggleAllergen(al)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-red-50 border-red-300 text-red-700'
                          : 'bg-white border-stone-200 text-stone-500 hover:border-stone-300'
                      }`}
                    >
                      {active ? '✕ ' : ''}{al.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <Wallet className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min={100}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    title="Default budget in ₹"
                    className="w-full rounded-full border border-stone-200 bg-white pl-8 pr-3 py-1.5 text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Address (optional)"
                  className="w-full rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs px-3.5 py-2 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-full bg-gradient-to-r from-[#f04a2a] to-orange-500 hover:from-[#de3f20] hover:to-orange-600 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-orange-500/30 transition cursor-pointer"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Login' : 'Register'}
          </button>
        </form>

        <div className="flex items-center gap-3 my-3.5">
          <div className="h-px flex-1 bg-stone-200" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Or</span>
          <div className="h-px flex-1 bg-stone-200" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleQuickDemo}
          className="w-full py-2.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-900 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
          Instant Demo ({diet}, {city}{allergens.length ? `, no ${allergens[0]}` : ''})
        </button>

        <p className="text-center text-[11px] text-stone-500 mt-4">
          {mode === 'signup' ? 'Already have an account? ' : 'New to Twiggy Genie? '}
          <button
            type="button"
            onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError(null); }}
            className="font-bold text-[#f04a2a] hover:underline cursor-pointer"
          >
            {mode === 'signup' ? 'Login' : 'Register'}
          </button>
        </p>
      </div>
    </div>
  );

  if (embedded) return card;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-100/70 via-[#fffaf5] to-amber-100/70 p-4">
      {card}
    </div>
  );
}
