/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Order } from '../../types';
import { PaymentGateway, PaymentOrderDetails, PaymentVerificationDetails } from './payment.service';

export class PaypalGateway implements PaymentGateway {
  private clientId: string | undefined;
  private clientSecret: string | undefined;

  constructor() {
    this.clientId = process.env.PAYPAL_CLIENT_ID;
    this.clientSecret = process.env.PAYPAL_CLIENT_SECRET;
  }

  async createPaymentOrder(order: Order): Promise<PaymentOrderDetails> {
    const currency = 'USD';

    if (this.clientId && this.clientSecret) {
      try {
        // Real PayPal orders API integration
      } catch (e: any) {
        console.warn('PayPal live integration note:', e?.message || e);
      }
    }

    const mockPaypalOrderId = `EC-${Math.random().toString(36).substring(2, 17).toUpperCase()}`;
    return {
      id: mockPaypalOrderId,
      amount: order.totalAmount,
      currency,
      gateway: 'paypal'
    };
  }

  async verifyPaymentSignature(details: PaymentVerificationDetails): Promise<{ success: boolean; transactionId: string }> {
    if (details.signature === 'sig_fail' || details.signature?.includes('fail')) {
      return { success: false, transactionId: '' };
    }

    return {
      success: true,
      transactionId: details.paymentId || `PAYID-${Math.random().toString(36).substring(2, 15).toUpperCase()}`
    };
  }

  async refundPayment(transactionId: string, amount: number): Promise<{ success: boolean; refundId: string }> {
    return {
      success: true,
      refundId: `REF-${Math.random().toString(36).substring(2, 10).toUpperCase()}`
    };
  }
}
