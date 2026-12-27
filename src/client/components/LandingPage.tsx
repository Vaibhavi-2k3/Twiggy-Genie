import { useState } from 'react';
import {
  ArrowRight,
  Flame,
  Lock,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import { api, setStoredToken } from '../api';
import { AuthView } from './AuthView';
import type { UserProfile } from '../types';

interface Props {
  onAuthenticated: (user: UserProfile, token: string) => void;
  notice?: string | null;
}

const SIGNATURE_DISHES = [
  {
    name: 'Mysore Masala Dosa',
    tag: 'VEG · SPICY 4/5',
    price: '₹343',
    city: 'Chaat Hub 1 · Bengaluru',
    desc: 'Golden crisp crepe packed with spicy potato masala, fresh coconut chutney & hot sambar.',
    image: '/images/dosa.jpg',
    badgeColor: 'bg-emerald-600',
  },
  {
    name: 'Royal Saffron Biryani',
    tag: 'POPULAR · 6 CITIES',
    price: '₹289',
    city: 'Slow-cooked in copper handis',
    desc: 'Fragrant basmati rice layered with caramelized onions, mint, and signature house spices.',
    image: '/images/hero-biryani.jpg',
    badgeColor: 'bg-amber-500 text-stone-950',
  },
  {
    name: 'Paneer Butter Masala',
    tag: 'JAIN-FRIENDLY OPTIONS',
    price: '₹315',
    city: 'Masala Kitchen 17 · Pune',
    desc: 'Velvety tomato-cashew gravy finished with fresh cream and served beside warm garlic naan.',
    image: '/images/paneer.jpg',
    badgeColor: 'bg-orange-600',
  },
];

const SAFETY_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Allergen & Diet Firewall',
    desc: 'Server-side checks block peanuts, shellfish, hidden egg on non-veg, and enforce Jain ⊂ Veg ⊂ Egg ⊂ Non-Veg.',
  },
  {
    icon: Lock,
    title: 'Single-Use Confirmation ID',
    desc: 'place_order fails without an unexpired, user-scoped confirmation_id bound to your cart hash. Re-confirms above ₹2,000.',
  },
  {
    icon: ShieldAlert,
    title: 'Prompt-Injection Defense',
    desc: 'Untrusted merchant descriptions are sanitized and isolated. Delivery addresses always come from your DB profile.',
  },
  {
    icon: Terminal,
    title: 'Remote Streamable HTTP /mcp',
    desc: 'Works straight from Claude Desktop, Cursor, or MCP Inspector with all 8 required tools and per-user Bearer auth.',
  },
];

