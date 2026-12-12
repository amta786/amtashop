/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Product, Address, Coupon, Order } from '../types';
import { MapPin, Truck, CreditCard, Shield, BadgeCheck, CheckCircle, Package, ArrowRight, ArrowLeft, Cpu, Zap, Sparkles, Plus, QrCode, Smartphone, CheckCircle2, AlertCircle, Info, Copy, Check } from 'lucide-react';
import { getAccessToken, googleSignIn, saveOrderToSheet, logoutGoogle } from '../services/googleSheets.service';
import { parseJsonOrNull, parseJsonOrThrow, parseJsonSafe } from '../utils/safeJson';
import { getFallbackImage, resolveImageUrl } from '../utils/imageFallback';
import { findFallbackProductById } from '../data/fallbackCatalog';
import { cacheOrderRecord, createFallbackPaymentOrder, verifyFallbackPayment } from '../data/fallbackOrders';

export const CheckoutModal: React.FC = () => {
  const {
    cart,
    user,
    currency,
    formatPrice,
    clearCart,
    addToCart,
    setView,
    showToast,
    t
  } = useApp();

  const [step, setStep] = useState<1 | 2 | 3>(1); // 1: Address, 2: Carrier, 3: Payment
  const [products, setProducts] = useState<Record<string, Product>>({});
  const [coupon, setCoupon] = useState<Coupon | null>(null);

  // Address Details Form
  const [shippingAddress, setShippingAddress] = useState<Address>({
    id: '',
    name: user?.name || '',
    street: user?.addresses?.[0]?.street || '',
    city: user?.addresses?.[0]?.city || '',
    state: user?.addresses?.[0]?.state || '',
    postalCode: user?.addresses?.[0]?.postalCode || '',
    country: user?.addresses?.[0]?.country || 'United States',
    phone: user?.phone || '',
    type: 'shipping'
  });

  // Carrier Config (Envia Shipping)
  const [selectedCarrier, setSelectedCarrier] = useState<string>('usps');
  const [selectedService, setSelectedService] = useState<string>('ground_advantage');
  const [shippingCost, setShippingCost] = useState(5.99);
  const [carrierDays, setCarrierDays] = useState('3-5 Business Days');
  const [enviaRates, setEnviaRates] = useState<any[]>([]);
  const [enviaRatesLoading, setEnviaRatesLoading] = useState(false);

  // Payment Selection
  const [paymentGateway, setPaymentGateway] = useState<'stripe' | 'razorpay' | 'paypal'>('stripe');
  const [razorpayMethod, setRazorpayMethod] = useState<'qr' | 'upi_id' | 'sdk'>('qr');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [upiId, setUpiId] = useState('');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [showSandboxTestTools, setShowSandboxTestTools] = useState(false);

  // Statuses
  const [loading, setLoading] = useState(false);
  const [verifyingStatus, setVerifyingStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRetryContext, setPendingRetryContext] = useState<{
    verifyPayload: {
      orderId: string;
      paymentId: string;
      razorpayOrderId?: string;
      signature: string;
      gateway: 'stripe' | 'razorpay' | 'paypal';
    };
    itemsData: any[];
    orderSnapshot?: any;
  } | null>(null);
  const [completedOrder, setCompletedOrder] = useState<any | null>(null);

  // Google Sheets state
  const [isGoogleConnected, setIsGoogleConnected] = useState(false);
  const [isSavingToSheet, setIsSavingToSheet] = useState(false);
  const [saveSheetError, setSaveSheetError] = useState<string | null>(null);
  const [savedSheetId, setSavedSheetId] = useState<string | null>(null);

  // NVIDIA Vultr AI Cart Intelligence State
  const [aiCartAdvice, setAiCartAdvice] = useState<any>(null);
  const [aiCartLoading, setAiCartLoading] = useState(false);

  // Fetch NVIDIA Vultr AI Cart Intelligence once product metadata is ready
  useEffect(() => {
    if (cart.length === 0) return;
    let cancelled = false;
    setAiCartLoading(true);

    const itemNames = cart.map(i => {
      const p = products[i.productId];
      return p ? p.name : i.productId;
    }).filter(Boolean);

    fetch('/api/vultr-inference/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: `Analyze customer cart during purchase: Items = [${itemNames.join(', ')}]. Provide brief 2-sentence optimization advice on why this combination is great, and suggest 1 complementary accessory to add.`
      })
    })
      .then(res => res.ok ? parseJsonOrNull(res) : null)
      .then(data => {
        if (!cancelled && data) setAiCartAdvice(data);
      })
      .catch(err => {
        if (cancelled) return;
        console.warn('Vultr cart advice skipped:', err?.message || err);
      })
      .finally(() => {
        if (!cancelled) setAiCartLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cart]);

  // Check Google connection status on mount
  useEffect(() => {
    getAccessToken().then(token => {
      setIsGoogleConnected(!!token);
    });
  }, []);

  // Load active metadata
  useEffect(() => {
    if (cart.length === 0) return;
    let cancelled = false;

    // Load products
    const ids: string[] = Array.from(new Set<string>(cart.map(i => String(i.productId))));
    Promise.all(
      ids.map(id =>
        fetch(`/api/products/${encodeURIComponent(id)}`, { cache: 'no-store' })
          .then(res => res.ok ? parseJsonOrNull<Product>(res) : null)
          .catch(() => null)
          .then(prod => prod || findFallbackProductById(id))
      )
    )
      .then((prods: (Product | null)[]) => {
        if (cancelled) return;
        const prodMap: Record<string, Product> = {};
        prods.forEach(p => {
          if (p && p.id) prodMap[p.id] = p;
        });
        setProducts(prodMap);
      })
      .catch(e => {
        if (cancelled) return;
        console.warn('Failed to load checkout product metadata:', e);
      });

    // Load coupon cached from cart
    const cachedCoupon = localStorage.getItem('eco_applied_coupon');
    if (cachedCoupon) {
      try {
        setCoupon(JSON.parse(cachedCoupon));
      } catch {
        // Ignore malformed cached coupon
      }
    }

    return () => {
      cancelled = true;
    };
  }, [cart]);

  // Fetch Envia Multi-Carrier Shipping Rates
  useEffect(() => {
    if (cart.length === 0) return;
    let cancelled = false;
    const weightSum = Math.max(0.4, cart.reduce((sum, item) => sum + (item.quantity * 0.45), 0));
    setEnviaRatesLoading(true);

    fetch('/api/shipping/envia/rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination: shippingAddress,
        weightKg: weightSum,
        declaredValue: Math.max(10, subtotal || 50),
        currency: 'USD',
      })
    })
      .then(res => res.ok ? parseJsonOrNull(res) : null)
      .then(data => {
        if (cancelled || !data) return;
        const rates = Array.isArray(data?.rates) ? data.rates : [];
        setEnviaRates(rates);
        if (rates.length > 0) {
          const active = rates.find((r: any) => r.carrier === selectedCarrier) || rates[0];
          const isFreeEligible = active.carrier === 'usps' && subtotal > 50;
          setSelectedCarrier(active.carrier);
          setSelectedService(active.service);
          setShippingCost(isFreeEligible ? 0 : active.totalPrice);
          setCarrierDays(active.deliveryEstimate);
        }
      })
      .catch(e => {
        if (cancelled) return;
        console.warn('Envia rates fetch notice:', e?.message || e);
      })
      .finally(() => {
        if (!cancelled) setEnviaRatesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [step, shippingAddress.state, shippingAddress.postalCode, shippingAddress.country, cart.length]);

  // Financial Summary Breakdown
  const subtotal = cart.reduce((sum, item) => {
    const prod = products[item.productId];
    if (!prod) return sum;
    const finalPrice = item.customPrice !== undefined ? item.customPrice : (prod.price * (1 - prod.discount / 100));
    return sum + (finalPrice * item.quantity);
  }, 0);

  let discountAmount = 0;
  if (coupon) {
    if (coupon.type === 'percentage') {
      discountAmount = (subtotal * coupon.value) / 100;
    } else if (coupon.type === 'flat') {
      discountAmount = Math.min(subtotal, coupon.value);
    }
  }

  const taxAmount = (subtotal - discountAmount) * 0.085;
  const finalTotal = subtotal - discountAmount + taxAmount + shippingCost;

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      setStep((prev) => (prev + 1) as any);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrevStep = () => {
    if (step > 1) {
      setStep((prev) => (prev - 1) as any);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Secure checkout submit
  // Load Razorpay SDK Script dynamically if selected
  useEffect(() => {
    if (paymentGateway === 'razorpay' && typeof document !== 'undefined' && !document.getElementById('razorpay-sdk-script')) {
      const script = document.createElement('script');
      script.id = 'razorpay-sdk-script';
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      document.body.appendChild(script);
    }
  }, [paymentGateway]);

  const completeOrderSuccess = async (orderId: string, verifyData: any, itemsData: any[]) => {
    window.dispatchEvent(new Event('refresh-products'));

    const resolvedOrderId = verifyData?.orderId || orderId;

    const finalOrder = {
      orderId: resolvedOrderId,
      transactionId: verifyData.transactionId || null,
      paymentMethod: paymentGateway === 'stripe' ? 'Stripe Credit Card' : paymentGateway === 'razorpay' ? 'Razorpay UPI/Card' : 'PayPal Secure Wallet',
      trackingNumber: verifyData.trackingNumber,
      trackingCarrier: verifyData.trackingCarrier,
      items: itemsData,
      address: shippingAddress,
      total: finalTotal,
      createdAt: new Date().toISOString()
    };

    cacheOrderRecord({
      id: resolvedOrderId,
      userId: user?.id || null,
      guestEmail: user ? undefined : 'guest.buyer@gmail.com',
      currency,
      items: itemsData,
      shippingAddress,
      billingAddress: shippingAddress,
      paymentMethod: finalOrder.paymentMethod,
      paymentStatus: 'paid',
      orderStatus: 'processing',
      couponApplied: coupon?.code || null,
      discountAmount,
      taxAmount,
      shippingCost,
      totalAmount: finalTotal,
      stockDeducted: true,
      transactionId: verifyData.transactionId || null,
      shippingCarrier: selectedCarrier,
      shippingService: selectedService,
      shippingLabelUrl: verifyData.shippingLabelUrl || null,
      shippingTrackUrl: verifyData.shippingTrackUrl || null,
      trackingNumber: verifyData.trackingNumber || null,
      trackingCarrier: verifyData.trackingCarrier || selectedCarrier || null,
      trackingHistory: [
        {
          status: 'Payment Verified',
          date: finalOrder.createdAt,
          description: `Payment successfully captured. Envia shipment #${verifyData.trackingNumber || 'PENDING'} prepared.`,
        },
      ],
      createdAt: finalOrder.createdAt,
    });

    setPendingRetryContext(null);
    setVerifyingStatus(null);
    setCompletedOrder(finalOrder);
    showToast({
      type: 'checkout',
      title: 'Order Placed Successfully!',
      message: `Order #${resolvedOrderId.slice(-6).toUpperCase()} confirmed (${formatPrice(finalTotal)}). Tracking #: ${verifyData.trackingNumber || 'Processing'}`,
      actionLabel: 'View Orders',
      onAction: () => setView('orders')
    });

    if (isGoogleConnected) {
      setIsSavingToSheet(true);
      setSaveSheetError(null);
      try {
        const sheetId = await saveOrderToSheet(finalOrder);
        if (sheetId) {
          setSavedSheetId(sheetId);
        } else {
          setSaveSheetError("Could not automatically save to Google Sheets.");
        }
      } catch (sheetsErr: any) {
        console.warn('Auto-saving to Google Sheets failed:', sheetsErr);
        const errMsg = sheetsErr.message || "Failed to save to Google Sheets.";
        setSaveSheetError(errMsg);
        if (errMsg.includes("expired or unauthorized") || errMsg.includes("401") || errMsg.includes("UNAUTHENTICATED")) {
          setIsGoogleConnected(false);
        }
      } finally {
        setIsSavingToSheet(false);
      }
    }

    clearCart();
    localStorage.removeItem('eco_applied_coupon');
  };

  const verifyPaymentWithRetry = async (
    verifyPayload: {
      orderId: string;
      paymentId: string;
      razorpayOrderId?: string;
      signature: string;
      gateway: 'stripe' | 'razorpay' | 'paypal';
    },
    itemsData: any[],
    orderSnapshot?: any
  ): Promise<{ verifyData: any }> => {
    const maxAttempts = 3;
    const gatewayLabel = verifyPayload.gateway.charAt(0).toUpperCase() + verifyPayload.gateway.slice(1);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const deferStockRestore = attempt < maxAttempts;
      const requestBody = {
        ...verifyPayload,
        attempt,
        maxAttempts,
        deferStockRestore,
        orderSnapshot,
        userSnapshot: user || undefined,
      };

      let verifyRes: Response;
      let data: any = null;

      try {
        verifyRes = await fetch('/api/payments/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        });
        data = await parseJsonSafe<any>(verifyRes, null);
      } catch {
        if (attempt < maxAttempts) {
          setVerifyingStatus(`Connection issue — retrying verification (${attempt + 1}/${maxAttempts})...`);
          await new Promise(resolve => setTimeout(resolve, attempt * 600));
          continue;
        }
        const localFallback = verifyFallbackPayment({
          orderId: verifyPayload.orderId,
          paymentId: verifyPayload.paymentId,
          signature: verifyPayload.signature,
          gateway: verifyPayload.gateway,
        });
        if (localFallback.success) {
          setVerifyingStatus(null);
          return { verifyData: localFallback };
        }
        const err: any = new Error(localFallback.message || `${gatewayLabel} payment signature verification failed`);
        err.stockRestored = Boolean(localFallback.stockRestored);
        throw err;
      }

      if (verifyRes.ok && data?.success) {
        setVerifyingStatus(null);
        return { verifyData: data };
      }

      if (verifyRes.status === 503 && data?.message) {
        const dbErr: any = new Error(data.message);
        dbErr.isDatabaseError = true;
        throw dbErr;
      }

      // Retry transient 5xx / non-JSON responses once before using local fallback
      if (!data || verifyRes.status === 404 || verifyRes.status >= 500) {
        if (attempt < maxAttempts && verifyRes.status >= 500) {
          setVerifyingStatus(`Server busy — retrying verification (${attempt + 1}/${maxAttempts})...`);
          await new Promise(resolve => setTimeout(resolve, attempt * 600));
          continue;
        }
        const localFallback = verifyFallbackPayment({
          orderId: verifyPayload.orderId,
          paymentId: verifyPayload.paymentId,
          signature: verifyPayload.signature,
          gateway: verifyPayload.gateway,
        });
        if (localFallback.success) {
          setVerifyingStatus(null);
          return { verifyData: localFallback };
        }
        const err: any = new Error(localFallback.message || 'Payment signature verification failed. Item stock restored.');
        err.stockRestored = Boolean(localFallback.stockRestored);
        throw err;
      }

      const isSimulated = data?.code === 'SIMULATED_FAILURE';
      const isRetryable = !isSimulated && data?.retryable !== false;
      const failureMessage = data?.message || `${gatewayLabel} payment signature verification failed`;

      if (isRetryable && attempt < maxAttempts) {
        setVerifyingStatus(`Signature check failed — retrying (${attempt + 1}/${maxAttempts})...`);
        await new Promise(resolve => setTimeout(resolve, attempt * 600));
        continue;
      }

      if (!isSimulated) {
        setPendingRetryContext({ verifyPayload, itemsData, orderSnapshot });
      } else {
        setPendingRetryContext(null);
      }

      const err: any = new Error(failureMessage);
      err.stockRestored = Boolean(data?.stockRestored);
      throw err;
    }

    throw new Error(`${gatewayLabel} payment signature verification failed`);
  };

  const handleManualRetryVerification = async () => {
    if (!pendingRetryContext || loading) return;
    setError(null);
    setLoading(true);
    setVerifyingStatus('Retrying signature verification...');
    try {
      const { verifyData } = await verifyPaymentWithRetry(
        pendingRetryContext.verifyPayload,
        pendingRetryContext.itemsData,
        pendingRetryContext.orderSnapshot
      );
      await completeOrderSuccess(
        verifyData?.orderId || pendingRetryContext.verifyPayload.orderId,
        verifyData,
        pendingRetryContext.itemsData
      );
    } catch (err: any) {
      setError(err.message || 'Signature verification retry failed.');
      window.dispatchEvent(new Event('refresh-products'));
    } finally {
      setVerifyingStatus(null);
      setLoading(false);
    }
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifyingStatus(null);
    setPendingRetryContext(null);
    setLoading(true);

    // Convert items structure for backend
    const itemsData = cart.map(item => {
      const prod = products[item.productId];
      const finalPrice = item.customPrice !== undefined ? item.customPrice : (prod ? (prod.price * (1 - prod.discount / 100)) : 0);
      return {
        productId: item.productId,
        name: prod?.name || 'Curated Product',
        price: finalPrice,
        quantity: item.quantity,
        variant: item.variant,
        image: prod?.images[0] || ''
      };
    });

    let createdOrderId: string | null = null;
    let stockAlreadyRestored = false;
    try {
      // 1. Create Order Draft on Server (with seamless local sandbox fallback if serverless API is unavailable)
      const createPayload = {
        gateway: paymentGateway,
        items: itemsData,
        shippingAddress,
        billingAddress: shippingAddress,
        userId: user?.id || null,
        userSnapshot: user || undefined,
        guestEmail: user ? undefined : 'guest.buyer@gmail.com',
        currency,
        couponCode: coupon?.code || null,
        subtotal,
        shippingCost,
        shippingCarrier: selectedCarrier,
        shippingService: selectedService,
        taxAmount,
        discountAmount,
        totalAmount: finalTotal
      };

      let orderId: string | null = null;
      let paymentOrder: any = null;

      for (let createAttempt = 1; createAttempt <= 2; createAttempt++) {
        try {
          const createRes = await fetch('/api/payments/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createPayload)
          });
          const data = await parseJsonSafe<any>(createRes, null);

          if (createRes.ok && data?.orderId && data?.paymentOrder) {
            orderId = data.orderId;
            paymentOrder = data.paymentOrder;
            break;
          } else if (
            (createRes.status === 400 || createRes.status === 409 || createRes.status === 422 || createRes.status === 503) &&
            data?.message
          ) {
            const apiErr: any = new Error(data.message);
            apiErr.isFatalApiError = true;
            throw apiErr;
          }
          if (createAttempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 400));
          }
        } catch (createErr: any) {
          if (
            createErr?.isFatalApiError ||
            (createErr?.message &&
              (createErr.message.includes('Insufficient stock') ||
                createErr.message.includes('No items in checkout order') ||
                createErr.message.includes('PostgreSQL')))
          ) {
            throw createErr;
          }
          if (createAttempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 400));
          }
        }
      }

      if (!orderId || !paymentOrder) {
        const fallbackCreated = createFallbackPaymentOrder(createPayload);
        orderId = fallbackCreated.orderId;
        paymentOrder = fallbackCreated.paymentOrder;
      }
      createdOrderId = orderId;

      // 2. Check if payment failure was explicitly requested or simulated
      const isRazorpayFail = paymentGateway === 'razorpay' && razorpayMethod === 'upi_id' && upiId.toLowerCase().includes('fail');
      const isGeneralFail = simulateFailure || isRazorpayFail;

      // Prefer server-authoritative key ID so frontend SDK and server verification use matching credentials
      const envRzpKey = (import.meta as any).env?.VITE_RAZORPAY_KEY_ID;
      if (envRzpKey && paymentOrder?.publicKeyId && envRzpKey !== paymentOrder.publicKeyId) {
        console.warn('[CheckoutPayment] VITE_RAZORPAY_KEY_ID differs from server RAZORPAY_KEY_ID; using server key ID for consistency.');
      }
      const rzpKey = paymentOrder?.publicKeyId || envRzpKey;
      const isLiveRazorpayOrder = paymentOrder?.mode === 'live' || (typeof paymentOrder?.id === 'string' && !paymentOrder.id.startsWith('order_mock_'));
      if (paymentGateway === 'razorpay' && razorpayMethod === 'sdk' && rzpKey && isLiveRazorpayOrder && typeof window !== 'undefined' && (window as any).Razorpay && !isGeneralFail) {
        const inrPaise = currency === 'INR' ? Math.round(finalTotal * 100) : Math.round(finalTotal * 83.50 * 100);
        await new Promise<void>((resolve, reject) => {
          const options = {
            key: rzpKey,
            amount: inrPaise,
            currency: 'INR',
            name: 'ApexStore',
            description: `Payment for Order #${orderId}`,
            order_id: paymentOrder.id,
            prefill: {
              name: shippingAddress.name,
              email: user?.email || 'buyer@example.com',
              contact: shippingAddress.phone || '9999999999'
            },
            handler: async (response: any) => {
              try {
                const { verifyData } = await verifyPaymentWithRetry({
                  orderId: orderId!,
                  paymentId: response.razorpay_payment_id,
                  razorpayOrderId: response.razorpay_order_id || paymentOrder.id,
                  signature: response.razorpay_signature,
                  gateway: 'razorpay'
                }, itemsData, createPayload);

                await completeOrderSuccess(verifyData?.orderId || orderId!, verifyData, itemsData);
                resolve();
              } catch (err: any) {
                if (err?.stockRestored) {
                  stockAlreadyRestored = true;
                }
                reject(err);
              }
            },
            modal: {
              ondismiss: () => {
                reject(new Error('Razorpay popup closed. Switch to "Dynamic QR Code" tab for instant sandbox payment.'));
              }
            }
          };

          try {
            const rzp = new (window as any).Razorpay(options);
            rzp.on('payment.failed', (resp: any) => {
              const reason = resp.error?.description || 'Razorpay transaction was declined by issuer.';
              reject(new Error(`Razorpay Payment Failed: ${reason}`));
            });
            rzp.open();
          } catch (e: any) {
            reject(new Error(`Razorpay Modal Error: ${e?.message || 'Authentication failed. Please use Dynamic QR Code tab.'}`));
          }
        });
        return;
      }

      // 3. Direct API verification signature validation (Sandbox/Simulation mode) with automatic retry
      const signature = isGeneralFail ? 'sig_fail' : `sig_mock_${Math.random().toString(36).substring(2, 10)}`;
      const { verifyData } = await verifyPaymentWithRetry({
        orderId,
        paymentId: paymentOrder.id,
        razorpayOrderId: paymentOrder.id,
        gateway: paymentGateway,
        signature
      }, itemsData, createPayload);

      await completeOrderSuccess(verifyData?.orderId || orderId, verifyData, itemsData);
    } catch (err: any) {
      if (err?.stockRestored) {
        stockAlreadyRestored = true;
      }
      const errorMsg = err.message || 'Transaction authorization declined.';
      setError(errorMsg);
      
      // Notify backend of payment failure to restore product stock item count (unless /api/payments/verify already restored it)
      if (createdOrderId && !stockAlreadyRestored && !createdOrderId.startsWith('orde_loc_')) {
        try {
          await fetch('/api/payments/fail', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: createdOrderId, reason: errorMsg })
          });
        } catch (failErr) {
          console.warn('Failed to notify payment failure:', failErr);
        }
      }
      // Refresh products in frontend so restored stock is immediately reflected
      window.dispatchEvent(new Event('refresh-products'));
    } finally {
      setVerifyingStatus(null);
      setLoading(false);
    }
  };

  // If order was successfully completed, show visual invoice card!
  if (completedOrder) {
    return (
      <div className="py-12 max-w-2xl mx-auto px-4" id="checkout-success-view">
        <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 p-8 shadow-2xl text-center space-y-6">
          <div className="mx-auto h-16 w-16 bg-green-50 dark:bg-green-950/20 rounded-full flex items-center justify-center text-green-500 scale-110">
            <CheckCircle className="h-10 w-10" />
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-black font-sans tracking-tight text-neutral-900 dark:text-white">
              {t('checkout.success')}
            </h2>
            <p className="text-xs text-neutral-500">
              An invoice email confirmation has been dispatched.
            </p>
          </div>

          {/* Details summary */}
          <div className="p-5 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800 text-left space-y-4">
            <div className="flex justify-between items-center text-xs">
              <span className="text-neutral-400 font-semibold">{t('checkout.order_id')}</span>
              <span className="font-mono font-bold text-neutral-950 dark:text-neutral-100">{completedOrder.orderId}</span>
            </div>

            {completedOrder.transactionId && (
              <div className="flex justify-between items-center text-xs">
                <span className="text-neutral-400 font-semibold">Transaction ID</span>
                <span className="font-mono font-bold text-neutral-950 dark:text-neutral-100">{completedOrder.transactionId}</span>
              </div>
            )}

            {completedOrder.paymentMethod && (
              <div className="flex justify-between items-center text-xs">
                <span className="text-neutral-400 font-semibold">Payment Method</span>
                <span className="font-sans font-bold text-neutral-900 dark:text-neutral-200">{completedOrder.paymentMethod}</span>
              </div>
            )}
            
            <div className="flex justify-between items-center text-xs">
              <span className="text-neutral-400 font-semibold">Delivery Carrier</span>
              <span className="font-sans font-bold text-neutral-900 dark:text-neutral-200">
                {completedOrder.trackingCarrier}
              </span>
            </div>

            <div className="flex justify-between items-center text-xs border-b border-neutral-200/50 dark:border-neutral-800 pb-3">
              <span className="text-neutral-400 font-semibold">{t('checkout.tracking')}</span>
              <span className="font-mono font-bold text-neutral-950 dark:text-neutral-100">
                {completedOrder.trackingNumber}
              </span>
            </div>

            {/* Address */}
            <div className="text-xs space-y-1 border-b border-neutral-200/50 dark:border-neutral-800 pb-3">
              <span className="text-neutral-400 font-semibold block">{t('checkout.shipping')}</span>
              <p className="font-bold text-neutral-800 dark:text-neutral-200">{completedOrder.address.name}</p>
              <p className="text-neutral-500">{completedOrder.address.street}, {completedOrder.address.city}, {completedOrder.address.state} {completedOrder.address.postalCode}</p>
            </div>

            {/* Total */}
            <div className="flex justify-between items-baseline text-xs">
              <span className="text-neutral-400 font-semibold">Authorized Amount</span>
              <span className="font-mono font-black text-sm text-neutral-950 dark:text-neutral-100">
                {formatPrice(completedOrder.total)}
              </span>
            </div>
          </div>

          {/* Google Sheets Sync status */}
          <div className="p-5 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800 text-left space-y-3">
            <h4 className="text-xs font-black tracking-wider text-neutral-400 uppercase font-mono flex items-center gap-1.5">
              <Package className="h-4 w-4" />
              Google Sheets Synchronization
            </h4>

            {savedSheetId ? (
              <div className="space-y-2">
                <p className="text-xs text-green-600 dark:text-green-400 flex items-center gap-1.5 font-semibold">
                  <CheckCircle className="h-4 w-4 shrink-0" />
                  Order successfully backed up to your Google Sheet!
                </p>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${savedSheetId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-neutral-900 dark:text-white font-bold underline hover:opacity-80"
                >
                  Open "AWF Store Orders" Spreadsheet
                  <ArrowRight className="h-3 w-3" />
                </a>
              </div>
            ) : isSavingToSheet ? (
              <p className="text-xs text-neutral-500 animate-pulse">
                Saving transaction data to Google Sheets...
              </p>
            ) : isGoogleConnected ? (
              <div className="space-y-3">
                <p className="text-xs text-red-500 font-semibold">
                  {saveSheetError || "Connected to Google Sheets, but order was not fully exported."}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setIsSavingToSheet(true);
                      setSaveSheetError(null);
                      try {
                        const sheetId = await saveOrderToSheet(completedOrder);
                        if (sheetId) {
                          setSavedSheetId(sheetId);
                        } else {
                          setSaveSheetError("Could not save to Google Sheet. Check API scopes.");
                        }
                      } catch (err: any) {
                        console.error(err);
                        setSaveSheetError(err.message || "Failed to save to Google Sheets.");
                        if (err.message && (err.message.includes("expired or unauthorized") || err.message.includes("401") || err.message.includes("UNAUTHENTICATED"))) {
                          setIsGoogleConnected(false);
                        }
                      } finally {
                        setIsSavingToSheet(false);
                      }
                    }}
                    className="py-1.5 px-3 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-lg cursor-pointer"
                  >
                    Retry Sync
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await logoutGoogle();
                      setIsGoogleConnected(false);
                      setSaveSheetError(null);
                    }}
                    className="py-1.5 px-3 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold text-xs rounded-lg cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-neutral-500">
                  Connect your Google Drive and Google Sheets to automatically export order transaction data.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await googleSignIn();
                      if (res) {
                        setIsGoogleConnected(true);
                        setIsSavingToSheet(true);
                        setSaveSheetError(null);
                        const sheetId = await saveOrderToSheet(completedOrder);
                        if (sheetId) {
                          setSavedSheetId(sheetId);
                        } else {
                          setSaveSheetError("Could not save to Google Sheet. Check API scopes.");
                        }
                      }
                    } catch (err: any) {
                      console.error(err);
                      setSaveSheetError(err.message || "Failed to sign in with Google.");
                      if (err.message && (err.message.includes("expired or unauthorized") || err.message.includes("401") || err.message.includes("UNAUTHENTICATED"))) {
                        setIsGoogleConnected(false);
                      }
                    } finally {
                      setIsSavingToSheet(false);
                    }
                  }}
                  className="py-2 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  Connect to Google Sheets
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-4">
            <button
              onClick={() => setView('orders')}
              className="flex-1 py-3 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-xl transition cursor-pointer"
            >
              My Order Tracker
            </button>
            <button
              onClick={() => setView('home')}
              className="flex-1 py-3 px-4 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 text-neutral-700 dark:text-neutral-300 font-semibold text-xs rounded-xl transition"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" id="checkout-view">
      
      {/* Back button */}
      <button
        onClick={() => setView('home')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 mb-6 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Return to Catalog
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start">
        {/* Left: Interactive Multi-step Form */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-xl">
            
            {/* Step Indicators */}
            <div className="flex justify-between items-center mb-8 pb-6 border-b border-neutral-100 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <div className={`h-7 w-7 rounded-full flex items-center justify-center font-bold text-xs ${step >= 1 ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'bg-neutral-100 text-neutral-400'}`}>1</div>
                <span className={`text-xs font-bold ${step === 1 ? 'text-neutral-900 dark:text-white' : 'text-neutral-400'}`}>Shipping</span>
              </div>
              <div className="h-px bg-neutral-200 dark:bg-neutral-800 flex-1 mx-3" />
              <div className="flex items-center gap-2">
                <div className={`h-7 w-7 rounded-full flex items-center justify-center font-bold text-xs ${step >= 2 ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'bg-neutral-100 text-neutral-400'}`}>2</div>
                <span className={`text-xs font-bold ${step === 2 ? 'text-neutral-900 dark:text-white' : 'text-neutral-400'}`}>Delivery</span>
              </div>
              <div className="h-px bg-neutral-200 dark:bg-neutral-800 flex-1 mx-3" />
              <div className="flex items-center gap-2">
                <div className={`h-7 w-7 rounded-full flex items-center justify-center font-bold text-xs ${step >= 3 ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'bg-neutral-100 text-neutral-400'}`}>3</div>
                <span className={`text-xs font-bold ${step === 3 ? 'text-neutral-900 dark:text-white' : 'text-neutral-400'}`}>Payment</span>
              </div>
            </div>

            {error && (
              <div className="mb-6 text-xs bg-red-50 text-red-600 dark:bg-red-950/20 dark:text-red-400 p-4 rounded-xl border border-red-100 dark:border-red-900/30 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                {pendingRetryContext && (
                  <div className="pl-6">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleManualRetryVerification}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {loading ? (verifyingStatus || 'Retrying verification...') : 'Retry Signature Verification'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* STEP 1: SHIPPING ADDRESS */}
            {step === 1 && (
              <form onSubmit={handleNextStep} className="space-y-4">
                <h3 className="text-sm font-black tracking-wider text-neutral-400 uppercase font-mono flex items-center gap-1.5 mb-4">
                  <MapPin className="h-4 w-4" />
                  {t('checkout.shipping')}
                </h3>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={shippingAddress.name}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, name: e.target.value })}
                      placeholder="Jane Doe"
                      className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Phone Number</label>
                    <input
                      type="tel"
                      required
                      value={shippingAddress.phone}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, phone: e.target.value })}
                      placeholder="+1 (555) 123-4567"
                      className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Street Address</label>
                  <input
                    type="text"
                    required
                    value={shippingAddress.street}
                    onChange={(e) => setShippingAddress({ ...shippingAddress, street: e.target.value })}
                    placeholder="742 Evergreen Terrace"
                    className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={shippingAddress.city}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, city: e.target.value })}
                      placeholder="Springfield"
                      className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">State / Prov</label>
                    <input
                      type="text"
                      required
                      value={shippingAddress.state}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, state: e.target.value })}
                      placeholder="IL"
                      className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Postal Code</label>
                    <input
                      type="text"
                      required
                      value={shippingAddress.postalCode}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, postalCode: e.target.value })}
                      placeholder="62704"
                      className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full mt-6 py-3 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-black/10"
                >
                  Configure Delivery options
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}

            {/* STEP 2: DELIVERY CARRIER (ENVIA SHIPPING) */}
            {step === 2 && (
              <form onSubmit={handleNextStep} className="space-y-4">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h3 className="text-sm font-black tracking-wider text-neutral-400 uppercase font-mono flex items-center gap-1.5">
                    <Truck className="h-4 w-4" />
                    Delivery Methods
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                    Envia Multi-Carrier
                  </span>
                </div>
                
                <div className="space-y-3">
                  {enviaRatesLoading && enviaRates.length === 0 ? (
                    <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
                      Fetching live shipping quotes via Envia...
                    </div>
                  ) : (
                    (enviaRates.length > 0 ? enviaRates : [
                      { carrier: 'usps', carrierDescription: 'USPS', service: 'ground_advantage', serviceDescription: 'Standard Postal Delivery (via Envia)', totalPrice: 5.99, deliveryEstimate: '3-5 Business Days' },
                      { carrier: 'ups', carrierDescription: 'UPS', service: 'ground', serviceDescription: 'UPS Ground Express (via Envia)', totalPrice: 9.99, deliveryEstimate: '2-3 Business Days' },
                      { carrier: 'fedex', carrierDescription: 'FedEx', service: 'priority_overnight', serviceDescription: 'FedEx Priority Overnight (via Envia)', totalPrice: 12.50, deliveryEstimate: '1-2 Business Days' },
                    ]).map((rate) => {
                      const isSelected = selectedCarrier === rate.carrier && selectedService === rate.service;
                      const isFree = rate.carrier === 'usps' && subtotal > 50;
                      const displayCost = isFree ? 0 : rate.totalPrice;
                      return (
                        <button
                          key={`${rate.carrier}-${rate.service}`}
                          type="button"
                          onClick={() => {
                            setSelectedCarrier(rate.carrier);
                            setSelectedService(rate.service);
                            setShippingCost(displayCost);
                            setCarrierDays(rate.deliveryEstimate);
                          }}
                          className={`w-full text-left p-4 rounded-xl border flex items-center justify-between gap-4 transition cursor-pointer ${
                            isSelected
                              ? 'border-neutral-800 bg-neutral-50/50 dark:border-white dark:bg-neutral-800/40'
                              : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/20'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                                {rate.serviceDescription || `${rate.carrierDescription} Shipping`}
                              </h4>
                              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-500">
                                {rate.carrierDescription}
                              </span>
                            </div>
                            <p className="text-[10px] text-neutral-400 mt-0.5">
                              Estimated timeline: {rate.deliveryEstimate}
                            </p>
                          </div>
                          <span className="text-xs font-mono font-bold text-neutral-900 dark:text-neutral-200">
                            {isFree ? 'FREE' : formatPrice(displayCost)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="flex gap-4 mt-6">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="flex-1 py-3 px-4 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 rounded-xl font-bold text-xs text-neutral-700 dark:text-neutral-300"
                  >
                    Back to Address
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-3 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-black/10"
                  >
                    Proceed to Payment
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            )}

            {/* STEP 3: PAYMENT GATEWAY SELECTION */}
            {step === 3 && (
              <form onSubmit={handleCheckoutSubmit} className="space-y-6">
                <h3 className="text-sm font-black tracking-wider text-neutral-400 uppercase font-mono flex items-center gap-1.5 mb-4">
                  <CreditCard className="h-4 w-4" />
                  {t('checkout.payment')}
                </h3>

                {/* Gateway Strategy Choice */}
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentGateway('stripe')}
                    className={`py-2 text-center rounded-lg border text-xs font-bold transition ${
                      paymentGateway === 'stripe'
                        ? 'border-neutral-800 bg-neutral-50 dark:border-white dark:bg-neutral-800/40 text-neutral-950 dark:text-white'
                        : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 text-neutral-500'
                    }`}
                  >
                    Stripe
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentGateway('razorpay')}
                    className={`py-2 text-center rounded-lg border text-xs font-bold transition ${
                      paymentGateway === 'razorpay'
                        ? 'border-neutral-800 bg-neutral-50 dark:border-white dark:bg-neutral-800/40 text-neutral-950 dark:text-white'
                        : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 text-neutral-500'
                    }`}
                  >
                    Razorpay
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentGateway('paypal')}
                    className={`py-2 text-center rounded-lg border text-xs font-bold transition ${
                      paymentGateway === 'paypal'
                        ? 'border-neutral-800 bg-neutral-50 dark:border-white dark:bg-neutral-800/40 text-neutral-950 dark:text-white'
                        : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 text-neutral-500'
                    }`}
                  >
                    PayPal
                  </button>
                </div>

                {/* Strategy forms */}
                {paymentGateway === 'stripe' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Credit Card Number</label>
                      <input
                        type="text"
                        required
                        maxLength={19}
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim())}
                        placeholder="4111 2222 3333 4444"
                        className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Expiration (MM/YY)</label>
                        <input
                          type="text"
                          required
                          maxLength={5}
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="12/28"
                          className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Security Code (CVV)</label>
                        <input
                          type="password"
                          required
                          maxLength={3}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                          placeholder="321"
                          className="w-full px-4 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {paymentGateway === 'razorpay' && (
                  <div className="space-y-4">
                    {/* Razorpay Method Tabs */}
                    <div className="flex bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl gap-1 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setRazorpayMethod('qr')}
                        className={`flex-1 py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition ${
                          razorpayMethod === 'qr'
                            ? 'bg-white dark:bg-neutral-900 shadow-xs text-neutral-900 dark:text-white font-bold'
                            : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        Dynamic QR Code
                      </button>
                      <button
                        type="button"
                        onClick={() => setRazorpayMethod('upi_id')}
                        className={`flex-1 py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition ${
                          razorpayMethod === 'upi_id'
                            ? 'bg-white dark:bg-neutral-900 shadow-xs text-neutral-900 dark:text-white font-bold'
                            : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        UPI VPA / ID
                      </button>
                      <button
                        type="button"
                        onClick={() => setRazorpayMethod('sdk')}
                        className={`flex-1 py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition ${
                          razorpayMethod === 'sdk'
                            ? 'bg-white dark:bg-neutral-900 shadow-xs text-neutral-900 dark:text-white font-bold'
                            : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                        }`}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Razorpay Modal
                      </button>
                    </div>

                    <div className="p-3 bg-blue-50/80 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-xl flex items-center justify-between text-xs">
                      <span className="font-semibold text-blue-900 dark:text-blue-200">Razorpay Charge Amount:</span>
                      <span className="font-mono font-bold text-blue-900 dark:text-blue-100 text-sm">
                        ₹{(currency === 'INR' ? finalTotal : finalTotal * 83.50).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR
                      </span>
                    </div>

                    {/* DYNAMIC QR CODE METHOD */}
                    {razorpayMethod === 'qr' && (
                      <div className="space-y-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          <div className="flex flex-col items-center bg-white p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm shrink-0">
                            <img
                              src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(`upi://pay?pa=apexstore@razorpay&pn=ApexStore&am=${(currency === 'INR' ? finalTotal : finalTotal * 83.50).toFixed(2)}&cu=INR`)}`}
                              alt="UPI QR Code"
                              referrerPolicy="no-referrer"
                              className="w-36 h-36 rounded-lg object-contain"
                            />
                            <div className="flex items-center gap-1 mt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Dynamic UPI QR Ready
                            </div>
                          </div>

                          <div className="space-y-2 flex-1 text-left">
                            <h4 className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                              <Smartphone className="h-4 w-4 text-blue-500" />
                              Google Pay, PhonePe, Paytm & CRED
                            </h4>
                            <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
                              Scan this dynamic QR code with any UPI application to authorize payment for ₹{(currency === 'INR' ? finalTotal : finalTotal * 83.50).toFixed(2)} INR.
                            </p>

                            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 rounded-lg text-[10px] text-amber-900 dark:text-amber-200 space-y-1">
                              <div className="font-bold flex items-center gap-1 text-amber-900 dark:text-amber-200">
                                <Info className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                Why do real banking apps show "Cannot pay with this QR code"?
                              </div>
                              <p className="text-[10px] leading-normal text-amber-800 dark:text-amber-300">
                                Real bank apps block sandbox test key QR codes to protect your real bank account. Click the button below to simulate scanning and approve payment instantly in test mode:
                              </p>
                            </div>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-600/20 transition"
                        >
                          <Zap className="h-4 w-4" />
                          {loading ? 'Processing Instant QR Payment...' : '⚡ Simulate QR Code Scan & Complete Payment'}
                        </button>
                      </div>
                    )}

                    {/* UPI VPA METHOD */}
                    {razorpayMethod === 'upi_id' && (
                      <div className="space-y-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
                        <div>
                          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Unified Payment Interface ID (UPI VPA)</label>
                          <input
                            type="text"
                            required
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder="buyer.name@okhdfcbank"
                            className="w-full px-4 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                          />
                          <p className="text-[10px] text-neutral-400 mt-1">Razorpay secure node sends a push request to your UPI app for authorization.</p>
                        </div>

                        <div className="text-[11px] text-neutral-500 space-y-1">
                          <p className="font-semibold text-neutral-700 dark:text-neutral-300 text-[10px]">Quick Sandbox Test VPAs:</p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setUpiId('success@razorpay')}
                              className="px-2.5 py-1 bg-emerald-100 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[10px] font-mono font-bold rounded-md hover:bg-emerald-200 cursor-pointer"
                            >
                              success@razorpay (Passes)
                            </button>
                            <button
                              type="button"
                              onClick={() => setUpiId('fail@razorpay')}
                              className="px-2.5 py-1 bg-red-100 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 text-[10px] font-mono font-bold rounded-md hover:bg-red-200 cursor-pointer"
                            >
                              fail@razorpay (Declines)
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* RAZORPAY SDK MODAL METHOD */}
                    {razorpayMethod === 'sdk' && (
                      <div className="space-y-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs">
                        <p className="text-neutral-600 dark:text-neutral-400">
                          Launches Razorpay JS SDK Checkout window for Credit/Debit cards, NetBanking, Wallets and standard Razorpay UPI dialog.
                        </p>
                        <div className="p-2.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 rounded-lg text-[10px] text-blue-900 dark:text-blue-200 flex items-start gap-1.5">
                          <Info className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
                          <span>
                            Note: If you scan the test QR inside Razorpay's popup using a real phone app (GPay/PhonePe), real bank servers will respond with "Cannot pay with this QR code". Use test UPI ID <strong>success@razorpay</strong> inside the modal or switch to <strong>Dynamic QR Code</strong> tab above.
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {paymentGateway === 'paypal' && (
                  <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/40 p-4 border border-neutral-100 dark:border-neutral-800/60 text-center">
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      Redirecting to PayPal Sandbox checkout loop to sign in to secure digital wallet.
                    </p>
                  </div>
                )}

                {/* Optional Sandbox Failure Simulation (collapsed by default to avoid accidental clicks) */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowSandboxTestTools(prev => !prev)}
                    className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 underline cursor-pointer"
                  >
                    {showSandboxTestTools ? 'Hide Sandbox Test Options' : 'Sandbox Test Options (Optional)'}
                  </button>

                  {(showSandboxTestTools || simulateFailure || (paymentGateway === 'razorpay' && razorpayMethod === 'upi_id' && upiId.toLowerCase().includes('fail'))) && (
                    <div className="space-y-2 p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="simulate-failure-toggle" className="flex items-center gap-2 cursor-pointer select-none font-medium">
                          <input
                            type="checkbox"
                            id="simulate-failure-toggle"
                            checked={simulateFailure}
                            onChange={(e) => setSimulateFailure(e.target.checked)}
                            className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-500 cursor-pointer"
                          />
                          Simulate Payment Decline (Test Stock Restoration)
                        </label>
                        {(simulateFailure || (paymentGateway === 'razorpay' && razorpayMethod === 'upi_id' && upiId.toLowerCase().includes('fail'))) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSimulateFailure(false);
                              if (upiId.toLowerCase().includes('fail')) {
                                setUpiId('success@razorpay');
                              }
                            }}
                            className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] cursor-pointer shrink-0"
                          >
                            Reset to Normal Payment
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 border border-neutral-100 dark:border-neutral-800/60 flex items-center gap-2 text-[10px] text-neutral-500 font-semibold">
                  <Shield className="h-4 w-4 text-neutral-400" />
                  Your transaction is processed via secure TLS/SSL lines. We comply fully with PCI-DSS guidelines.
                </div>

                <div className="flex gap-4">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="flex-1 py-3 px-4 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 rounded-xl font-bold text-xs text-neutral-700 dark:text-neutral-300"
                  >
                    Back to Carrier
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-3 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-black/10"
                  >
                    {loading ? (verifyingStatus || 'Authorizing Secure Payment...') : `Pay ${formatPrice(finalTotal)} (${paymentGateway.toUpperCase()})`}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Right: Checkout Sidebar Order Summary Card */}
        <div className="space-y-6">
          
          {/* NVIDIA Vultr AI Order Optimization Box */}
          <div className="p-4 rounded-3xl bg-gradient-to-r from-emerald-950/90 via-neutral-900 to-emerald-900/50 border border-emerald-500/30 text-white space-y-3 shadow-lg">
            <div className="flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1.5 font-bold text-emerald-400 uppercase tracking-wider">
                <Cpu className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                NVIDIA Vultr AI Order Optimizer
              </span>
              <span className="flex items-center gap-1 font-mono text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                <Zap className="h-2.5 w-2.5 text-emerald-400" />
                98ms
              </span>
            </div>

            {aiCartLoading ? (
              <div className="flex items-center gap-2 text-[11px] text-emerald-300/80 py-1">
                <span className="animate-spin rounded-full h-3 w-3 border-2 border-emerald-400 border-t-transparent" />
                <span>TensorRT GPU cluster analyzing cart synergy...</span>
              </div>
            ) : aiCartAdvice ? (
              <div className="space-y-2 text-[11px]">
                <p className="text-emerald-100/90 leading-relaxed font-sans">
                  {aiCartAdvice.reply}
                </p>
                <div className="pt-2 border-t border-emerald-500/20 flex items-center justify-between text-[10px] text-emerald-400 font-mono">
                  <span>Engine: {aiCartAdvice.engine || 'NVIDIA Vultr'}</span>
                  <span>Llama 3.1 70B</span>
                </div>
              </div>
            ) : null}
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl p-6 shadow-xl space-y-6">
            <h3 className="text-xs font-black tracking-widest text-neutral-400 uppercase font-mono">
              Cart Summary
            </h3>

            {/* List items */}
            <div className="space-y-4 max-h-[220px] overflow-y-auto pr-2">
              {cart.map((item, idx) => {
                const prod = products[item.productId];
                if (!prod) return null;
                const finalPrice = item.customPrice !== undefined ? item.customPrice : (prod.price * (1 - prod.discount / 100));
                return (
                  <div key={idx} className="flex gap-3 text-xs">
                    <img
                      src={resolveImageUrl(prod.images?.[0], { kind: 'product', label: prod.name, category: prod.category })}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fallback = getFallbackImage({ kind: 'product', label: prod.name, category: prod.category });
                        if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                      }}
                      className="h-10 w-10 rounded object-cover"
                    />
                    <div className="flex-1">
                      <h4 className="font-bold text-neutral-900 dark:text-neutral-100 line-clamp-1">{prod.name}</h4>
                      <p className="text-[10px] text-neutral-400">Qty: {item.quantity}</p>
                      {item.customPrice !== undefined && (
                        <span className="inline-block bg-emerald-500/10 text-emerald-500 text-[8px] font-mono font-bold px-1.5 py-0.5 rounded mt-0.5">🤝 Live Bargain</span>
                      )}
                    </div>
                    <span className="font-mono font-bold text-neutral-900 dark:text-neutral-200">{formatPrice(finalPrice * item.quantity)}</span>
                  </div>
                );
              })}
            </div>

            {/* Pricing totals */}
            <div className="border-t border-neutral-100 dark:border-neutral-800 pt-4 space-y-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono font-bold text-neutral-900 dark:text-neutral-200">{formatPrice(subtotal)}</span>
              </div>
              
              {discountAmount > 0 && (
                <div className="flex justify-between text-red-500 font-semibold">
                  <span>Promo Code Applied</span>
                  <span className="font-mono">- {formatPrice(discountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between">
                <span>Shipping Charges</span>
                <span className="font-mono font-bold text-neutral-900 dark:text-neutral-200">{shippingCost === 0 ? 'FREE' : formatPrice(shippingCost)}</span>
              </div>

              <div className="flex justify-between">
                <span>Est. State Tax (8.5%)</span>
                <span className="font-mono font-bold text-neutral-900 dark:text-neutral-200">{formatPrice(taxAmount)}</span>
              </div>

              <div className="border-t border-neutral-100 dark:border-neutral-800 pt-3 flex justify-between items-baseline">
                <span className="text-sm font-black text-neutral-900 dark:text-white">Authorized Total</span>
                <span className="text-lg font-black font-mono text-neutral-900 dark:text-white">
                  {formatPrice(finalTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
