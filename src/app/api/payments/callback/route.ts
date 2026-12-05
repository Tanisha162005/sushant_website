import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { payments, courses } from '@/db/schema';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';
import { logger } from '@/lib/logger';
import { UserRepository } from '@/repositories/user.repository';
import { sendGuestPurchaseWelcomeEmail } from '@/lib/email';
import {
  signUserSessionToken,
  setUserTokenCookie,
  clearCheckoutSessionCookie,
} from '@/lib/auth-session';

const userRepo = new UserRepository();

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();

    // Check if Razorpay returned an error in the redirect
    const errorDescription = formData.get('error[description]');
    if (errorDescription) {
      logger.warn('[PaymentCallback] Razorpay returned an error:', errorDescription);
      return NextResponse.redirect(new URL('/?payment_error=' + encodeURIComponent(errorDescription as string), req.url), 303);
    }

    const razorpay_order_id = formData.get('razorpay_order_id') as string;
    const razorpay_payment_id = formData.get('razorpay_payment_id') as string;
    const razorpay_signature = formData.get('razorpay_signature') as string;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      logger.error('[PaymentCallback] Missing payment verification fields in redirect');
      return NextResponse.redirect(new URL('/?payment_error=missing_fields', req.url), 303);
    }

    // Verify the Razorpay signature (SERVER-SIDE ONLY)
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      logger.error('RAZORPAY_KEY_SECRET is not configured');
      return NextResponse.redirect(new URL('/?payment_error=server_error', req.url), 303);
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      logger.warn('[PaymentCallback] Invalid signature during redirect verification', { razorpay_order_id, razorpay_payment_id });
      return NextResponse.redirect(new URL('/?payment_error=invalid_signature', req.url), 303);
    }

    // Find existing payment safely
    const existingPayment = await db
      .select()
      .from(payments)
      .where(eq(payments.razorpayOrderId, razorpay_order_id))
      .limit(1);

    if (existingPayment.length === 0) {
      logger.warn('[PaymentCallback] No payment record found for order. Cannot grant access to unknown order.', { razorpay_order_id });
      return NextResponse.redirect(new URL('/?payment_error=order_not_found', req.url), 303);
    }

    const paymentRecord = existingPayment[0];

    if (paymentRecord.status !== 'successful') {
      const result = await db
        .update(payments)
        .set({
          status: 'successful',
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          updatedAt: new Date(),
        })
        .where(eq(payments.razorpayOrderId, razorpay_order_id))
        .returning();

      if (result.length === 0) {
        logger.error('[PaymentCallback] Payment record update failed');
        return NextResponse.redirect(new URL('/?payment_error=update_failed', req.url), 303);
      }
    }

    const response = NextResponse.redirect(new URL('/dashboard?tab=downloads&payment_success=true', req.url), 303);
    const buyer = await userRepo.findById(paymentRecord.userId);
    if (buyer) {
      const newJwt = await signUserSessionToken({
        userId: buyer.id,
        email: buyer.email,
        role: buyer.role,
      });
      setUserTokenCookie(response, newJwt);

      if (paymentRecord.courseId && paymentRecord.status !== 'successful') {
        const courseRows = await db
          .select({ title: courses.title })
          .from(courses)
          .where(eq(courses.id, paymentRecord.courseId))
          .limit(1);
        void sendGuestPurchaseWelcomeEmail({
          to: buyer.email,
          name: buyer.name,
          courseTitle: courseRows[0]?.title || 'Your Course',
        });
      }
    }
    clearCheckoutSessionCookie(response);

    logger.info('[PaymentCallback] Payment verified successfully via callback', {
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
    });

    return response;
  } catch (error) {
    logger.error('[PaymentCallback] Error processing Razorpay callback:', error);
    return NextResponse.redirect(new URL('/?payment_error=server_error', req.url), 303);
  }
}