export function LandingPage({ onAuthenticated, notice }: Props) {
  const [showAuthModal, setShowAuthModal] = useState(Boolean(notice));
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function handleInstantDemo() {
    setDemoError(null);
    setDemoBusy(true);
    try {
      const { token } = await api.createDemoToken({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      });
      setStoredToken(token);
      const { user } = await api.getProfile();
      onAuthenticated(user, token);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Could not start demo');
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0f0f0f] text-white selection:bg-amber-400 selection:text-stone-950">
      {/* Top golden promo ribbon (inspired by dark editorial food sites) */}
      <div className="bg-amber-400 text-stone-950 text-[11px] sm:text-xs font-bold tracking-wide text-center py-2 px-4">
        <span className="uppercase">MCP Live at </span>
        <code className="bg-stone-950/10 px-1.5 py-0.5 rounded font-mono">/mcp</code>
        <span className="mx-2 opacity-50">•</span>
        <span>120 Restaurants</span>
        <span className="mx-2 opacity-50">•</span>
        <span>3,000 Dishes</span>
        <span className="mx-2 opacity-50">•</span>
        <span>6 Indian Cities</span>
      </div>

      {/* Navbar */}
      <header className="sticky top-0 z-30 bg-[#0f0f0f]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-400 text-stone-950 flex items-center justify-center shadow-lg">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="leading-none">
              <span className="block font-extrabold text-base tracking-tight text-white">TWIGGY</span>
              <span className="block text-[10px] font-bold tracking-[0.22em] text-amber-400">GENIE</span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-300">
            <a href="#menu" className="hover:text-amber-400 transition">Menu Picks</a>
            <a href="#how" className="hover:text-amber-400 transition">How It Works</a>
            <a href="#safety" className="hover:text-amber-400 transition">Safety & MCP</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="hidden sm:inline-flex text-sm font-semibold text-stone-200 hover:text-white px-3 py-2 transition cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="px-4 py-2 rounded-full bg-orange-600 hover:bg-orange-500 text-white text-sm font-bold shadow-lg shadow-orange-600/25 transition cursor-pointer"
            >
              Order Now
            </button>
          </div>
        </div>
      </header>

      {/* Bold Full-Bleed Dark Hero */}
      <section id="top" className="relative overflow-hidden bg-[#0f0f0f]">
        <img
          src="/images/hero-biryani.jpg"
          alt="Steaming royal saffron biryani and charred paneer tikka"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
        />
        {/* Smooth gradient fade so headline pops effortlessly on left */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f0f0f] via-[#0f0f0f]/88 to-[#0f0f0f]/20" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f0f] via-transparent to-transparent" />

        <div className="relative max-w-7xl mx-auto px-5 py-20 md:py-28 lg:py-32 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            {notice && (
              <div className="max-w-lg rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-200 text-xs px-4 py-2.5">
                {notice}
              </div>
            )}

            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-1.5 text-xs font-bold tracking-wider uppercase text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              Fresh · Fast · Guardrail-Protected
            </div>

            <h1 className="font-[family-name:var(--font-display)] text-5xl sm:text-6xl lg:text-[5.25rem] font-bold uppercase leading-[0.95] tracking-tight">
              <span className="block text-white">BIG FLAVOUR.</span>
              <span className="block text-amber-400">SAFE CRAVINGS.</span>
            </h1>

            <p className="text-stone-300 text-base sm:text-lg max-w-xl leading-relaxed">
              Say <span className="text-white font-semibold">&ldquo;something spicy under ₹300, no peanuts, I&apos;m vegetarian&rdquo;</span> in English, Hinglish, or voice — and Genie orders safely over the exact same MCP server used by Claude and Cursor.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={handleInstantDemo}
                disabled={demoBusy}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-sm sm:text-base font-bold shadow-xl shadow-orange-600/30 transition cursor-pointer"
              >
                <Zap className="w-4 h-4 fill-white" />
                {demoBusy ? 'Starting Demo...' : 'Instant Demo (No Signup)'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full border border-white/25 bg-white/5 hover:bg-white/15 text-white text-sm sm:text-base font-semibold backdrop-blur transition cursor-pointer"
              >
                Sign Up / Log In
              </button>
            </div>

            {demoError && (
              <p className="text-xs text-red-400">{demoError}</p>
            )}

            {/* Quick metrics bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-white/10 max-w-xl">
              <div>
                <p className="text-2xl font-extrabold text-white">120</p>
                <p className="text-[11px] uppercase tracking-wider text-stone-400">Restaurants</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-amber-400">3,000</p>
                <p className="text-[11px] uppercase tracking-wider text-stone-400">Dishes</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-white">6</p>
                <p className="text-[11px] uppercase tracking-wider text-stone-400">Indian Cities</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-emerald-400">0</p>
                <p className="text-[11px] uppercase tracking-wider text-stone-400">Violations</p>
              </div>
            </div>
          </div>

          {/* Floating amber seal badge matching reference */}
          <div className="hidden lg:flex lg:col-span-5 justify-end items-end h-full">
            <div className="w-36 h-36 rounded-full bg-amber-400 text-stone-950 flex flex-col items-center justify-center text-center p-4 shadow-2xl border-4 border-[#0f0f0f] -rotate-6">
              <ShieldCheck className="w-7 h-7 mb-1" />
              <span className="font-[family-name:var(--font-display)] text-base font-bold leading-tight uppercase">
                Safe Orders
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                Verified in Code
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Signature Dishes Showcase (clean warm cream editorial contrast like reference #2) */}
      <section id="menu" className="bg-[#fffaf5] text-stone-900 py-20 px-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-orange-600 mb-2">
                Curated From Our Catalogue
              </p>
              <h2 className="font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold uppercase tracking-tight text-stone-950">
                Signature Picks
              </h2>
            </div>
            <p className="text-sm text-stone-600 max-w-md">
              Filtered live against your diet (Veg, Jain, Eggetarian, Non-Veg), allergen list, spice preference, budget, and distance-based ETA.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-7">
            {SIGNATURE_DISHES.map((dish) => (
              <div
                key={dish.name}
                onClick={() => setShowAuthModal(true)}
                className="group bg-white rounded-3xl overflow-hidden border border-stone-200/80 shadow-sm hover:shadow-xl hover:-translate-y-1 transition duration-300 cursor-pointer flex flex-col"
              >
                <div className="relative aspect-square overflow-hidden bg-stone-900">
                  <img
                    src={dish.image}
                    alt={dish.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <span
                    className={`absolute top-4 left-4 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full text-white shadow ${dish.badgeColor}`}
                  >
                    {dish.tag}
                  </span>
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-extrabold text-stone-900">{dish.name}</h3>
                      <span className="text-base font-extrabold text-orange-600 shrink-0">{dish.price}</span>
                    </div>
                    <p className="text-xs font-medium text-stone-400 mt-1">{dish.city}</p>
                    <p className="text-sm text-stone-600 mt-3 leading-relaxed">{dish.desc}</p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-orange-600 group-hover:text-orange-700">
                    <span>Order with Genie</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works strip */}
      <section id="how" className="bg-white text-stone-900 py-16 px-5 border-t border-stone-200/70">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-xl mx-auto mb-12">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-orange-600 mb-2">
              Simple & Transparent
            </p>
            <h2 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold uppercase tracking-tight">
              From Craving to Doorstep in 3 Steps
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                icon: Mic,
                title: 'Ask Naturally',
                text: 'Type in English, Hinglish, or tap the mic for voice ordering. Genie asks one clarifying question if needed.',
              },
              {
                step: '02',
                icon: Flame,
                title: 'Guardrails Filter First',
                text: 'Every tool call enforces your diet, allergens, open restaurants, budget warnings, and injection defense in code.',
              },
              {
                step: '03',
                icon: ShieldCheck,
                title: 'Confirm & Track Live',
                text: 'Review your cart preview, confirm once (twice above ₹2,000), and watch live SSE order updates in real time.',
              },
            ].map((item) => (
              <div key={item.step} className="rounded-2xl bg-[#fffaf5] border border-orange-100 p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <span className="font-[family-name:var(--font-display)] text-3xl font-bold text-orange-200">
                    {item.step}
                  </span>
                </div>
                <h3 className="text-base font-bold text-stone-900">{item.title}</h3>
                <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dark Safety & MCP Architecture Showcase */}
      <section id="safety" className="bg-[#141414] text-white py-20 px-5 border-t border-white/10">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-400 mb-2">
                Built for Real MCP Clients
              </p>
              <h2 className="font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold uppercase tracking-tight">
                Safety Lives in Code
              </h2>
            </div>
            <button
              type="button"
              onClick={handleInstantDemo}
              disabled={demoBusy}
              className="self-start md:self-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-stone-950 text-sm font-bold transition cursor-pointer"
            >
              Launch Live Demo
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SAFETY_PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-2xl bg-white/5 border border-white/10 hover:border-amber-400/40 p-5 transition"
              >
                <pillar.icon className="w-6 h-6 text-amber-400 mb-3" />
                <h3 className="text-sm font-bold text-white mb-1.5">{pillar.title}</h3>
                <p className="text-xs text-stone-400 leading-relaxed">{pillar.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0a0a0a] border-t border-white/10 py-8 px-5 text-xs text-stone-400">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="w-4 h-4 text-amber-400" />
            <span className="font-bold text-white">Twiggy Genie</span>
            <span>· India AI Open Round 2</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="/api/health" target="_blank" rel="noreferrer" className="hover:text-amber-400 transition">
              API Health
            </a>
            <span className="font-mono text-stone-500">POST /api/eval/token</span>
            <span className="font-mono text-stone-500">/mcp</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal wrapping our existing AuthView (preserves password rules & demo flow!) */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowAuthModal(false)}
        >
          <div className="relative w-full max-w-[430px] my-auto" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowAuthModal(false)}
              title="Back to landing page"
              className="absolute -top-3 -right-3 z-10 w-9 h-9 rounded-full bg-white text-stone-800 hover:bg-stone-100 shadow-lg flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <AuthView
              notice={notice}
              embedded
              onAuthenticated={(user, token) => {
                setShowAuthModal(false);
                onAuthenticated(user, token);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
