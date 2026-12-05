'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { PurchaseCard } from './PurchaseCard';
import { CourseDetails } from './CourseDetails';
import dynamic from 'next/dynamic';
import { MobileStickyBuy } from './MobileStickyBuy';
import { NEW_LAUNCH_CONFIG, isNewLaunchActive } from '@/config/newLaunch';
import Image from 'next/image';

const QuickCheckoutModal = dynamic(
  () => import('./QuickCheckoutModal').then((mod) => mod.QuickCheckoutModal),
  { ssr: false }
);

interface CourseData {
  id: string;
  title: string;
  description: string;
  price: number;
  originalPrice: number | null;
  imageUrl?: string | null;
  downloadUrl: string | null;
}
interface CourseProps {
  initialCourses?: CourseData[];
}

// Modal types for the purchase flow
type ModalState =
  | { type: 'none' }
  | { type: 'auth-prompt'; course: CourseData }
  | { type: 'already-purchased'; course: CourseData };

export const Course = ({ initialCourses = [] }: CourseProps) => {
  const [courses, setCourses] = useState<CourseData[]>(initialCourses);
  const [purchasedCourseIds, setPurchasedCourseIds] = useState<string[]>([]);
  const [purchasedUserId, setPurchasedUserId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [modalState, setModalState] = useState<ModalState>({ type: 'none' });
  const { t } = useLanguage();
  const { user, refreshUser, loading } = useAuth();
  const router = useRouter();
  const purchaseCardRef = useRef<HTMLDivElement>(null);
  const hasFetchedPurchases = useRef<string | null>(null);

  // Load published courses from backend only if not provided server-side
  useEffect(() => {
    if (initialCourses.length > 0) return;
    fetch('/api/courses')
      .then(r => r.json())
      .then(data => {
        if (data.success && data.data.length > 0) {
          setCourses(data.data);
        }
      })
      .catch(() => {});
  }, [initialCourses]);

  // Sync purchases specifically for the active authenticated user
  useEffect(() => {
    if (!user) {
      // User is logged out or unauthenticated; clear purchased states
      setPurchasedCourseIds([]);
      setPurchasedUserId(null);
      hasFetchedPurchases.current = null;
      return;
    }

    if (hasFetchedPurchases.current === user.id) return;
    hasFetchedPurchases.current = user.id;

    // Check localStorage first for instant UI loading, ONLY if cached userId matches current logged-in user
    const savedPurchases = localStorage.getItem('purchased_courses');
    if (savedPurchases) {
      try {
        const parsed = JSON.parse(savedPurchases);
        if (parsed.userId === user.id) {
          setPurchasedCourseIds(Array.from(new Set(parsed.courseIds || [])));
          setPurchasedUserId(user.id);
        } else {
          // Cache belongs to a different or previous account; discard it immediately
          localStorage.removeItem('purchased_courses');
          setPurchasedCourseIds([]);
          setPurchasedUserId(null);
        }
      } catch {
        localStorage.removeItem('purchased_courses');
        setPurchasedCourseIds([]);
        setPurchasedUserId(null);
      }
    } else {
      setPurchasedCourseIds([]);
      setPurchasedUserId(null);
    }

    // Check backend for verified purchases of the current user
    fetch(`/api/user/purchases?t=${Date.now()}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          const dbPurchasedIds = data.data.map((c: CourseData) => c.id);
          setPurchasedCourseIds((prev) => {
            const updated = Array.from(new Set([...prev, ...dbPurchasedIds]));
            localStorage.setItem('purchased_courses', JSON.stringify({ courseIds: updated, userId: user.id }));
            return updated;
          });
          setPurchasedUserId(user.id);
        } else {
          // If backend reports no purchases for this user, ensure local state and cache are clean
          setPurchasedCourseIds([]);
          setPurchasedUserId(user.id);
          localStorage.removeItem('purchased_courses');
        }
      })
      .catch(() => {});
  }, [user]);

  // Clear stale modal state if user successfully authenticates
  useEffect(() => {
    if (user && modalState.type === 'auth-prompt' && purchasedCourseIds.includes(modalState.course.id)) {
      setModalState({ type: 'none' });
    }
  }, [user, modalState, purchasedCourseIds]);

  // Handle browser back button for checkout modal
  useEffect(() => {
    if (modalState.type !== 'none') {
      window.history.pushState({ modal: 'checkout' }, '');
      const handlePopState = (e: PopStateEvent) => {
        if (!e.state || e.state.modal !== 'checkout') {
          setModalState({ type: 'none' });
        }
      };
      window.addEventListener('popstate', handlePopState);
      return () => window.removeEventListener('popstate', handlePopState);
    }
  }, [modalState.type]);

  const handleCloseModal = () => {
    if (paymentProcessing) return;
    setModalState({ type: 'none' });
    if (window.history.state?.modal === 'checkout') {
      window.history.back();
    }
  };

  // Open Razorpay Checkout directly (called after all checks pass)
  const openRazorpayCheckout = async (course: CourseData) => {
    if (paymentProcessing || !user) return;
    setPaymentProcessing(true);

    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 15000);

    try {
      // Step 1: Create Razorpay order on server using authenticated session
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: course.id, clientAmount: course.price }),
        signal: abortController.signal
      });
      clearTimeout(timeoutId);
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Failed to create order');

      // Step 2: Open Razorpay checkout with user's stored info
      const options = {
        key: data.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_placeholder',
        amount: data.order.amount,
        currency: data.order.currency,
        name: 'Sushant Ghadge Masterclass',
        description: course.title,
        order_id: data.order.id,
        callback_url: `${window.location.origin}/api/payments/callback`,
        handler: async function (response: Record<string, string>) {
          try {
            // Step 3: Verify payment signature on server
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
              // Payment verified — update local state
              const updatedIds = [...purchasedCourseIds, course.id];
              const purchaseInfo = { courseIds: updatedIds, userId: user.id };
              localStorage.setItem('purchased_courses', JSON.stringify(purchaseInfo));
              setPurchasedCourseIds(updatedIds);
              setPurchasedUserId(user.id);
              setModalState({ type: 'none' });
              alert('🎉 Payment successful! You will now be redirected to your dashboard downloads section.');
              window.location.href = '/dashboard?tab=downloads';
            } else {
              alert('Payment was received but verification failed. Please contact support.');
            }
          } catch (verifyError) {
            console.error('Payment verification error:', verifyError);
            alert('Payment was received but verification encountered an error. Please contact support.');
          } finally {
            setPaymentProcessing(false);
          }
        },
        modal: {
          ondismiss: function () {
            setPaymentProcessing(false);
          },
        },
        prefill: {
          name: user.name || '',
          email: user.email || '',
          contact: user.phone || '',
        },
        theme: { color: '#a855f7' }
      };

      const rzp = new (window as unknown as Record<string, new (opts: unknown) => { open: () => void }>).Razorpay(options);
      rzp.open();
    } catch (error) {
      clearTimeout(timeoutId);
      console.error(error);
      const errorMessage = error instanceof Error 
        ? (error.name === 'AbortError' ? 'Payment initialization timed out. Please check your internet connection and try again.' : error.message)
        : 'Payment initialization failed. Please try again.';
      alert(`Error: ${errorMessage}`);
      setPaymentProcessing(false);
    }
  };

  // Main Buy Now handler — handles all cases
  const handleBuyNow = async (course: CourseData) => {
    if (loading || paymentProcessing) return; // Prevent action while auth state is resolving or payment is processing

    // 1. Not logged in → show auth prompt
    if (!user) {
      setModalState({ type: 'auth-prompt', course });
      return;
    }

    // 2. Already purchased (client-side fast check)
    if (purchasedCourseIds.includes(course.id)) {
      setModalState({ type: 'already-purchased', course });
      return;
    }

    // 3. Server-side duplicate purchase check
    try {
      const checkRes = await fetch(`/api/payments/check-purchase?courseId=${encodeURIComponent(course.id)}&t=${Date.now()}`);
      const checkData = await checkRes.json();
      if (checkData.purchased) {
        // Update local cache
        const updatedIds = [...purchasedCourseIds, course.id];
        setPurchasedCourseIds(updatedIds);
        if (user) {
          localStorage.setItem('purchased_courses', JSON.stringify({ courseIds: updatedIds, userId: user.id }));
        }
        setModalState({ type: 'already-purchased', course });
        return;
      }
    } catch {
      // If check fails, proceed anyway — create-order will catch duplicates server-side
    }

    // 4. All good → open Razorpay directly
    openRazorpayCheckout(course);
  };



  const handleDownload = (courseId: string) => {
    if (!purchasedCourseIds.includes(courseId) || !purchasedUserId) return;
    window.location.href = '/dashboard?tab=downloads';
  };

  const getDisplayPrice = (c: CourseData) => c.price / 100;
  const getOriginalPrice = (c: CourseData) => c.originalPrice ? (c.originalPrice / 100) : (c.price / 100) * 2;

  // Use the first course as the featured course (for MobileStickyBuy)
  const featuredCourse = courses[0] || null;
  const isFeaturedPurchased = featuredCourse ? purchasedCourseIds.includes(featuredCourse.id) : false;
  const isFeaturedDownloading = featuredCourse ? downloading === featuredCourse.id : false;

  const renderCourseTitle = (rawTitle: string) => {
    const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
    const dashSplit = cleaned.split(/\s*[–—-]\s*/);
    if (dashSplit.length >= 2) {
      const mainTitle = dashSplit[0].trim();
      const subTitle = dashSplit.slice(1).join(' – ').trim();
      return (
        <div className="sg-course-header">
          <h3 className="sg-course-title">{mainTitle}</h3>
          <p className="sg-course-subtitle">{subTitle}</p>
        </div>
      );
    }
    return (
      <div className="sg-course-header">
        <h3 className="sg-course-title">{cleaned}</h3>
      </div>
    );
  };

  const renderStructuredDescription = (rawDesc: string) => {
    const lines = rawDesc
      .split('\n')
      .map((line) => line.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return <p className="sg-course-desc-para">Course details will be updated soon.</p>;
    }

    return lines.map((line, idx) => {
      const numberedMatch = line.match(/^(\d+)\.\s*(.+)$/);
      if (numberedMatch) {
        return (
          <div key={idx} className="sg-course-desc-item">
            <span className="sg-course-desc-num">{String(numberedMatch[1]).padStart(2, '0')}</span>
            <span>{numberedMatch[2].trim()}</span>
          </div>
        );
      }

      const bonusMatch = line.match(/^Bonus\s*Video\s*:\s*(.+)$/i);
      if (bonusMatch) {
        return (
          <div key={idx} className="sg-course-desc-item" style={{ borderColor: 'rgba(251, 191, 36, 0.25)', background: 'rgba(245, 158, 11, 0.06)' }}>
            <span className="sg-course-desc-num is-bonus">★</span>
            <span>
              <strong style={{ color: '#fbbf24' }}>Bonus Video:</strong> {bonusMatch[1].trim()}
            </span>
          </div>
        );
      }

      const bulletMatch = line.match(/^[*\-•]\s*(.+)$/);
      if (bulletMatch) {
        return (
          <div key={idx} className="sg-course-desc-bullet">
            <span style={{ color: '#34d399', fontWeight: 800, flexShrink: 0 }}>✓</span>
            <span>{bulletMatch[1].trim()}</span>
          </div>
        );
      }

      if (line.endsWith(':') || line.endsWith('：')) {
        return (
          <div key={idx} className="sg-course-desc-heading">
            {line}
          </div>
        );
      }

      return (
        <p key={idx} className="sg-course-desc-para">
          {line}
        </p>
      );
    });
  };

  return (
    <>
      <section className="course-section" id="course">
        <div className="section-mesh-overlay"></div>
        <div className="container">
          <div className="section-header reveal">
            <span className="section-tag">{t('courseTag')}</span>
            <h2 className="section-title" style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              {courses.length > 1 ? (
                t('coursesSectionTitle')
              ) : (
                (() => {
                  const titleStr = t('courseTitle') as string;
                  const separator = titleStr.includes('–') ? '–' : titleStr.includes('-') ? '-' : null;
                  if (separator) {
                    const parts = titleStr.split(separator);
                    return (
                      <>
                        <span>{parts[0].trim()}</span>
                        <span style={{ fontSize: '0.65em', color: '#a855f7', fontWeight: 700 }}>
                          {separator} {parts.slice(1).join(separator).trim()}
                        </span>
                      </>
                    );
                  }
                  return titleStr;
                })()
              )}
            </h2>
            <p className="section-subtitle">{t('courseSubtitle')}</p>
          </div>

          {courses.length > 1 ? (
            <div ref={purchaseCardRef} className="sg-courses-grid">
              {courses.map((course) => {
                const displayPrice = getDisplayPrice(course);
                const originalPrice = getOriginalPrice(course);
                const discount = originalPrice > displayPrice
                  ? Math.round(((originalPrice - displayPrice) / originalPrice) * 100)
                  : 0;
                const isPurchased = purchasedCourseIds.includes(course.id);
                const isDownloading = downloading === course.id;
                const isNewLaunchCourse =
                  isNewLaunchActive(NEW_LAUNCH_CONFIG) && course.id === NEW_LAUNCH_CONFIG.courseId;

                return (
                  <article key={course.id} className="sg-course-card">
                    {/* Thumbnail */}
                    <div className="sg-course-thumb">
                      {course.imageUrl ? (
                        <Image
                          src={course.imageUrl}
                          alt={course.title}
                          fill
                          sizes="(max-width: 767px) 100vw, 50vw"
                          style={{ objectFit: 'cover' }}
                          unoptimized
                        />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b5e88' }}>
                          No Image Available
                        </div>
                      )}
                      {isNewLaunchCourse && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '12px',
                            left: '12px',
                            background: 'linear-gradient(135deg, #10b981, #059669)',
                            color: '#fff',
                            padding: '5px 12px',
                            borderRadius: '9999px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            letterSpacing: '0.06em',
                            boxShadow: '0 4px 12px rgba(16, 185, 129, 0.45)',
                          }}
                        >
                          ✨ {NEW_LAUNCH_CONFIG.badgeText}
                        </div>
                      )}
                      <div
                        style={{
                          position: 'absolute',
                          top: '12px',
                          right: '12px',
                          background: 'linear-gradient(90deg, #a855f7, #ec4899)',
                          color: '#fff',
                          padding: '5px 12px',
                          borderRadius: '9999px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
                        }}
                      >
                        {t('courseBadge')}
                      </div>
                    </div>

                    {/* Body: Title + Neat Structured Description + Pinned Price/CTA */}
                    <div className="sg-course-body">
                      {renderCourseTitle(course.title)}

                      <div className="sg-course-desc-box">
                        {renderStructuredDescription(course.description || '')}
                      </div>

                      <div className="sg-course-footer">
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 'clamp(1.45rem, 2.5vw, 1.8rem)', fontWeight: 900, color: '#ffffff' }}>
                            ₹{displayPrice.toLocaleString()}
                          </span>
                          {originalPrice > displayPrice && (
                            <span style={{ fontSize: '0.95rem', color: '#94a3b8', textDecoration: 'line-through' }}>
                              ₹{originalPrice.toLocaleString()}
                            </span>
                          )}
                          {discount > 0 && (
                            <span style={{ padding: '3px 10px', borderRadius: '9999px', fontSize: '0.72rem', fontWeight: 800, background: 'rgba(74, 222, 128, 0.12)', color: '#4ade80', border: '1px solid rgba(74, 222, 128, 0.25)' }}>
                              {discount}% OFF
                            </span>
                          )}
                        </div>

                        {isPurchased ? (
                          <button
                            onClick={() => handleDownload(course.id)}
                            disabled={isDownloading}
                            className="btn-primary btn-glow border-0 cursor-pointer"
                            style={{ width: '100%', padding: '0.9rem 1rem', borderRadius: '14px', whiteSpace: 'nowrap', justifyContent: 'center' }}
                          >
                            <span className="btn-icon">{isDownloading ? '⏳' : '📥'}</span> {isDownloading ? 'Downloading...' : 'Download Course'}
                            <span className="btn-shine"></span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleBuyNow(course)}
                            disabled={paymentProcessing}
                            className="btn-primary btn-glow border-0 cursor-pointer"
                            style={{ width: '100%', padding: '0.9rem 1rem', borderRadius: '14px', whiteSpace: 'nowrap', justifyContent: 'center' }}
                          >
                            <span className="btn-icon">🚀</span> {paymentProcessing ? '⏳ Processing...' : `${t('enrollNow')} — ₹${displayPrice.toLocaleString()}`}
                            <span className="btn-shine"></span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : featuredCourse ? (
            <div className="course-conversion-layout">
              {/* Left Column — Course Details */}
              <div className="course-conversion-details">
                <CourseDetails course={featuredCourse} />
              </div>

              {/* Right Column — Purchase Card (sticky on desktop) */}
              <div ref={purchaseCardRef}>
                <PurchaseCard
                  course={featuredCourse}
                  isPurchased={isFeaturedPurchased}
                  isDownloading={isFeaturedDownloading}
                  onBuyClick={() => handleBuyNow(featuredCourse)}
                  onDownloadClick={() => handleDownload(featuredCourse.id)}
                />
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: '24px', marginTop: '2rem' }}>
              No courses available at the moment.
            </div>
          )}
        </div>
      </section>

      {/* Mobile Sticky CTA — only for featured course */}
      {featuredCourse && (
        <MobileStickyBuy
          course={featuredCourse}
          isPurchased={isFeaturedPurchased}
          isDownloading={isFeaturedDownloading}
          isBuying={modalState.type !== 'none'}
          onBuyClick={() => handleBuyNow(featuredCourse)}
          onDownloadClick={() => handleDownload(featuredCourse.id)}
          purchaseCardRef={purchaseCardRef}
        />
      )}

      {/* ───── QUICK CHECKOUT POPUP (new / unregistered / logged-out users) ───── */}
      {modalState.type === 'auth-prompt' && (
        <QuickCheckoutModal
          course={modalState.course}
          onClose={handleCloseModal}
          onSuccess={(courseId) => {
            setPurchasedCourseIds((prev) => Array.from(new Set([...prev, courseId])));
          }}
        />
      )}


      {/* ───── ALREADY PURCHASED MODAL ───── */}
      {modalState.type === 'already-purchased' && (
        <div className="payment-overlay active" style={{ display: 'flex' }} onClick={handleCloseModal}>
          <div className="payment-modal active" onClick={(e) => e.stopPropagation()}>
            <button className="payment-modal-close" onClick={handleCloseModal} aria-label="Close">&times;</button>
            <div className="payment-modal-header">
              <div className="payment-modal-icon">✅</div>
              <h3>You already have access to this course.</h3>
              <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.85rem', marginTop: '8px' }}>
                Your purchase for <strong>{modalState.course.title}</strong> is complete. You can access it from your dashboard.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
              <button type="button" onClick={handleCloseModal} style={{ padding: '12px 24px', borderRadius: '12px', background: 'rgba(255,255,255,0.05)', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600, transition: 'background 0.3s' }}>
                Close
              </button>
              <button
                onClick={() => { window.location.href = '/dashboard?tab=downloads'; }}
                className="btn-primary btn-glow"
                style={{ flex: 1, padding: '14px', borderRadius: '12px', fontSize: '0.95rem', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
              >
                <span className="btn-icon">📥</span> Go to Course
                <span className="btn-shine"></span>
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
};
