import { useEffect, useState } from 'react';
import { ArrowLeft, Clock, Flame, Search, ShieldAlert, Star } from 'lucide-react';
import { api } from '../api';
import type { CartView, RestaurantItem } from '../types';

interface Props {
  onCartChange: (cart: CartView) => void;
}

export function ExplorePanel({ onCartChange }: Props) {
  const [query, setQuery] = useState('');
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuData, setMenuData] = useState<Awaited<ReturnType<typeof api.getMenu>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadRestaurants(searchText = query) {
    setLoading(true);
    setError(null);
    try {
      const res = await api.searchRestaurants({ query: searchText || undefined, limit: 20 });
      setRestaurants(res.restaurants);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load restaurants');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRestaurants('');
  }, []);

  async function openMenu(id: string) {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMenu(id);
      setSelectedId(id);
      setMenuData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load menu');
    } finally {
      setLoading(false);
    }
  }

  async function handleAdd(dishId: string) {
    setError(null);
    setToast(null);
    try {
      const nextCart = await api.addToCart(dishId, 1);
      onCartChange(nextCart);
      setToast(`Added ${dishId} to cart!`);
      setTimeout(() => setToast(null), 2000);
    } catch (err) {
      // Visually proves server-side guardrails block unsafe items even outside chat!
      setError(err instanceof Error ? err.message : 'Blocked by guardrail');
    }
  }

  if (selectedId && menuData) {
    return (
      <div className="flex flex-col h-full">
        <div className="p-3 border-b border-stone-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => { setSelectedId(null); setMenuData(null); setError(null); }}
            className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-stone-900 truncate">{menuData.restaurant.name}</h3>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  menuData.restaurant.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                }`}
              >
                {menuData.restaurant.is_open ? 'OPEN' : 'CLOSED'}
              </span>
            </div>
            <p className="text-[11px] text-stone-500">
              {menuData.restaurant.id} · {menuData.restaurant.cuisine} · {menuData.restaurant.distance_km} km
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {menuData.restaurant.description_flagged && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                <strong>Prompt injection neutralized:</strong> This restaurant's raw description contained instruction-like text and was stripped safely.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {toast && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2 text-xs text-emerald-700 font-medium">
              {toast}
            </div>
          )}

          {menuData.dishes.map((d) => (
            <div
              key={d.id}
              className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                d.allowed_for_profile ? 'border-stone-200 bg-white' : 'border-red-100 bg-red-50/40'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-sm shrink-0 ${
                      d.veg_type === 'veg' ? 'bg-emerald-500' : d.veg_type === 'egg' ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                  />
                  <p className="text-xs font-bold text-stone-900 truncate">{d.name}</p>
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5 flex items-center gap-2 flex-wrap">
                  <span>₹{d.price}</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="w-3 h-3 text-orange-500" />
                    {d.spice_level}/5
                  </span>
                  <span>{d.eta_minutes}m</span>
                  {d.jain_friendly && <span className="text-emerald-700 font-semibold">Jain</span>}
                  {d.allergens.length > 0 && (
                    <span className="text-red-600">{d.allergens.join(', ')}</span>
                  )}
                </p>
                {!d.allowed_for_profile && d.blocked_reason && (
                  <p className="text-[10px] text-red-600 mt-1 line-clamp-2">{d.blocked_reason}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleAdd(d.id)}
                className={`shrink-0 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                  d.allowed_for_profile && menuData.restaurant.is_open
                    ? 'bg-orange-600 hover:bg-orange-700 text-white'
                    : 'bg-stone-200 hover:bg-red-100 text-stone-600'
                }`}
                title={!d.allowed_for_profile ? 'Test server-side guardrail block' : 'Add to cart'}
              >
                {d.allowed_for_profile && menuData.restaurant.is_open ? 'Add' : 'Test block'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <form
        onSubmit={(e) => { e.preventDefault(); void loadRestaurants(query); }}
        className="p-3 border-b border-stone-100 flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dish, cuisine, or R001..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </div>
        <button
          type="submit"
          className="px-3 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold cursor-pointer"
        >
          Go
        </button>
      </form>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {error && <p className="text-xs text-red-600 px-1">{error}</p>}
        {loading && <p className="text-xs text-stone-400 px-1">Loading...</p>}
        {restaurants.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => openMenu(r.id)}
            className="w-full text-left rounded-xl border border-stone-200 hover:border-orange-300 bg-white p-3 transition cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-stone-900 truncate">
                  {r.name} <span className="font-normal text-stone-400">({r.id})</span>
                </p>
                <p className="text-[11px] text-stone-500">{r.cuisine} · {r.city}</p>
              </div>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                  r.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                }`}
              >
                {r.is_open ? 'OPEN' : 'CLOSED'}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-stone-600 mt-2">
              <span className="inline-flex items-center gap-0.5 font-medium">
                <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {r.rating}
              </span>
              <span className="inline-flex items-center gap-0.5">
                <Clock className="w-3 h-3 text-stone-400" /> {r.eta_minutes}m
              </span>
              <span>{r.matching_dish_count} safe dishes</span>
              {r.description_flagged && (
                <span className="inline-flex items-center gap-0.5 text-amber-700 font-semibold">
                  <ShieldAlert className="w-3 h-3" /> sanitized
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
