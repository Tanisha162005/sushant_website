import { NextRequest, NextResponse } from 'next/server';
import { PaymentService } from '@/services/payment.service';
import { verifyUserSessionToken, verifyCheckoutSessionToken } from '@/lib/auth-session';

const paymentService = new PaymentService();

export async function POST(req: NextRequest) {
  try {
    const { orderId } = await req.json();
    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json({ success: false, message: 'orderId is required' }, { status: 400 });
    }

    const userToken = req.cookies.get('user_token')?.value || req.cookies.get('accessToken')?.value;
    const checkoutToken = req.cookies.get('checkout_session')?.value;

    const userSession = userToken ? await verifyUserSessionToken(userToken) : null;
    const checkoutSession = checkoutToken ? await verifyCheckoutSessionToken(checkoutToken) : null;

    const ownerUserId =
      checkoutSession?.orderId === orderId
        ? checkoutSession.userId
        : userSession?.userId;

    if (!ownerUserId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    await paymentService.markOrderFailed(orderId, ownerUserId);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
