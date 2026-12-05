import { NextResponse } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';

function getJwtSecretBytes(): Uint8Array {
  return new TextEncoder().encode(process.env.JWT_SECRET || 'your-secret-key');
}

export interface UserSessionPayload {
  userId: string;
  email: string;
  role: string;
}

export interface CheckoutSessionPayload {
  userId: string;
  orderId: string;
  email: string;
  isGuestCheckout: boolean;
}

export async function signUserSessionToken(payload: UserSessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    email: payload.email,
    role: payload.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecretBytes());
}

export async function verifyUserSessionToken(token: string): Promise<UserSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes());
    const userId = payload.userId as string | undefined;
    const email = (payload.email as string | undefined) || '';
    const role = (payload.role as string | undefined) || 'user';
    if (!userId) return null;
    return { userId, email, role };
  } catch {
    return null;
  }
}

export async function signCheckoutSessionToken(payload: CheckoutSessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    orderId: payload.orderId,
    email: payload.email,
    isGuestCheckout: payload.isGuestCheckout,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30m')
    .sign(getJwtSecretBytes());
}

export async function verifyCheckoutSessionToken(token: string): Promise<CheckoutSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes());
    const userId = payload.userId as string | undefined;
    const orderId = payload.orderId as string | undefined;
    const email = (payload.email as string | undefined) || '';
    const isGuestCheckout = Boolean(payload.isGuestCheckout);
    if (!userId || !orderId) return null;
    return { userId, orderId, email, isGuestCheckout };
  } catch {
    return null;
  }
}

export function setUserTokenCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: 'user_token',
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function setCheckoutSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: 'checkout_session',
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 30,
  });
}

export function clearCheckoutSessionCookie(response: NextResponse): void {
  response.cookies.delete('checkout_session');
}
