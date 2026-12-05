import { db } from '@/db';
import { payments, courses } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { razorpay } from '@/lib/razorpay';
import crypto from 'crypto';
import { logger } from '@/lib/logger';

export class PaymentService {
  async createOrder(userId: string, courseId: string, clientAmount?: number) {

    // 1. Verify user hasn't already purchased to prevent duplicate orders
    const existingPurchase = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(
        eq(payments.userId, userId),
        eq(payments.courseId, courseId),
        eq(payments.status, 'successful')
      ))
      .limit(1);

    if (existingPurchase.length > 0) {
      throw new Error('You already have access to this course.');
    }

    // 2. Look up course price from DB — server is the source of truth
    const courseRecords = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
    const course = courseRecords[0];
    
    if (!course) throw new Error('Course not found');
    if (course.status !== 'published') throw new Error('This course is not currently available for purchase.');
    if (course.price < 100) throw new Error('Invalid course price configured.');
    if (clientAmount && course.price !== clientAmount) throw new Error('Price mismatch detected. Please refresh the page and try again.');

    // 3. Create Razorpay order with the DB price (not client amount)
    // Razorpay has a strict 40-character maximum limit on receipt ID
    const receipt = `rcpt_${Date.now().toString(36)}_${courseId.slice(-8)}`;

    const order = await razorpay.orders.create({
      amount: course.price,
      currency: 'INR',
      receipt,
    }).catch(err => {
      const rzErr = err as Record<string, unknown>;
      const errObj = rzErr?.error as Record<string, unknown> | undefined;
      const errorDetail = errObj?.description || errObj?.message || rzErr?.description || rzErr?.message || (typeof err === 'string' ? err : 'Failed to create payment order.');
      logger.error('[PaymentService] Razorpay order creation failed:', err);
      throw new Error(`Razorpay Error: ${errorDetail}`);
    });

    // Always persist payment record in DB before returning to client
    try {
      await db.insert(payments).values({
        userId,
        courseId,
        amount: course.price,
        razorpayOrderId: order.id,
        status: 'created',
      });
    } catch (dbErr) {
      logger.error('[PaymentService] Failed to insert payment record in DB:', dbErr);
      throw new Error('Failed to save payment record. Please try again.');
    }

    return { order, courseTitle: course.title, amount: course.price };
  }

  async markOrderFailed(orderId: string, userId: string) {
    await db
      .update(payments)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(
        and(
          eq(payments.razorpayOrderId, orderId),
          eq(payments.userId, userId),
          eq(payments.status, 'created')
        )
      );
  }

  async verifyWebhook(body: string, signature: string, eventId?: string) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      logger.error('RAZORPAY_WEBHOOK_SECRET not configured');
      throw new Error('RAZORPAY_WEBHOOK_SECRET not configured');
    }
    
    // 2. Webhook Signature: verify using RAW body
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    if (expectedSignature !== signature) {
      logger.warn('[Webhook] Invalid signature', { eventId });
      throw new Error('Invalid signature');
    }

    const payload = JSON.parse(body);
    const event = payload.event;
    
    // 3. Webhook Events
    if (event === 'payment.captured' || event === 'order.paid' || event === 'payment.failed') {
      const paymentEntity = event === 'order.paid' ? payload.payload.order.entity : payload.payload.payment.entity;
      const orderId = event === 'order.paid' ? paymentEntity.id : paymentEntity.order_id;
      const paymentId = event === 'payment.captured' || event === 'payment.failed' ? paymentEntity.id : undefined;
      const amount = paymentEntity.amount;

      // 6. Order Validation
      const existingPaymentList = await db
        .select()
        .from(payments)
        .where(eq(payments.razorpayOrderId, orderId))
        .limit(1);

      if (existingPaymentList.length === 0) {
        logger.warn('[Webhook] Order not found in DB, rejecting', { orderId, eventId });
        return true; // Return 200 so Razorpay stops retrying unknown orders
      }

      const existingPayment = existingPaymentList[0];

      // 4. Webhook Idempotency
      if (existingPayment.status === 'successful') {
        // If it's successful but missing paymentId (e.g., order.paid arrived first), update it
        if (!existingPayment.razorpayPaymentId && paymentId) {
          await db.update(payments)
            .set({ razorpayPaymentId: paymentId })
            .where(eq(payments.id, existingPayment.id));
        }
        logger.info('[Webhook] Payment already successful (Idempotent)', { orderId, eventId });
        return true; // Harmless, do not duplicate
      }

      // 5. Amount Validation
      // Razorpay sends amount in paise, db stores amount in paise
      if (amount !== existingPayment.amount) {
        logger.warn('[Webhook] Amount mismatch', { 
          orderId, 
          expected: existingPayment.amount, 
          received: amount 
        });
        return true; // Reject/ignore invalid amounts
      }

      if (event === 'payment.failed') {
        await db.update(payments)
          .set({ status: 'failed' })
          .where(and(
            eq(payments.razorpayOrderId, orderId),
            eq(payments.status, 'created') // 10. Database Safety: only transition from created
          ));
        logger.info('[Webhook] Payment marked as failed', { orderId, eventId });
        return true;
      }

      // If captured or paid, update to successful conditionally
      // 10. Database Safety: ensure concurrent updates don't mess up
      await db.update(payments)
        .set({ 
          status: 'successful', 
          ...(paymentId ? { razorpayPaymentId: paymentId } : {})
        })
        .where(and(
          eq(payments.razorpayOrderId, orderId),
          eq(payments.status, 'created') // Only transition if not already successful or failed
        ));
        
      // 11. Logging: safe diagnostic info
      logger.info('[Webhook] Payment successfully verified and fulfilled', { 
        event,
        eventId,
        orderId, 
        paymentId,
        amount
      });
    }
    
    // 12. Webhook Response: return quickly
    return true;
  }
}
