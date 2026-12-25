import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Package, XCircle } from 'lucide-react';
import { api, getStoredToken } from '../api';
import type { OrderRecord } from '../types';

interface Props {
  orders: OrderRecord[];
  onOrdersUpdate: (orders: OrderRecord[]) => void;
  onReorderAsk: (text: string) => void;
}

const STATUS_LABEL: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function OrdersPanel({ orders, onOrdersUpdate, onReorderAsk }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // G3: Subscribe to SSE stream for the most recent active order
  useEffect(() => {
    const active = orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
    if (!active) return;

    const token = getStoredToken();
    const es = new EventSource(
      `/api/orders/${encodeURIComponent(active.id)}/stream?token=${encodeURIComponent(token || '')}`,
    );

    es.onmessage = (event) => {
      try {
        const updated = JSON.parse(event.data) as OrderRecord;
        onOrdersUpdate(orders.map((o) => (o.id === updated.id ? updated : o)));
      } catch {
        // ignore parse errors
      }
    };

    return () => {
      es.close();
    };
  }, [orders.map((o) => `${o.id}:${o.status}`).join(',')]);

  async function handleCancel(orderId: string) {
    setError(null);
    setBusyId(orderId);
    try {
      const updated = await api.cancelOrder(orderId);
      onOrdersUpdate(orders.map((o) => (o.id === updated.id ? updated : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot cancel order');
    } finally {
      setBusyId(null);
    }
  }

  if (orders.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-stone-400">
        <Package className="w-10 h-10 mb-2 opacity-50" />
        <p className="text-sm font-semibold text-stone-600">No orders yet</p>
        <p className="text-xs mt-1 max-w-xs">
          Once you confirm and place an order, live tracking streams right here via SSE.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-4 space-y-3">
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
          {error}
        </div>
      )}
      {orders.map((order) => (
        <div key={order.id} className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-mono text-stone-400">{order.id}</p>
              <h4 className="text-sm font-bold text-stone-900">{order.restaurant_name}</h4>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                order.status === 'DELIVERED'
                  ? 'bg-emerald-50 text-emerald-700'
                  : order.status === 'CANCELLED'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-orange-50 text-orange-700'
              }`}
            >
              {STATUS_LABEL[order.status] ?? order.status}
            </span>
          </div>

          <div className="text-xs text-stone-600 space-y-0.5">
            {order.items.map((i) => (
              <div key={i.dish_id} className="flex justify-between">
                <span>
                  {i.quantity}× {i.dish_name}
                </span>
                <span>₹{i.line_total}</span>
              </div>
            ))}
            <div className="flex justify-between font-bold text-stone-900 pt-1 border-t border-stone-100">
              <span>Total</span>
              <span>₹{order.total}</span>
            </div>
          </div>

          {/* Live status timeline */}
          <div className="flex items-center gap-1 pt-1">
            {order.status_timeline.map((step) => (
              <div key={step.status} className="flex-1 flex flex-col items-center gap-1">
                <div
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    step.status === 'CANCELLED'
                      ? 'bg-red-400'
                      : step.reached
                        ? 'bg-emerald-500'
                        : 'bg-stone-200'
                  }`}
                />
                <span className="text-[9px] text-stone-400 text-center leading-tight">
                  {STATUS_LABEL[step.status] ?? step.status}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-stone-400 inline-flex items-center gap-1">
              {order.status === 'DELIVERED' ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              ) : order.status === 'CANCELLED' ? (
                <XCircle className="w-3 h-3 text-red-500" />
              ) : (
                <Clock className="w-3 h-3 text-orange-500" />
              )}
              ETA {order.eta_minutes} min
            </span>
            <div className="flex gap-2">
              {order.can_cancel && (
                <button
                  type="button"
                  disabled={busyId === order.id}
                  onClick={() => handleCancel(order.id)}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onReorderAsk(`Order my usual from ${order.restaurant_name} again`)
                }
                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 hover:bg-orange-100 cursor-pointer"
              >
                Reorder
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
