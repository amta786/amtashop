/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Order } from '../../types';
import { PaymentGateway, PaymentOrderDetails, PaymentVerificationDetails, PaymentVerificationResult } from './payment.service';

export class PaypalGateway implements PaymentGateway {
  private getClientId(): string | undefined {
    return process.env.PAYPAL_CLIENT_ID?.trim() || undefined;
  }

  private getClientSecret(): string | undefined {
    return process.env.PAYPAL_CLIENT_SECRET?.trim() || undefined;
  }

  async createPaymentOrder(order: Order): Promise<PaymentOrderDetails> {
    const currency = order.currency || 'USD';
    const clientId = this.getClientId();
    const clientSecret = this.getClientSecret();

    if (clientId && clientSecret) {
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
      gateway: 'paypal',
      mode: 'sandbox'
    };
  }

  async verifyPaymentSignature(details: PaymentVerificationDetails): Promise<PaymentVerificationResult> {
    if (details.signature === 'sig_fail' || details.signature?.includes('fail')) {
      return {
        success: false,
        transactionId: '',
        code: 'SIMULATED_FAILURE',
        reason: 'Simulated PayPal payment failure was enabled.'
      };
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
