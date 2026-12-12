import { after, NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { payments, courses } from '@/db/schema';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';
import { logger } from '@/lib/logger';
import { UserRepository } from '@/repositories/user.repository';
import { sendGuestPurchaseWelcomeEmail } from '@/lib/email';
import {
  verifyUserSessionToken,
  verifyCheckoutSessionToken,
  signUserSessionToken,
  setUserTokenCookie,
  clearCheckoutSessionCookie,
} from '@/lib/auth-session';

const userRepo = new UserRepository();

export async function POST(req: NextRequest) {
  try {
    const userToken = req.cookies.get('user_token')?.value || req.cookies.get('accessToken')?.value;
    const checkoutToken = req.cookies.get('checkout_session')?.value;

    const userSession = userToken ? await verifyUserSessionToken(userToken) : null;
    const checkoutSession = checkoutToken ? await verifyCheckoutSessionToken(checkoutToken) : null;

    if (!userSession && !checkoutSession) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized: Checkout session missing or expired' },
        { status: 401 }
      );
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        { success: false, message: 'Missing payment verification fields' },
        { status: 400 }
      );
    }

    // Verify the Razorpay signature
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      logger.error('RAZORPAY_KEY_SECRET is not configured');
      return NextResponse.json(
        { success: false, message: 'Payment verification not configured' },
        { status: 500 }
      );
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      logger.warn('[PaymentVerify] Invalid signature', { razorpay_order_id, razorpay_payment_id });
      return NextResponse.json(
        { success: false, message: 'Payment verification failed — invalid signature' },
        { status: 400 }
      );
    }

    const existingPayment = await db
      .select()
      .from(payments)
      .where(eq(payments.razorpayOrderId, razorpay_order_id))
      .limit(1);

    if (existingPayment.length === 0) {
      logger.warn('[PaymentVerify] No payment record found for order', { razorpay_order_id });
      return NextResponse.json(
        { success: false, message: 'Payment record not found' },
        { status: 404 }
      );
    }

    const paymentRow = existingPayment[0];
    const matchesUser = userSession?.userId === paymentRow.userId;
    const matchesCheckout =
      checkoutSession?.orderId === razorpay_order_id &&
      checkoutSession?.userId === paymentRow.userId;

    if (!matchesUser && !matchesCheckout) {
      logger.warn('[PaymentVerify] Ownership mismatch during verification', { razorpay_order_id });
      return NextResponse.json(
        { success: false, message: 'Forbidden: You are not authorized to verify this payment' },
        { status: 403 }
      );
    }

    let updatedPayment = paymentRow;
    if (paymentRow.status !== 'successful') {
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
        return NextResponse.json(
          { success: false, message: 'Payment record update failed' },
          { status: 500 }
        );
      }
      updatedPayment = result[0];
    }

    // Load buyer & auto-login via user_token cookie
    const buyer = await userRepo.findById(paymentRow.userId);
    const response = NextResponse.json({
      success: true,
      message: 'Payment verified successfully',
      payment: updatedPayment,
      user: buyer
        ? {
            id: buyer.id,
            name: buyer.name,
            email: buyer.email,
            phone: buyer.phone,
            role: buyer.role,
            avatarUrl: buyer.avatarUrl,
          }
        : null,
    });

    if (buyer) {
      const newJwt = await signUserSessionToken({
        userId: buyer.id,
        email: buyer.email,
        role: buyer.role,
      });
      setUserTokenCookie(response, newJwt);

      if (checkoutSession?.isGuestCheckout && paymentRow.courseId) {
        const courseId = paymentRow.courseId;
        after(async () => {
          try {
            const courseRows = await db
              .select({ title: courses.title })
              .from(courses)
              .where(eq(courses.id, courseId))
              .limit(1);
            const courseTitle = courseRows[0]?.title || 'Your Course';
            await sendGuestPurchaseWelcomeEmail({
              to: buyer.email,
              name: buyer.name,
              courseTitle,
            });
          } catch (emailErr) {
            logger.warn('[PaymentVerify] Guest welcome email failed:', emailErr);
          }
        });
      }
    }

    clearCheckoutSessionCookie(response);

    logger.info('[PaymentVerify] Payment verified successfully', {
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
    });

    return response;
  } catch (error) {
    logger.error('[PaymentVerify] Error:', error);
    return NextResponse.json(
      { success: false, message: 'Payment verification failed' },
      { status: 500 }
    );
  }
}
