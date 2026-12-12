'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { X, Lock, ShieldCheck, CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

type RazorpayConstructor = new (opts: unknown) => {
  open: () => void;
  on: (event: string, cb: (resp: unknown) => void) => void;
};

function ensureRazorpayLoaded(): Promise<RazorpayConstructor | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const existing = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const scriptId = 'razorpay-checkout-sdk';
    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existingScript) {
      const checkInterval = setInterval(() => {
        const rzp = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
        if (rzp) {
          clearInterval(checkInterval);
          resolve(rzp);
        }
      }, 80);
      setTimeout(() => {
        clearInterval(checkInterval);
        resolve((window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay || null);
      }, 6000);
      return;
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      resolve((window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay || null);
    };
    script.onerror = () => resolve(null);
    document.body.appendChild(script);
  });
}

export interface QuickCheckoutCourse {
  id: string;
  title: string;
  price: number;
  originalPrice?: number | null;
}

interface QuickCheckoutModalProps {
  course: QuickCheckoutCourse;
  onClose: () => void;
  onSuccess?: (courseId: string) => void;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function extractTenDigits(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.slice(-10);
}

export const QuickCheckoutModal = ({ course, onClose, onSuccess }: QuickCheckoutModalProps) => {
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(extractTenDigits(user?.phone));

  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; phone?: string }>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [existingAccountNotice, setExistingAccountNotice] = useState(false);
  const [alreadyOwned, setAlreadyOwned] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    setMounted(true);
    void ensureRazorpayLoaded();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (user) {
      setName((prev) => prev || user.name || '');
      setEmail(user.email || '');
      setPhone((prev) => prev || extractTenDigits(user.phone));
    }
  }, [user]);

  const displayPrice = course.price / 100;
  const originalPrice = course.originalPrice ? course.originalPrice / 100 : null;

  const validateFields = (): boolean => {
    const errors: { name?: string; email?: string; phone?: string } = {};

    if (!user) {
      if (name.trim().length < 2) {
        errors.name = 'Please enter your full name';
      }
      if (!EMAIL_REGEX.test(email.trim())) {
        errors.email = 'Please enter a valid email ID';
      }
    }

    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      errors.phone = 'Enter a valid 10-digit Indian mobile number';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handlePayNow = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (processing) return;

    setStatusMsg(null);
    setPaymentFailed(false);
    setAlreadyOwned(false);

    if (!validateFields()) return;

    setProcessing(true);
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 15000);

    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          clientAmount: course.price,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
        }),
        signal: abortController.signal,
      });
      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok || !data.success) {
        const msg = data.message || 'Could not start checkout. Please try again.';
        if (msg.toLowerCase().includes('already have access')) {
          setAlreadyOwned(true);
        }
        setStatusMsg(msg);
        setProcessing(false);
        return;
      }

      if (data.existingAccount && !user) {
        setExistingAccountNotice(true);
      }

      const RazorpayCtor = await ensureRazorpayLoaded();

      if (!RazorpayCtor) {
        setStatusMsg('Unable to load payment gateway. Please check your connection and try again.');
        setProcessing(false);
        return;
      }

      let paymentHandled = false;

      const options = {
        key: data.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_placeholder',
        amount: data.order.amount,
        currency: data.order.currency,
        name: 'Sushant Ghadge Masterclass',
        description: data.courseTitle || course.title,
        order_id: data.order.id,
        callback_url: `${window.location.origin}/api/payments/callback`,
        handler: async function (response: Record<string, string>) {
          paymentHandled = true;
          try {
            const verifyRes = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();

            if (verifyData.success) {
              if (verifyData.user?.id) {
                try {
                  const saved = localStorage.getItem('purchased_courses');
                  const parsed = saved ? JSON.parse(saved) : null;
                  const prevIds = parsed?.userId === verifyData.user.id ? parsed.courseIds || [] : [];
                  const updatedIds = Array.from(new Set([...prevIds, course.id]));
                  localStorage.setItem(
                    'purchased_courses',
                    JSON.stringify({ courseIds: updatedIds, userId: verifyData.user.id })
                  );
                } catch {
                  // ignore storage quota errors
                }
              }
              await refreshUser();
              onSuccess?.(course.id);
              onClose();
              router.push('/dashboard?tab=downloads&payment_success=true');
            } else {
              setPaymentFailed(true);
              setStatusMsg(verifyData.message || 'Payment verification failed, try again.');
              setProcessing(false);
            }
          } catch {
            setPaymentFailed(true);
            setStatusMsg('Payment verification encountered an error. Please try again.');
            setProcessing(false);
          }
        },
        modal: {
          ondismiss: function () {
            if (!paymentHandled) {
              setProcessing(false);
            }
          },
        },
        prefill: {
          name: data.prefill?.name || name.trim(),
          email: data.prefill?.email || email.trim(),
          contact: data.prefill?.contact || `+91${phone.trim()}`,
        },
        theme: { color: '#a855f7' },
      };

      const rzp = new RazorpayCtor(options);
      rzp.on('payment.failed', async () => {
        paymentHandled = true;
        setPaymentFailed(true);
        setStatusMsg('Payment failed, try again.');
        setProcessing(false);
        try {
          await fetch('/api/payments/fail', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.order.id }),
          });
        } catch {
          // ignore non-critical fail log error
        }
      });

      rzp.open();
    } catch (err) {
      clearTimeout(timeoutId);
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Checkout timed out. Please check your connection and try again.'
          : 'Unable to connect to payment gateway. Please try again.';
      setPaymentFailed(true);
      setStatusMsg(msg);
      setProcessing(false);
    }
  };

  if (!mounted) return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-checkout-title"
      onClick={() => !processing && onClose()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        backgroundColor: 'rgba(5, 7, 15, 0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '12px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '92dvh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '24px',
          background: 'linear-gradient(160deg, #16102b 0%, #0b0816 100%)',
          border: '1px solid rgba(192, 132, 252, 0.25)',
          boxShadow: '0 28px 70px rgba(0, 0, 0, 0.75), 0 0 40px rgba(168, 85, 247, 0.16)',
          overflow: 'hidden',
          color: '#f8fafc',
        }}
      >
        {/* Scrollable Content */}
        <form
          id="quick-checkout-form"
          onSubmit={handlePayNow}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '20px 20px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          {/* 1. Top Course Summary Card */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  padding: '3px 10px',
                  borderRadius: '9999px',
                  background: 'rgba(168, 85, 247, 0.18)',
                  color: '#d8b4fe',
                  border: '1px solid rgba(192, 132, 252, 0.3)',
                }}
              >
                Course
              </span>

              <button
                type="button"
                onClick={onClose}
                disabled={processing}
                aria-label="Close checkout"
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  background: 'rgba(255, 255, 255, 0.06)',
                  color: '#cbd5e1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: processing ? 'not-allowed' : 'pointer',
                }}
              >
                <X style={{ width: 15, height: 15 }} />
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3
                  id="quick-checkout-title"
                  style={{
                    fontSize: '1.02rem',
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1.35,
                    marginBottom: '4px',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {course.title}
                </h3>
                <p style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  Lifetime access · Starts today
                </p>
              </div>

              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.1 }}>
                  ₹{displayPrice.toLocaleString()}
                </div>
                {originalPrice && originalPrice > displayPrice && (
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', textDecoration: 'line-through', marginTop: '2px' }}>
                    ₹{originalPrice.toLocaleString()}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Divider + Your Details */}
          <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px' }}>
              <h4 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#ffffff' }}>Your details</h4>
              <span style={{ fontSize: '0.72rem', color: '#a89ec8' }}>No password needed</span>
            </div>

            {/* Returning Account Notice */}
            {existingAccountNotice && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'rgba(59, 130, 246, 0.12)',
                  border: '1px solid rgba(96, 165, 250, 0.3)',
                  color: '#93c5fd',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <CheckCircle2 style={{ width: 15, height: 15, flexShrink: 0 }} />
                <span>You already have an account. We&apos;ll link this purchase to it.</span>
              </div>
            )}

            {/* Status / Failure Alert */}
            {statusMsg && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(248, 113, 113, 0.3)',
                  color: '#fca5a5',
                  fontSize: '0.82rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle style={{ width: 15, height: 15, flexShrink: 0 }} />
                  <span>{statusMsg}</span>
                </div>
                {alreadyOwned && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      router.push(user ? '/dashboard?tab=downloads' : '/login');
                    }}
                    style={{
                      alignSelf: 'flex-start',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'rgba(16, 185, 129, 0.2)',
                      color: '#34d399',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    {user ? 'Open Dashboard Downloads →' : 'Sign In to Access Course →'}
                  </button>
                )}
              </div>
            )}

            {/* 3. Three Form Fields (16px+ font to prevent iOS zoom) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Full Name */}
              <div>
                <label
                  htmlFor="qc-name"
                  style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                >
                  Full name
                </label>
                <input
                  id="qc-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={name}
                  readOnly={Boolean(user)}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                  }}
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '12px',
                    border: `1px solid ${fieldErrors.name ? '#f87171' : 'rgba(255, 255, 255, 0.14)'}`,
                    background: user ? 'rgba(255, 255, 255, 0.03)' : 'rgba(255, 255, 255, 0.05)',
                    color: user ? '#cbd5e1' : '#ffffff',
                    fontSize: '16px',
                    outline: 'none',
                  }}
                />
                {fieldErrors.name && (
                  <p style={{ fontSize: '0.75rem', color: '#f87171', marginTop: '4px' }}>{fieldErrors.name}</p>
                )}
              </div>

              {/* Email ID */}
              <div>
                <label
                  htmlFor="qc-email"
                  style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                >
                  Email ID
                </label>
                <input
                  id="qc-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@example.com"
                  value={email}
                  readOnly={Boolean(user)}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '12px',
                    border: `1px solid ${fieldErrors.email ? '#f87171' : 'rgba(255, 255, 255, 0.14)'}`,
                    background: user ? 'rgba(255, 255, 255, 0.03)' : 'rgba(255, 255, 255, 0.05)',
                    color: user ? '#cbd5e1' : '#ffffff',
                    fontSize: '16px',
                    outline: 'none',
                  }}
                />
                {fieldErrors.email && (
                  <p style={{ fontSize: '0.75rem', color: '#f87171', marginTop: '4px' }}>{fieldErrors.email}</p>
                )}
              </div>

              {/* Phone with fixed +91 prefix */}
              <div>
                <label
                  htmlFor="qc-phone"
                  style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                >
                  Phone number
                </label>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    borderRadius: '12px',
                    border: `1px solid ${fieldErrors.phone ? '#f87171' : 'rgba(255, 255, 255, 0.14)'}`,
                    background: 'rgba(255, 255, 255, 0.05)',
                    overflow: 'hidden',
                  }}
                >
                  <span
                    style={{
                      padding: '11px 12px',
                      fontSize: '16px',
                      fontWeight: 700,
                      color: '#d8b4fe',
                      background: 'rgba(255, 255, 255, 0.05)',
                      borderRight: '1px solid rgba(255, 255, 255, 0.12)',
                      userSelect: 'none',
                      flexShrink: 0,
                    }}
                  >
                    +91
                  </span>
                  <input
                    id="qc-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    placeholder="Enter phone number"
                    value={phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setPhone(digits);
                      if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
                    }}
                    style={{
                      width: '100%',
                      padding: '11px 13px',
                      border: 'none',
                      background: 'transparent',
                      color: '#ffffff',
                      fontSize: '16px',
                      outline: 'none',
                    }}
                  />
                </div>
                {fieldErrors.phone && (
                  <p style={{ fontSize: '0.75rem', color: '#f87171', marginTop: '4px' }}>{fieldErrors.phone}</p>
                )}
              </div>
            </div>
          </div>

          {/* 4. Trust Line */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              flexWrap: 'wrap',
              fontSize: '0.74rem',
              color: '#94a3b8',
              textAlign: 'center',
            }}
          >
            <ShieldCheck style={{ width: 14, height: 14, color: '#34d399', flexShrink: 0 }} />
            <span>Join 500+ learners · No Autopay · 256-bit SSL · Safe &amp; secure</span>
          </div>

          {/* 5. Payment Methods Strip */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.07)',
              borderRadius: '12px',
              padding: '10px 12px',
              textAlign: 'center',
            }}
          >
            <p style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: '7px' }}>
              Pay via UPI, Card, EMI &amp; more
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {['UPI', 'GPay', 'PhonePe', 'Paytm', 'Cards', 'NetBanking'].map((method) => (
                <span
                  key={method}
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: '#e2e8f0',
                    background: 'rgba(255, 255, 255, 0.07)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    padding: '3px 8px',
                    borderRadius: '6px',
                  }}
                >
                  {method}
                </span>
              ))}
            </div>
          </div>
        </form>

        {/* 6. Sticky Bottom Pay Bar inside Modal */}
        <div
          style={{
            flexShrink: 0,
            padding: '14px 20px calc(14px + env(safe-area-inset-bottom, 0px))',
            background: 'rgba(13, 10, 26, 0.98)',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <div>
              <p style={{ fontSize: '0.74rem', fontWeight: 700, color: '#e2e8f0' }}>
                One-time payment · Lifetime access
              </p>
              <p style={{ fontSize: '0.7rem', color: '#94a3b8' }}>No auto-renewals · Instant access</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <p style={{ fontSize: '0.68rem', color: '#94a3b8' }}>All Inclusive</p>
              <p style={{ fontSize: '1.15rem', fontWeight: 900, color: '#ffffff' }}>
                ₹{displayPrice.toLocaleString()}
              </p>
            </div>
          </div>

          <button
            type="submit"
            form="quick-checkout-form"
            disabled={processing}
            style={{
              width: '100%',
              minHeight: '48px',
              padding: '12px 18px',
              borderRadius: '14px',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              background: processing
                ? 'rgba(168, 85, 247, 0.45)'
                : 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)',
              color: '#ffffff',
              fontSize: '1rem',
              fontWeight: 800,
              cursor: processing ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              boxShadow: '0 8px 25px rgba(168, 85, 247, 0.4)',
            }}
          >
            {processing ? (
              <span>Opening Payment...</span>
            ) : paymentFailed ? (
              <>
                <RotateCcw style={{ width: 16, height: 16 }} />
                <span>Retry Pay Now — ₹{displayPrice.toLocaleString()}</span>
              </>
            ) : (
              <>
                <Lock style={{ width: 16, height: 16 }} />
                <span>Pay Now — ₹{displayPrice.toLocaleString()}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
