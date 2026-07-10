/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { DatasheetService } from './src/services/datasheet.service';
import { PaymentService } from './src/services/payment/payment.service';
import { StripeGateway } from './src/services/payment/stripe';
import { RazorpayGateway } from './src/services/payment/razorpay';
import { PaypalGateway } from './src/services/payment/paypal';
import { Order, Product, User, Review } from './src/types';

// Register payment strategies
PaymentService.registerGateway('stripe', new StripeGateway());
PaymentService.registerGateway('razorpay', new RazorpayGateway());
PaymentService.registerGateway('paypal', new PaypalGateway());

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware
  app.use(express.json());

  // --- API ROUTES ---

  // Auth Endpoints
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body;
    const { items: users } = DatasheetService.listRecords('users', (u) => u.email === email);
    
    if (users.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const user = users[0];
    if (user.password !== password) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Omit password
    const { password: _, ...safeUser } = user;
    res.json(safeUser);
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, role } = req.body;
    const { items: existing } = DatasheetService.listRecords('users', (u) => u.email === email);
    
    if (existing.length > 0) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const newUser = DatasheetService.createRecord('users', {
      name,
      email,
      password,
      role: role || 'customer',
      avatar: `https://images.unsplash.com/photo-${role === 'seller' ? '1534528741775-53994a69daeb' : '1494790108377-be9c29b29330'}?w=100&auto=format&fit=crop&q=60`,
      addresses: [],
      createdAt: new Date().toISOString()
    });

    const { password: _, ...safeUser } = newUser;
    res.status(211).json(safeUser);
  });

  app.post('/api/auth/google', (req, res) => {
    const { email, name, googleId } = req.body;
    const { items: existing } = DatasheetService.listRecords('users', (u) => u.email === email);
    
    if (existing.length > 0) {
      const { password: _, ...safeUser } = existing[0];
      return res.json(safeUser);
    }

    const newUser = DatasheetService.createRecord('users', {
      name: name || 'Google Customer',
      email,
      password: `google_${googleId}`,
      role: 'customer',
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop&q=60',
      addresses: [],
      createdAt: new Date().toISOString()
    });

    const { password: _, ...safeUser } = newUser;
    res.json(safeUser);
  });

  app.post('/api/auth/otp-request', (req, res) => {
    const { phone } = req.body;
    res.json({ message: 'OTP sent successfully (Simulated OTP: 123456)', success: true });
  });

  app.post('/api/auth/otp-verify', (req, res) => {
    const { phone, otp } = req.body;
    if (otp !== '123456') {
      return res.status(400).json({ message: 'Invalid OTP code' });
    }

    // Log in or register automatically
    const email = `user_${phone.replace(/\D/g, '')}@otp-login.com`;
    const { items: existing } = DatasheetService.listRecords('users', (u) => u.email === email);
    
    if (existing.length > 0) {
      const { password: _, ...safeUser } = existing[0];
      return res.json(safeUser);
    }

    const newUser = DatasheetService.createRecord('users', {
      name: `User ${phone}`,
      email,
      password: 'otp_password_123',
      role: 'customer',
      avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&auto=format&fit=crop&q=60',
      addresses: [],
      createdAt: new Date().toISOString()
    });

    const { password: _, ...safeUser } = newUser;
    res.json(safeUser);
  });

  // User Profile Addresses
  app.post('/api/users/:userId/address', (req, res) => {
    const { userId } = req.params;
    const addressData = req.body;
    const user = DatasheetService.getRecord('users', userId);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const newAddress = {
      ...addressData,
      id: `addr_${Math.random().toString(36).substring(2, 9)}`
    };

    const updatedAddresses = [...(user.addresses || []), newAddress];
    DatasheetService.updateRecord('users', userId, { addresses: updatedAddresses });

    res.status(201).json(newAddress);
  });

  // Product Endpoints
  app.get('/api/products', (req, res) => {
    const {
      q,
      category,
      brand,
      minPrice,
      maxPrice,
      rating,
      sortBy,
      page = '1',
      limit = '12',
      sellerId
    } = req.query;

    const filters = (prod: Product) => {
      // Free text search
      if (q && !prod.name.toLowerCase().includes(String(q).toLowerCase()) &&
          !prod.description.toLowerCase().includes(String(q).toLowerCase())) {
        return false;
      }
      // Category filter
      if (category && prod.category.toLowerCase() !== String(category).toLowerCase()) {
        return false;
      }
      // Brand filter
      if (brand && prod.brand.toLowerCase() !== String(brand).toLowerCase()) {
        return false;
      }
      // Price filters
      const finalPrice = prod.price * (1 - prod.discount / 100);
      if (minPrice && finalPrice < parseFloat(String(minPrice))) {
        return false;
      }
      if (maxPrice && finalPrice > parseFloat(String(maxPrice))) {
        return false;
      }
      // Rating filter
      if (rating && prod.rating < parseFloat(String(rating))) {
        return false;
      }
      // Seller filter
      if (sellerId && prod.sellerId !== sellerId) {
        return false;
      }
      return true;
    };

    // Sort function
    let sortFn = undefined;
    if (sortBy === 'price-low-high') {
      sortFn = (a: Product, b: Product) => {
        const pA = a.price * (1 - a.discount / 100);
        const pB = b.price * (1 - b.discount / 100);
        return pA - pB;
      };
    } else if (sortBy === 'price-high-low') {
      sortFn = (a: Product, b: Product) => {
        const pA = a.price * (1 - a.discount / 100);
        const pB = b.price * (1 - b.discount / 100);
        return pB - pA;
      };
    } else if (sortBy === 'rating') {
      sortFn = (a: Product, b: Product) => b.rating - a.rating;
    } else if (sortBy === 'newest') {
      sortFn = (a: Product, b: Product) => b.id.localeCompare(a.id); // Simulating date creation order
    }

    const result = DatasheetService.listRecords(
      'products',
      filters,
      sortFn,
      parseInt(String(page)),
      parseInt(String(limit))
    );

    res.json(result);
  });

  app.get('/api/products/:id', (req, res) => {
    const product = DatasheetService.getRecord('products', req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }
    res.json(product);
  });

  app.post('/api/products', (req, res) => {
    const productData = req.body;
    const newProduct = DatasheetService.createRecord('products', productData);
    res.status(201).json(newProduct);
  });

  app.put('/api/products/:id', (req, res) => {
    const updated = DatasheetService.updateRecord('products', req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ message: 'Product not found' });
    }
    res.json(updated);
  });

  app.delete('/api/products/:id', (req, res) => {
    const deleted = DatasheetService.deleteRecord('products', req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Product not found' });
    }
    res.json({ message: 'Product deleted successfully', success: true });
  });

  // Category Endpoints
  app.get('/api/categories', (req, res) => {
    const result = DatasheetService.listRecords('categories');
    res.json(result.items);
  });

  // Coupon Validation
  app.get('/api/coupons/validate', (req, res) => {
    const { code, subtotal } = req.query;
    if (!code) {
      return res.status(400).json({ message: 'Coupon code is required' });
    }

    const { items: coupons } = DatasheetService.listRecords('coupons', (c) => c.code.toUpperCase() === String(code).toUpperCase());
    
    if (coupons.length === 0) {
      return res.status(404).json({ message: 'Coupon code is invalid' });
    }

    const coupon = coupons[0];
    if (!coupon.active) {
      return res.status(400).json({ message: 'Coupon is inactive' });
    }

    const purchaseAmount = parseFloat(String(subtotal || '0'));
    if (purchaseAmount < coupon.minPurchase) {
      return res.status(400).json({ message: `Minimum purchase of $${coupon.minPurchase.toFixed(2)} is required for this coupon` });
    }

    if (coupon.usageCount >= coupon.usageLimit) {
      return res.status(400).json({ message: 'Coupon usage limit reached' });
    }

    res.json({ coupon, success: true });
  });

  // Shipping Cost Calculation
  app.post('/api/shipping/calculate', (req, res) => {
    const { weight, state, carrier } = req.body;
    let baseRate = 3.99;
    
    if (carrier === 'FedEx') baseRate = 12.50;
    else if (carrier === 'UPS') baseRate = 9.99;
    else if (carrier === 'Shiprocket') baseRate = 5.00;

    const weightSurcharge = (weight || 0.5) * 1.5;
    const finalCost = parseFloat((baseRate + weightSurcharge).toFixed(2));
    
    res.json({
      carrier: carrier || 'Standard Shipping',
      cost: finalCost,
      estimatedDays: carrier === 'FedEx' ? '1-2 Days' : '3-5 Days'
    });
  });

  // Payments & Checkout flow
  app.post('/api/payments/create', async (req, res) => {
    const {
      gateway,
      items,
      shippingAddress,
      billingAddress,
      userId,
      guestEmail,
      couponCode,
      subtotal,
      shippingCost,
      taxAmount,
      discountAmount,
      totalAmount
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'No items in checkout order' });
    }

    // Generate draft Order in database
    const draftOrder = DatasheetService.createRecord('orders', {
      userId: userId || null,
      guestEmail,
      items,
      shippingAddress,
      billingAddress,
      paymentMethod: gateway === 'stripe' ? 'Stripe Credit Card' : gateway === 'razorpay' ? 'Razorpay UPI/Card' : 'PayPal Secure Wallet',
      paymentStatus: 'pending',
      orderStatus: 'processing',
      couponApplied: couponCode || null,
      discountAmount: discountAmount || 0,
      taxAmount: taxAmount || 0,
      shippingCost: shippingCost || 0,
      totalAmount: totalAmount || 0,
      trackingNumber: null,
      trackingCarrier: null,
      trackingHistory: [
        { status: 'Processing', date: new Date().toISOString(), description: 'Order created, awaiting payment verification.' }
      ]
    }) as Order;

    try {
      // Call payment service strategy
      const paymentOrder = await PaymentService.createOrder(gateway, draftOrder);
      res.json({
        orderId: draftOrder.id,
        paymentOrder,
        success: true
      });
    } catch (e: any) {
      console.error('Payment order creation failed:', e);
      res.status(500).json({ message: e.message || 'Payment Order initialization failed' });
    }
  });

  app.post('/api/payments/verify', async (req, res) => {
    const { orderId, paymentId, signature, gateway } = req.body;

    const order = DatasheetService.getRecord('orders', orderId) as Order | null;
    if (!order) {
      return res.status(404).json({ message: 'Associated order draft not found' });
    }

    try {
      const verifyResult = await PaymentService.verifyPayment(gateway, {
        orderId,
        paymentId,
        signature
      });

      if (verifyResult.success) {
        // Adjust product inventory stocks
        order.items.forEach(item => {
          const product = DatasheetService.getRecord('products', item.productId) as Product | null;
          if (product) {
            const newStock = Math.max(0, product.stock - item.quantity);
            DatasheetService.updateRecord('products', product.id, { stock: newStock });
          }
        });

        // Generate tracking carrier & tracking number
        const carriers = ['FedEx', 'UPS', 'DHL'];
        const randomCarrier = carriers[Math.floor(Math.random() * carriers.length)];
        const randomTracking = `TRK-${randomCarrier.toUpperCase().slice(0, 2)}-${Math.floor(100000 + Math.random() * 900000)}Y`;

        // Update Order record
        DatasheetService.updateRecord('orders', orderId, {
          paymentStatus: 'paid',
          trackingCarrier: randomCarrier,
          trackingNumber: randomTracking,
          trackingHistory: [
            { status: 'Payment Verified', date: new Date().toISOString(), description: 'Payment successfully captured.' },
            ...order.trackingHistory
          ]
        });

        res.json({
          message: 'Payment successfully captured and verified.',
          success: true,
          orderId,
          trackingNumber: randomTracking,
          trackingCarrier: randomCarrier
        });
      } else {
        DatasheetService.updateRecord('orders', orderId, {
          paymentStatus: 'failed',
          trackingHistory: [
            { status: 'Payment Failed', date: new Date().toISOString(), description: 'Transaction declined by issuer.' },
            ...order.trackingHistory
          ]
        });
        res.status(400).json({ message: 'Payment signature verification failed.', success: false });
      }
    } catch (e: any) {
      console.error('Signature verification threw exception:', e);
      res.status(500).json({ message: e.message || 'Signature validation crashed' });
    }
  });

  // Order Endpoints
  app.get('/api/orders', (req, res) => {
    const { userId } = req.query;
    
    const filters = (order: Order) => {
      if (userId && order.userId !== userId) return false;
      return true;
    };

    const sortFn = (a: Order, b: Order) => {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    };

    const result = DatasheetService.listRecords('orders', filters, sortFn);
    res.json(result);
  });

  app.get('/api/orders/:id', (req, res) => {
    const order = DatasheetService.getRecord('orders', req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    res.json(order);
  });

  app.post('/api/orders/:id/cancel', (req, res) => {
    const order = DatasheetService.getRecord('orders', req.params.id) as Order | null;
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.orderStatus === 'shipped' || order.orderStatus === 'delivered') {
      return res.status(400).json({ message: 'Cannot cancel an order that has already shipped or delivered.' });
    }

    DatasheetService.updateRecord('orders', req.params.id, {
      orderStatus: 'cancelled',
      trackingHistory: [
        { status: 'Cancelled', date: new Date().toISOString(), description: 'Order cancelled by buyer request.' },
        ...order.trackingHistory
      ]
    });

    res.json({ message: 'Order cancelled successfully', success: true });
  });

  app.put('/api/orders/:id/status', (req, res) => {
    const { status, description, trackingCarrier, trackingNumber } = req.body;
    const order = DatasheetService.getRecord('orders', req.params.id) as Order | null;
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const trackingHistory = [
      { 
        status: status.toUpperCase(), 
        date: new Date().toISOString(), 
        description: description || `Order status updated to ${status}.` 
      },
      ...order.trackingHistory
    ];

    const updated = DatasheetService.updateRecord('orders', req.params.id, {
      orderStatus: status,
      trackingCarrier: trackingCarrier !== undefined ? trackingCarrier : order.trackingCarrier,
      trackingNumber: trackingNumber !== undefined ? trackingNumber : order.trackingNumber,
      trackingHistory
    });

    res.json(updated);
  });

  // Reviews Endpoints
  app.get('/api/reviews/:productId', (req, res) => {
    const { items: reviews } = DatasheetService.listRecords('reviews', (r) => r.productId === req.params.productId);
    res.json(reviews);
  });

  app.post('/api/reviews', (req, res) => {
    const { productId, userId, userName, rating, title, comment } = req.body;

    // Detect verified purchase by checking customer orders
    const { items: customerOrders } = DatasheetService.listRecords('orders', (o) => o.userId === userId && o.paymentStatus === 'paid');
    const verifiedPurchase = customerOrders.some(order => 
      order.items.some(item => item.productId === productId)
    );

    const newReview = DatasheetService.createRecord('reviews', {
      productId,
      userId,
      userName,
      rating: parseFloat(rating),
      title,
      comment,
      verifiedPurchase,
      likes: 0,
      replies: [],
      date: new Date().toISOString()
    });

    // Recalculate average product rating
    const { items: allReviews } = DatasheetService.listRecords('reviews', (r) => r.productId === productId);
    const avgRating = parseFloat((allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length).toFixed(1));
    DatasheetService.updateRecord('products', productId, {
      rating: avgRating,
      reviewsCount: allReviews.length
    });

    res.status(201).json(newReview);
  });

  app.post('/api/reviews/:reviewId/like', (req, res) => {
    const review = DatasheetService.getRecord('reviews', req.params.reviewId) as Review | null;
    if (!review) return res.status(404).json({ message: 'Review not found' });

    const updated = DatasheetService.updateRecord('reviews', req.params.reviewId, {
      likes: (review.likes || 0) + 1
    });
    res.json(updated);
  });

  // Admin Analytics Summary
  app.get('/api/admin/analytics', (req, res) => {
    const summary = DatasheetService.getAnalyticsSummary();
    res.json(summary);
  });

  // --- VITE MIDDLEWARE SETUP ---

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Bind to 0.0.0.0 and port 3000
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Full-Stack Server] E-Commerce backend listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
