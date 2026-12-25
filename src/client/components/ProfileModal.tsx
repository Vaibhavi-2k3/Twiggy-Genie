import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { api } from '../api';
import { ALLERGEN_OPTIONS, CITIES, DIET_OPTIONS, type Diet, type UserProfile } from '../types';

interface Props {
  user: UserProfile;
  token: string;
  onClose: () => void;
  onSaved: (user: UserProfile) => void;
}

export function ProfileModal({ user, token, onClose, onSaved }: Props) {
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [budget, setBudget] = useState(user.budget);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mcpUrl = `${window.location.origin}/mcp`;

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.updateProfile({
        name,
        diet,
        allergens,
        city,
        address,
        budget: Number(budget) || 500,
      });
      onSaved(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setBusy(false);
    }
  }

  async function copyToken() {
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-stone-900">Profile & MCP Connection</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-stone-600">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-600">Budget (₹)</label>
              <input
                type="number"
                min={50}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-stone-600">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white"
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
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white"
              >
                {DIET_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-stone-600">Saved Delivery Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-stone-600">Allergens (hard-blocked in code)</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ALLERGEN_OPTIONS.map((al) => (
                <button
                  key={al}
                  type="button"
                  onClick={() => toggleAllergen(al)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                    allergens.includes(al)
                      ? 'bg-red-50 border-red-300 text-red-700'
                      : 'bg-white border-stone-200 text-stone-600'
                  }`}
                >
                  {al.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            {busy ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        {/* Copyable MCP details for Claude Desktop / Cursor / MCP Inspector */}
        <div className="border-t border-stone-100 pt-4 space-y-2">
          <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wide">
            Connect Any MCP Client
          </h4>
          <p className="text-[11px] text-stone-500">
            Endpoint (Streamable HTTP): <code className="bg-stone-100 px-1.5 py-0.5 rounded">{mcpUrl}</code>
          </p>
          <div className="flex items-center gap-2 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
            <code className="text-[11px] font-mono text-stone-700 truncate flex-1">{token}</code>
            <button
              type="button"
              onClick={copyToken}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:text-orange-700 shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="text-[10px] text-stone-400">
            Header: <code>Authorization: Bearer &lt;token&gt;</code> · Or mint a fresh test profile via <code>POST /api/eval/token</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
