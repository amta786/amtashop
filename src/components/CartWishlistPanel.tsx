/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Product, Coupon } from '../types';
import { X, Trash2, ArrowRight, Tag, Heart, ShoppingBag, Percent, RefreshCw } from 'lucide-react';

interface CartWishlistPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CartWishlistPanel: React.FC<CartWishlistPanelProps> = ({ isOpen, onClose }) => {
  const {
    cart,
    savedForLater,
    wishlist,
    currentView,
    setView,
    updateCartQuantity,
    removeFromCart,
    saveForLaterItem,
    moveToCartFromLater,
    toggleWishlist,
    formatPrice,
    t
  } = useApp();

  const [products, setProducts] = useState<Record<string, Product>>({});
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponSuccess, setCouponSuccess] = useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  // Load product catalog metadata for cart items
  useEffect(() => {
    if (cart.length === 0 && savedForLater.length === 0) return;
    
    // Fetch and cache product information
    const ids = Array.from(new Set([
      ...cart.map(i => i.productId),
      ...savedForLater.map(i => i.productId)
    ]));

    Promise.all(ids.map(id => fetch(`/api/products/${id}`).then(res => res.json())))
      .then((prods: Product[]) => {
        const prodMap: Record<string, Product> = {};
        prods.forEach(p => {
          if (p && p.id) prodMap[p.id] = p;
        });
        setProducts(prev => ({ ...prev, ...prodMap }));
      })
      .catch(e => console.error('Error loading cart metadata:', e));
  }, [cart, savedForLater]);

  if (!isOpen) return null;

  // Recalculate financial breakdown
  const subtotal = cart.reduce((sum, item) => {
    const prod = products[item.productId];
    if (!prod) return sum;
    const finalPrice = item.customPrice !== undefined ? item.customPrice : (prod.price * (1 - prod.discount / 100));
    return sum + (finalPrice * item.quantity);
  }, 0);

  // Calculate discounts
  let discountAmount = 0;
  if (appliedCoupon) {
    if (appliedCoupon.type === 'percentage') {
      discountAmount = (subtotal * appliedCoupon.value) / 100;
    } else if (appliedCoupon.type === 'flat') {
      discountAmount = Math.min(subtotal, appliedCoupon.value);
    }
  }

  const taxAmount = (subtotal - discountAmount) * 0.085; // 8.5% est state sales tax
  const shippingCost = subtotal > 50 || (appliedCoupon && appliedCoupon.type === 'free_shipping') ? 0 : 5.99;
  const finalTotal = subtotal - discountAmount + taxAmount + shippingCost;

  const handleValidateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode) return;

    setValidatingCoupon(true);
    setCouponError(null);
    setCouponSuccess(null);

    try {
      const res = await fetch(`/api/coupons/validate?code=${couponCode}&subtotal=${subtotal}`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || 'Coupon code invalid');
      }

      const { coupon } = await res.json();
      setAppliedCoupon(coupon);
      setCouponSuccess(`Promo code "${coupon.code}" successfully applied!`);
    } catch (err: any) {
      setCouponError(err.message || 'Code validation failed');
      setAppliedCoupon(null);
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleCheckoutRedirect = () => {
    onClose();
    // Cache coupon details inside localStorage for checkout use
    if (appliedCoupon) {
      localStorage.setItem('eco_applied_coupon', JSON.stringify(appliedCoupon));
    } else {
      localStorage.removeItem('eco_applied_coupon');
    }
    setView('checkout');
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/50 backdrop-blur-xs flex justify-end">
      {/* Slide-out cart container */}
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 shadow-2xl h-full flex flex-col justify-between border-l border-neutral-100 dark:border-neutral-800 transition-all">
        
        {/* Header section */}
        <div className="p-6 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-neutral-800 dark:text-neutral-100" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white font-sans">{t('cart.title')}</h2>
            <span className="text-xs bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 font-mono font-bold px-2 py-0.5 rounded-full">
              {cart.length}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-400 hover:text-neutral-700"
            id="btn-cart-close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable list items container */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          
          {/* Active Cart Listing */}
          <div className="space-y-4">
            {cart.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-xs text-neutral-400 italic">{t('cart.empty')}</p>
              </div>
            ) : (
              cart.map((item, idx) => {
                const prod = products[item.productId];
                if (!prod) {
                  return (
                    <div key={idx} className="h-16 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                  );
                }
                const discountedPrice = item.customPrice !== undefined ? item.customPrice : (prod.price * (1 - prod.discount / 100));
                return (
                  <div
                    key={`${item.productId}-${JSON.stringify(item.variant)}`}
                    className="flex gap-4 p-3 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800/40 border border-transparent hover:border-neutral-100 dark:hover:border-neutral-800/60 transition duration-300"
                  >
                    <img
                      src={prod.images[0]}
                      alt={prod.name}
                      className="h-16 w-16 rounded-lg object-cover bg-neutral-100 shrink-0"
                    />
                    
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-start gap-1">
                          <div>
                            <h4 className="text-xs font-bold text-neutral-900 dark:text-neutral-100 line-clamp-1">{prod.name}</h4>
                            {item.customPrice !== undefined && (
                              <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 text-[8px] font-mono font-bold uppercase tracking-wider">
                                🤝 Live Bargain Price
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-mono font-bold text-neutral-900 dark:text-neutral-100 shrink-0">
                            {formatPrice(discountedPrice * item.quantity)}
                          </span>
                        </div>
                        
                        {/* Variants */}
                        {Object.entries(item.variant).map(([k, v]) => (
                          <span key={k} className="inline-block text-[10px] text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 rounded-sm font-semibold uppercase mt-0.5 mr-1 font-mono">
                            {k}: {v}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        {/* Quantity controls */}
                        <div className="flex items-center border border-neutral-200 dark:border-neutral-700 rounded-md overflow-hidden">
                          <button
                            onClick={() => updateCartQuantity(item.productId, item.variant, item.quantity - 1)}
                            className="px-2 py-0.5 text-xs font-bold bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100"
                          >
                            -
                          </button>
                          <span className="px-2 text-xs font-mono font-bold text-neutral-800 dark:text-neutral-200">{item.quantity}</span>
                          <button
                            onClick={() => updateCartQuantity(item.productId, item.variant, item.quantity + 1)}
                            className="px-2 py-0.5 text-xs font-bold bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100"
                          >
                            +
                          </button>
                        </div>

                        {/* Actions */}
                        <div className="flex gap-3 text-[11px] font-semibold">
                          <button
                            onClick={() => saveForLaterItem(item.productId, item.variant)}
                            className="text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 transition underline cursor-pointer"
                          >
                            {t('cart.save_later')}
                          </button>
                          <button
                            onClick={() => removeFromCart(item.productId, item.variant)}
                            className="text-red-400 hover:text-red-600 transition"
                            title="Remove item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Section: Save For Later */}
          {savedForLater.length > 0 && (
            <div className="border-t border-neutral-100 dark:border-neutral-800 pt-6 space-y-4">
              <h3 className="text-xs font-black tracking-widest text-neutral-400 uppercase font-mono">
                Saved For Later ({savedForLater.length})
              </h3>
              
              <div className="space-y-3">
                {savedForLater.map((item) => {
                  const prod = products[item.productId];
                  if (!prod) return null;
                  return (
                    <div
                      key={`${item.productId}-${JSON.stringify(item.variant)}`}
                      className="flex gap-3 p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-100 dark:border-neutral-800/80"
                    >
                      <img src={prod.images[0]} alt={prod.name} className="h-12 w-12 rounded object-cover" />
                      <div className="flex-1 flex flex-col justify-between">
                        <div>
                          <h4 className="text-[11px] font-bold text-neutral-800 dark:text-neutral-200 line-clamp-1">{prod.name}</h4>
                          <span className="text-[11px] font-mono text-neutral-500">{formatPrice(prod.price * (1 - prod.discount / 100))}</span>
                        </div>
                        <button
                          onClick={() => moveToCartFromLater(item.productId, item.variant)}
                          className="text-[10px] font-bold text-neutral-900 dark:text-white underline text-left mt-1.5 flex items-center gap-1 cursor-pointer"
                        >
                          {t('cart.move_cart')}
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Pricing & Checkout Summary panel */}
        {cart.length > 0 && (
          <div className="p-6 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 space-y-4">
            
            {/* Promo Codes form */}
            <form onSubmit={handleValidateCoupon} className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder={t('cart.coupon')}
                  disabled={validatingCoupon}
                  className="w-full pl-3 pr-8 py-1.5 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                />
                <Tag className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
              </div>
              <button
                type="submit"
                disabled={validatingCoupon}
                className="px-3 py-1.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-lg flex items-center gap-1 cursor-pointer"
              >
                {validatingCoupon ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : t('cart.coupon_btn')}
              </button>
            </form>

            {couponError && <p className="text-[10px] text-red-500 font-semibold">{couponError}</p>}
            {couponSuccess && <p className="text-[10px] text-green-600 font-semibold flex items-center gap-1"><Percent className="h-3 w-3 text-green-500" /> {couponSuccess}</p>}

            {/* Price breakdown */}
            <div className="space-y-1.5 text-xs text-neutral-500 dark:text-neutral-400 border-b border-neutral-200/50 dark:border-neutral-800/80 pb-3">
              <div className="flex justify-between">
                <span>{t('cart.subtotal')}</span>
                <span className="font-mono font-medium text-neutral-900 dark:text-neutral-200">{formatPrice(subtotal)}</span>
              </div>
              
              {discountAmount > 0 && (
                <div className="flex justify-between text-red-500 font-semibold">
                  <span>{t('cart.discount')}</span>
                  <span className="font-mono">- {formatPrice(discountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between">
                <span>{t('cart.shipping')}</span>
                <span className="font-mono font-medium text-neutral-900 dark:text-neutral-200">{shippingCost === 0 ? 'FREE' : formatPrice(shippingCost)}</span>
              </div>

              <div className="flex justify-between">
                <span>{t('cart.tax')}</span>
                <span className="font-mono font-medium text-neutral-900 dark:text-neutral-200">{formatPrice(taxAmount)}</span>
              </div>
            </div>

            <div className="flex justify-between items-baseline py-1">
              <span className="text-sm font-extrabold text-neutral-900 dark:text-white">{t('cart.total')}</span>
              <span className="text-lg font-black font-mono text-neutral-900 dark:text-white">
                {formatPrice(finalTotal)}
              </span>
            </div>

            {/* Action Checkout */}
            <button
              onClick={handleCheckoutRedirect}
              className="w-full py-3 bg-neutral-950 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 font-bold text-sm rounded-xl transition duration-300 flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-black/10"
              id="btn-checkout"
            >
              <span>{t('cart.checkout_btn')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
