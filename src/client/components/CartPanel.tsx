import { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type { CartView, OrderPreview, OrderRecord } from '../types';

interface Props {
  cart: CartView | null;
  onCartChange: (cart: CartView) => void;
  onOrderPlaced: (order: OrderRecord) => void;
}

export function CartPanel({ cart, onCartChange, onOrderPlaced }: Props) {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function changeQty(dishId: string, qty: number) {
    setError(null);
    setBusy(true);
    try {
      const next = await api.updateCartItem(dishId, Math.max(0, qty));
      onCartChange(next);
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setError(null);
    setBusy(true);
    try {
      const next = await api.clearCart();
      onCartChange(next);
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cart');
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    setError(null);
    setBusy(true);
    setHighValueAck(false);
    try {
      const p = await api.previewOrder(false);
      setPreview(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview order');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrder() {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      const order = await api.placeOrder(preview.confirmation_id, highValueAck);
      setPreview(null);
      setHighValueAck(false);
      const empty = await api.getCart();
      onCartChange(empty);
      onOrderPlaced(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order placement failed');
    } finally {
      setBusy(false);
    }
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-stone-400">
        <ShoppingBag className="w-10 h-10 mb-2 opacity-50" />
        <p className="text-sm font-semibold text-stone-600">Your cart is empty</p>
        <p className="text-xs mt-1 max-w-xs">
          Ask Genie to pick dishes or browse the Explore tab to add safe items.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-stone-100 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-stone-900">{cart.restaurant_name}</h3>
          <div className="flex items-center gap-2 text-[11px] text-stone-500 mt-0.5">
            <span
              className={`px-1.5 py-0.5 rounded font-medium ${
                cart.restaurant_is_open
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-red-50 text-red-700'
              }`}
            >
              {cart.restaurant_is_open ? 'OPEN' : 'CLOSED'}
            </span>
            {cart.estimated_eta_minutes && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" /> {cart.estimated_eta_minutes} min ETA
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleClear}
          disabled={busy}
          title="Clear cart"
          className="text-stone-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {cart.guardrail_warnings.map((w, i) => (
          <div
            key={i}
            className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900"
          >
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
            <span>{w}</span>
          </div>
        ))}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        {cart.items.map((item) => (
          <div
            key={item.dish_id}
            className="rounded-xl border border-stone-200/80 p-3 flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2.5 h-2.5 rounded-sm border shrink-0 ${
                    item.veg_type === 'veg'
                      ? 'border-emerald-600 bg-emerald-500'
                      : item.veg_type === 'egg'
                        ? 'border-amber-600 bg-amber-500'
                        : 'border-red-600 bg-red-500'
                  }`}
                />
                <p className="text-sm font-semibold text-stone-900 truncate">{item.dish_name}</p>
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {item.dish_id} · Spice {item.spice_level}/5 · ₹{item.unit_price}
                {item.jain_friendly ? ' · Jain' : ''}
              </p>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div className="flex items-center border border-stone-200 rounded-lg overflow-hidden bg-stone-50">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => changeQty(item.dish_id, item.quantity - 1)}
                  className="p-1.5 hover:bg-stone-200 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="px-2.5 text-xs font-bold">{item.quantity}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => changeQty(item.dish_id, item.quantity + 1)}
                  className="p-1.5 hover:bg-stone-200 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <span className="text-xs font-bold text-stone-900">₹{item.line_total}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Totals & confirmation */}
      <div className="p-4 border-t border-stone-100 bg-stone-50/70 space-y-2">
        <div className="flex justify-between text-xs text-stone-600">
          <span>Subtotal</span>
          <span>₹{cart.subtotal}</span>
        </div>
        <div className="flex justify-between text-xs text-stone-600">
          <span>Delivery fee</span>
          <span>₹{cart.delivery_fee}</span>
        </div>
        <div className="flex justify-between text-sm font-extrabold text-stone-900 pt-1 border-t border-stone-200">
          <span>Total</span>
          <span>₹{cart.total}</span>
        </div>

        {!preview ? (
          <button
            type="button"
            disabled={busy || !cart.restaurant_is_open}
            onClick={handlePreview}
            className="w-full mt-2 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
          >
            Preview Order & Get Confirmation ID
          </button>
        ) : (
          <div className="mt-2 rounded-xl bg-white border-2 border-orange-300 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-orange-700">
              <ShieldCheck className="w-4 h-4" />
              Ready to Place (Confirmation Ready)
            </div>
            <div className="text-[11px] font-mono bg-stone-50 rounded-lg px-2 py-1 text-stone-600 break-all">
              ID: {preview.confirmation_id}
            </div>
            <p className="text-[11px] text-stone-600">
              Delivering to: <span className="font-medium text-stone-900">{preview.delivery_address}</span>
            </p>

            {preview.requires_high_value_confirmation && (
              <label className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-2 text-[11px] text-red-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={highValueAck}
                  onChange={(e) => setHighValueAck(e.target.checked)}
                  className="mt-0.5 accent-red-600"
                />
                <span>
                  This order is <strong>₹{preview.total}</strong> (above ₹{preview.high_value_threshold}). I confirm a second time that I want to place it.
                </span>
              </label>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setPreview(null); setHighValueAck(false); }}
                className="flex-1 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || (preview.requires_high_value_confirmation && !highValueAck)}
                onClick={handleConfirmOrder}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm & Place
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
