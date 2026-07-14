/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Order } from '../types';
import { Package, Truck, Receipt, Calendar, CreditCard, ChevronRight, XCircle, Clock } from 'lucide-react';

export const OrderHistory: React.FC = () => {
  const { user, formatPrice } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);
  const [updatedUser, setUpdatedUser] = useState<any>(null);

  const loadCustomerOrders = () => {
    setLoading(true);
    // Fetch orders. If customer exists, filter. Otherwise fetch all for beautiful demo preview.
    const url = user ? `/api/orders?userId=${user.id}` : '/api/orders';
    fetch(url)
      .then(res => res.json())
      .then(data => {
        setOrders(data.items);
        setLoading(false);
      })
      .catch(e => {
        console.error(e);
        setLoading(false);
      });
  };

  useEffect(() => {
    loadCustomerOrders();
    if (user) {
      fetch(`/api/users/${user.id}`)
        .then(res => res.json())
        .then(data => setUpdatedUser(data))
        .catch(err => console.error('Failed to load updated user profile details:', err));
    }
  }, [user]);

  const handleCancelOrderClick = async (orderId: string) => {
    if (!confirm('Are you sure you want to cancel this order shipment?')) return;

    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
      if (res.ok) {
        loadCustomerOrders();
      } else {
        const data = await res.json();
        alert(data.message || 'Cannot cancel order');
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center">
        <div className="h-12 w-12 border-4 border-neutral-900 border-t-transparent dark:border-white rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm text-neutral-500">Retrieving buyer order records...</p>
      </div>
    );
  }

  return (
    <div className="py-6 max-w-4xl mx-auto px-4" id="order-history-view">
      <div className="space-y-2 mb-8">
        <h2 className="text-2xl font-black font-sans tracking-tight text-neutral-900 dark:text-white">
          Shipment Tracking & Order History
        </h2>
        <p className="text-xs text-neutral-500">
          Track active deliveries, print invoices, or manage order cancellations.
        </p>
      </div>

      {/* PostgreSQL Loyalty card */}
      {user && updatedUser && (
        <div className="mb-8 p-6 bg-gradient-to-r from-neutral-900 via-neutral-800 to-neutral-950 text-white rounded-3xl shadow-xl border border-neutral-800 relative overflow-hidden" id="loyalty-card">
          {/* Decorative background grid */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
          
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[10px] uppercase font-black font-mono px-2.5 py-1 rounded-full ${
                  updatedUser.loyaltyTier === 'Platinum' ? 'bg-indigo-600 text-white animate-pulse' :
                  updatedUser.loyaltyTier === 'Gold' ? 'bg-amber-500 text-black' :
                  updatedUser.loyaltyTier === 'Silver' ? 'bg-zinc-300 text-black' :
                  'bg-orange-700 text-white'
                }`}>
                  {updatedUser.loyaltyTier || 'Bronze'} Tier Account
                </span>
                <span className="text-[10px] bg-neutral-800 text-neutral-400 font-mono px-2.5 py-1 rounded-full border border-neutral-700">
                  PostgreSQL Verified Ledger
                </span>
              </div>
              <h3 className="text-xl font-bold tracking-tight">
                Welcome back, {updatedUser.name}
              </h3>
              <p className="text-xs text-neutral-400 max-w-md">
                Your purchases are recorded in our secure transaction ledger. Higher loyalty tiers unlock increased cashback rewards on future orders.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 md:gap-8">
              <div className="p-3 bg-neutral-900/50 rounded-2xl border border-neutral-800 text-center sm:text-left">
                <span className="text-[10px] text-neutral-500 uppercase font-black font-mono block">Total Spent</span>
                <span className="text-lg font-mono font-bold text-white">
                  {formatPrice(updatedUser.totalSpent || 0)}
                </span>
              </div>
              <div className="p-3 bg-neutral-900/50 rounded-2xl border border-neutral-800 text-center sm:text-left">
                <span className="text-[10px] text-neutral-500 uppercase font-black font-mono block">Cashback Rate</span>
                <span className="text-lg font-mono font-bold text-amber-400">
                  {updatedUser.loyaltyTier === 'Platinum' ? '15%' :
                   updatedUser.loyaltyTier === 'Gold' ? '10%' :
                   updatedUser.loyaltyTier === 'Silver' ? '5%' : '2%'}
                </span>
              </div>
            </div>
          </div>

          {/* Progress bar to next tier */}
          <div className="mt-6 pt-4 border-t border-neutral-800">
            <div className="flex justify-between items-center text-[10px] font-mono text-neutral-400 mb-2">
              <span>Tier Progression</span>
              <span>
                {updatedUser.totalSpent >= 1500 ? 'Platinum Tier Maxed!' :
                 updatedUser.totalSpent >= 500 ? `Next Tier: Platinum (Spend ${formatPrice(1500 - updatedUser.totalSpent)} more)` :
                 updatedUser.totalSpent >= 100 ? `Next Tier: Gold (Spend ${formatPrice(500 - updatedUser.totalSpent)} more)` :
                 `Next Tier: Silver (Spend ${formatPrice(100 - updatedUser.totalSpent)} more)`}
              </span>
            </div>
            <div className="w-full bg-neutral-900 rounded-full h-2 overflow-hidden border border-neutral-800">
              <div 
                className="bg-gradient-to-r from-amber-500 to-indigo-600 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${
                    updatedUser.totalSpent >= 1500 ? 100 :
                    updatedUser.totalSpent >= 500 ? ((updatedUser.totalSpent - 500) / 1000) * 100 :
                    updatedUser.totalSpent >= 100 ? ((updatedUser.totalSpent - 100) / 400) * 100 :
                    Math.min(100, ((updatedUser.totalSpent || 0) / 100) * 100)
                  }%`
                }}
              />
            </div>
          </div>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl">
          <Package className="h-12 w-12 text-neutral-300 mx-auto mb-4" />
          <p className="text-xs text-neutral-400 italic">No historical orders found on your account.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((ord) => {
            const isCancellable = ord.orderStatus === 'processing';
            return (
              <div
                key={ord.id}
                className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl p-6 shadow-md space-y-6"
                id={`order-block-${ord.id}`}
              >
                {/* Header detail */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-neutral-100 dark:border-neutral-800">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <div>
                      <span className="text-neutral-400 font-semibold block">Date Placed</span>
                      <span className="font-sans font-bold text-neutral-800 dark:text-neutral-200">
                        {new Date(ord.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 font-semibold block">Order Ref</span>
                      <span className="font-mono font-bold text-neutral-950 dark:text-neutral-100">{ord.id}</span>
                    </div>
                    <div>
                      <span className="text-neutral-400 font-semibold block">Total Amount</span>
                      <span className="font-mono font-black text-neutral-950 dark:text-neutral-100">{formatPrice(ord.totalAmount)}</span>
                    </div>
                  </div>

                  <div className="flex gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => setSelectedInvoiceOrder(ord)}
                      className="flex-1 sm:flex-initial px-3 py-1.5 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Invoice Slip
                    </button>
                    
                    {isCancellable && (
                      <button
                        onClick={() => handleCancelOrderClick(ord.id)}
                        className="flex-1 sm:flex-initial px-3 py-1.5 border border-red-100 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>

                {/* Tracking Stepper */}
                <div className="space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-neutral-400 font-semibold flex items-center gap-1">
                      <Truck className="h-3.5 w-3.5 text-neutral-500" />
                      Shipping Carrier: {ord.trackingCarrier || 'Standard Delivery'}
                    </span>
                    <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">
                      Tracking: {ord.trackingNumber || 'Unassigned'}
                    </span>
                  </div>

                  {/* Horizontal visual stepper lines */}
                  <div className="grid grid-cols-4 gap-2 pt-2">
                    {['processing', 'shipped', 'delivered'].map((st, idx, arr) => {
                      const stages = ['processing', 'shipped', 'delivered', 'cancelled', 'returned'];
                      const currentStageIdx = stages.indexOf(ord.orderStatus);
                      const isCompleted = ord.orderStatus === 'cancelled' || ord.orderStatus === 'returned'
                        ? false
                        : idx <= currentStageIdx;

                      let stageLabel = st;
                      if (ord.orderStatus === 'cancelled' && idx === 0) stageLabel = 'cancelled';
                      if (ord.orderStatus === 'returned' && idx === 2) stageLabel = 'returned';

                      return (
                        <div key={st} className="space-y-1 text-center">
                          <div className={`h-1.5 rounded-full ${isCompleted || ord.orderStatus === 'cancelled' ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-100 dark:bg-neutral-800'}`} />
                          <span className="block text-[9px] font-black tracking-widest uppercase font-mono text-neutral-400 capitalize">{stageLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Items detail list */}
                <div className="space-y-3 pt-2">
                  {ord.items.map((item, iIdx) => (
                    <div key={iIdx} className="flex gap-4 text-xs items-center justify-between">
                      <div className="flex gap-3 items-center">
                        <img src={item.image} alt={item.name} className="h-12 w-12 rounded-lg object-cover" />
                        <div>
                          <h4 className="font-bold text-neutral-900 dark:text-neutral-100">{item.name}</h4>
                          {Object.entries(item.variant).map(([k, v]) => (
                            <span key={k} className="inline-block text-[9px] text-neutral-400 font-mono font-bold mr-2">{k}: {v}</span>
                          ))}
                          <span className="block text-[10px] text-neutral-400 mt-0.5">Quantity: {item.quantity}</span>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-neutral-950 dark:text-neutral-100">{formatPrice(item.price * item.quantity)}</span>
                    </div>
                  ))}
                </div>

                {/* Status description tracking history bubbles */}
                <div className="bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-neutral-100 dark:border-neutral-800/60 text-xs space-y-2">
                  <span className="block font-bold text-neutral-800 dark:text-neutral-200">Logistics Milestones</span>
                  <div className="space-y-2 max-h-[120px] overflow-y-auto">
                    {ord.trackingHistory.map((hist, hIdx) => (
                      <div key={hIdx} className="flex gap-2 items-start text-[11px]">
                        <Clock className="h-3.5 w-3.5 text-neutral-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-neutral-700 dark:text-neutral-300">
                            {hist.status} — <span className="font-medium text-neutral-400">{new Date(hist.date).toLocaleString()}</span>
                          </p>
                          <p className="text-neutral-500 mt-0.5">{hist.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PRINTABLE DIGITAL INVOICE DIALOG SLIP */}
      {selectedInvoiceOrder && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white text-neutral-950 p-8 rounded-2xl w-full max-w-lg shadow-2xl space-y-6 relative border border-neutral-200 font-sans">
            
            {/* Invoice brand logo header */}
            <div className="flex justify-between items-start border-b border-neutral-200 pb-4">
              <div>
                <div className="bg-neutral-950 text-white px-2 py-0.5 rounded font-mono font-bold tracking-widest text-sm w-fit">
                  APEX CRAFT
                </div>
                <p className="text-[10px] text-neutral-400 mt-1 uppercase tracking-wider font-mono font-bold">Tax Invoice Receipt</p>
              </div>
              <div className="text-right text-[11px] text-neutral-500">
                <p className="font-bold">Date: {new Date(selectedInvoiceOrder.createdAt).toLocaleDateString()}</p>
                <p>Order Ref: {selectedInvoiceOrder.id}</p>
              </div>
            </div>

            {/* Address rows */}
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="font-semibold text-neutral-400 block mb-1">Billing Supplier</span>
                <p className="font-bold">AWF Operations Center</p>
                <p className="text-neutral-500">100 Innovation Way, Suite 400</p>
                <p className="text-neutral-500">San Francisco, CA 94107</p>
              </div>
              <div>
                <span className="font-semibold text-neutral-400 block mb-1">Recipient Destination</span>
                <p className="font-bold">{selectedInvoiceOrder.shippingAddress.name}</p>
                <p className="text-neutral-500">{selectedInvoiceOrder.shippingAddress.street}</p>
                <p className="text-neutral-500">{selectedInvoiceOrder.shippingAddress.city}, {selectedInvoiceOrder.shippingAddress.state} {selectedInvoiceOrder.shippingAddress.postalCode}</p>
              </div>
            </div>

            {/* Items summary */}
            <div className="border-t border-neutral-200 pt-4 space-y-2">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-100 text-neutral-400 font-mono text-[10px] uppercase">
                    <th className="py-2">Item Description</th>
                    <th className="py-2 text-center">Qty</th>
                    <th className="py-2 text-right">Unit Price</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedInvoiceOrder.items.map((item, iIdx) => (
                    <tr key={iIdx} className="border-b border-neutral-100">
                      <td className="py-2">
                        <p className="font-bold">{item.name}</p>
                        {Object.entries(item.variant).map(([k,v]) => (
                          <span key={k} className="text-[9px] text-neutral-400 mr-2 uppercase font-mono">{k}: {v}</span>
                        ))}
                      </td>
                      <td className="py-2 text-center font-mono">{item.quantity}</td>
                      <td className="py-2 text-right font-mono">{formatPrice(item.price)}</td>
                      <td className="py-2 text-right font-mono font-bold">{formatPrice(item.price * item.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial breakdown */}
            <div className="border-t border-neutral-200 pt-4 text-xs flex justify-end">
              <div className="w-1/2 space-y-1.5 text-neutral-500">
                {selectedInvoiceOrder.discountAmount > 0 && (
                  <div className="flex justify-between text-red-500 font-semibold">
                    <span>Discount Applied</span>
                    <span className="font-mono">- {formatPrice(selectedInvoiceOrder.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Shipping Cost</span>
                  <span className="font-mono font-bold text-neutral-950">{selectedInvoiceOrder.shippingCost === 0 ? 'FREE' : formatPrice(selectedInvoiceOrder.shippingCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Est. Tax (8.5%)</span>
                  <span className="font-mono font-bold text-neutral-950">{formatPrice(selectedInvoiceOrder.taxAmount)}</span>
                </div>
                <div className="border-t border-neutral-200 pt-2 flex justify-between font-black text-neutral-950 text-sm">
                  <span>Authorized Total</span>
                  <span className="font-mono">{formatPrice(selectedInvoiceOrder.totalAmount)}</span>
                </div>
              </div>
            </div>

            {/* Print trigger actions */}
            <div className="flex gap-2 pt-4">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2 bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-bold rounded-lg cursor-pointer transition"
              >
                Print PDF Invoice
              </button>
              <button
                onClick={() => setSelectedInvoiceOrder(null)}
                className="flex-1 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-bold rounded-lg cursor-pointer transition"
              >
                Close Slip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
