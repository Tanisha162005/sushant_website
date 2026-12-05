import { NextRequest, NextResponse } from 'next/server';
import { PaymentService } from '@/services/payment.service';
import { handleApiError } from '@/lib/api-error';
import { UserRepository } from '@/repositories/user.repository';
import { rateLimit } from '@/lib/rate-limit';
import {
  verifyUserSessionToken,
  signCheckoutSessionToken,
  setCheckoutSessionCookie,
} from '@/lib/auth-session';

const paymentService = new PaymentService();
const userRepo = new UserRepository();

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function normalizeIndianPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  const tenDigits = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(tenDigits)) return null;
  return `+91${tenDigits}`;
}

export class PaymentController {
  static async createOrder(req: NextRequest) {
    try {
      const ip =
        req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        req.headers.get('x-real-ip') ||
        '127.0.0.1';
      const rl = await rateLimit(`create_order:${ip}`, 15, 60);
      if (!rl.success) {
        return NextResponse.json(
          { success: false, message: 'Too many checkout attempts. Please wait a minute and try again.' },
          { status: 429 }
        );
      }

      const body = await req.json();
      const { courseId, clientAmount, name, email, phone } = body as {
        courseId?: string;
        clientAmount?: number;
        name?: string;
        email?: string;
        phone?: string;
      };

      if (!courseId || typeof courseId !== 'string') {
        return NextResponse.json({ success: false, message: 'Course ID is required' }, { status: 400 });
      }

      const token = req.cookies.get('user_token')?.value || req.cookies.get('accessToken')?.value;
      const session = token ? await verifyUserSessionToken(token) : null;

      let resolvedUserId: string;
      let resolvedName: string;
      let resolvedEmail: string;
      let resolvedPhone: string | null = null;
      let existingAccount = false;
      let isGuestCheckout = false;

      if (session?.userId) {
        const currentUser = await userRepo.findById(session.userId);
        if (!currentUser) {
          return NextResponse.json({ success: false, message: 'Session expired. Please refresh the page.' }, { status: 401 });
        }
        resolvedUserId = currentUser.id;
        resolvedName = currentUser.name;
        resolvedEmail = currentUser.email;
        resolvedPhone = currentUser.phone;

        if (phone && !resolvedPhone) {
          const cleanPhone = normalizeIndianPhone(phone);
          if (cleanPhone) {
            await userRepo.updatePhone(currentUser.id, cleanPhone);
            resolvedPhone = cleanPhone;
          }
        }
      } else {
        isGuestCheckout = true;

        const cleanName = typeof name === 'string' ? name.trim() : '';
        if (cleanName.length < 2 || cleanName.length > 120) {
          return NextResponse.json(
            { success: false, message: 'Please enter your full name (at least 2 characters).' },
            { status: 400 }
          );
        }

        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (!EMAIL_REGEX.test(cleanEmail)) {
          return NextResponse.json(
            { success: false, message: 'Please enter a valid email address.' },
            { status: 400 }
          );
        }

        const cleanPhone = normalizeIndianPhone(phone);
        if (!cleanPhone) {
          return NextResponse.json(
            { success: false, message: 'Please enter a valid 10-digit Indian mobile number.' },
            { status: 400 }
          );
        }

        // Match returning user by email first, then fallback to phone
        let existingUser = await userRepo.findByEmail(cleanEmail);
        if (!existingUser) {
          existingUser = await userRepo.findByPhone(cleanPhone);
        }

        if (existingUser) {
          existingAccount = true;
          resolvedUserId = existingUser.id;
          resolvedName = existingUser.name || cleanName;
          resolvedEmail = existingUser.email;
          resolvedPhone = existingUser.phone || cleanPhone;
          if (!existingUser.phone) {
            await userRepo.updatePhone(existingUser.id, cleanPhone);
          }
        } else {
          const newUser = await userRepo.create({
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
          });
          resolvedUserId = newUser.id;
          resolvedName = newUser.name;
          resolvedEmail = newUser.email;
          resolvedPhone = newUser.phone;
        }
      }

      const result = await paymentService.createOrder(resolvedUserId, courseId, clientAmount);
      const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;

      const response = NextResponse.json(
        {
          success: true,
          order: result.order,
          courseTitle: result.courseTitle,
          keyId,
          existingAccount,
          prefill: {
            name: resolvedName,
            email: resolvedEmail,
            contact: resolvedPhone || '',
          },
        },
        { status: 200 }
      );

      const checkoutToken = await signCheckoutSessionToken({
        userId: resolvedUserId,
        orderId: result.order.id,
        email: resolvedEmail,
        isGuestCheckout,
      });
      setCheckoutSessionCookie(response, checkoutToken);

      return response;
    } catch (error) {
      return handleApiError(error);
    }
  }

  static async webhook(req: NextRequest) {
    try {
      const signature = req.headers.get('x-razorpay-signature');
      const eventId = req.headers.get('x-razorpay-event-id') || undefined;

      if (!signature) throw new Error('Missing signature');

      const body = await req.text();
      await paymentService.verifyWebhook(body, signature, eventId);

      return NextResponse.json({ success: true }, { status: 200 });
    } catch (error) {
      return handleApiError(error);
    }
  }
}
