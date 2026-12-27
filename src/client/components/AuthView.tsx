import { useState } from 'react';
import { ShieldCheck, Sparkles, UtensilsCrossed, Zap } from 'lucide-react';
import { api, setStoredToken } from '../api';
import { ALLERGEN_OPTIONS, CITIES, DIET_OPTIONS, type Diet, type UserProfile } from '../types';

interface Props {
  onAuthenticated: (user: UserProfile, token: string) => void;
  notice?: string | null;
  embedded?: boolean;
}

export function AuthView({ onAuthenticated, notice, embedded = false }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState<string>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  }

  const passwordChecks = [
    { label: '6+ characters', ok: password.length >= 6 },
    { label: '1 uppercase letter (A-Z)', ok: /[A-Z]/.test(password) },
    { label: '1 number (0-9)', ok: /[0-9]/.test(password) },
    { label: '1 symbol (e.g., @, _)', ok: /[!@#$%^&*()_\-+=[\]{};:'",.<>?/\\|`~]/.test(password) },
  ];
  const isPasswordValid = passwordChecks.every((c) => c.ok);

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

  return (
    <div className={embedded ? 'w-full' : 'min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 via-[#fffaf5] to-amber-50 p-4'}>
      <div className="w-full max-w-4xl grid md:grid-cols-2 bg-white rounded-3xl shadow-2xl border border-orange-100 overflow-hidden mx-auto">
        {/* Left brand panel */}
        <div className="bg-gradient-to-br from-orange-600 to-amber-500 p-8 md:p-10 text-white flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 bg-white/20 backdrop-blur px-3 py-1.5 rounded-full text-xs font-semibold mb-6">
              <Sparkles className="w-3.5 h-3.5" />
              MCP-Powered Food Ordering
            </div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-2xl bg-white text-orange-600 flex items-center justify-center shadow">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight">Twiggy Genie</h1>
            </div>
            <p className="text-orange-50 text-sm leading-relaxed mb-8">
              Order safely in English or Hinglish across 120 restaurants and 3,000 dishes in 6 Indian cities — using the exact same Streamable HTTP <code className="bg-black/15 px-1.5 py-0.5 rounded">/mcp</code> server available to Claude, Cursor, and MCP Inspector.
            </p>
            <div className="space-y-3 text-sm text-orange-50">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
                <span>Code-level allergen, diet, closed-restaurant, and ₹2,000 double-confirm guardrails.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Zap className="w-4 h-4 mt-0.5 shrink-0" />
                <span>DB-backed confirmation IDs that stop prompt injections cold.</span>
              </div>
            </div>
          </div>
          <p className="text-xs text-orange-100/90 mt-8">
            Try instant demo mode to jump straight in with a fresh isolated MCP bearer token.
          </p>
        </div>

        {/* Right form panel */}
        <div className="p-8 md:p-10">
          {notice && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3 py-2">
              {notice}
            </div>
          )}

          <div className="flex gap-1 bg-stone-100 p-1 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => { setMode('signup'); setError(null); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'signup' ? 'bg-white shadow-sm text-stone-900' : 'text-stone-500'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'login' ? 'bg-white shadow-sm text-stone-900' : 'text-stone-500'
              }`}
            >
              Log In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="text-xs font-medium text-stone-600">Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Aarav Sharma"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-stone-600">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-600">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'signup' ? 6 : 1}
                placeholder={mode === 'signup' ? 'e.g. Twiggy@123' : 'Enter password'}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              {mode === 'signup' && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {passwordChecks.map((rule) => (
                    <span
                      key={rule.label}
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                        rule.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-stone-50 border-stone-200 text-stone-500'
                      }`}
                    >
                      {rule.ok ? '✓ ' : ''}{rule.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-stone-600">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-stone-600">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as Diet)}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                    >
                      {DIET_OPTIONS.map((d) => (
                        <option key={d.value} value={d.value}>{d.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-stone-600">Allergens to block</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ALLERGEN_OPTIONS.map((al) => {
                      const active = allergens.includes(al);
                      return (
                        <button
                          key={al}
                          type="button"
                          onClick={() => toggleAllergen(al)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                            active
                              ? 'bg-red-50 border-red-300 text-red-700'
                              : 'bg-white border-stone-200 text-stone-600 hover:border-stone-300'
                          }`}
                        >
                          {al.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-stone-600">Default Budget (₹)</label>
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-stone-600">Address (optional)</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="City default"
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold text-sm transition cursor-pointer"
            >
              {busy ? 'Please wait...' : mode === 'login' ? 'Log In' : 'Create Account'}
            </button>
          </form>

          <div className="mt-4 pt-4 border-t border-stone-100">
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickDemo}
              className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-semibold text-sm transition cursor-pointer"
            >
              Instant Demo ({diet}, {city}{allergens.length ? `, no ${allergens[0]}` : ''})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
