'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { X, Check, Sparkles, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { NEW_LAUNCH_CONFIG, isNewLaunchActive, formatOfferEndDate } from '@/config/newLaunch';

export interface NewLaunchCourseData {
  id: string;
  title: string;
  description: string;
  price: number;
  originalPrice: number | null;
  imageUrl?: string | null;
}

interface NewLaunchModalProps {
  course: NewLaunchCourseData | null;
}

const STORAGE_KEY = 'sg_new_launch_popup_v1';

function trackEvent(eventName: string, params: Record<string, string | number>) {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { gtag?: (...args: unknown[]) => void };
  if (typeof w.gtag === 'function') {
    w.gtag('event', eventName, params);
  }
}

export const NewLaunchModal = ({ course }: NewLaunchModalProps) => {
  const pathname = usePathname();
  const { user } = useAuth();

  const [mounted, setMounted] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [open, setOpen] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  const dismissModal = useCallback((hideHours: number, reason: 'close_x' | 'maybe_later' | 'overlay' | 'esc' | 'view_course') => {
    try {
      const hiddenUntil = Date.now() + hideHours * 60 * 60 * 1000;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ hiddenUntil, reason }));
    } catch {
      // ignore storage errors
    }

    if (course) {
      trackEvent(reason === 'view_course' ? 'new_launch_click_view_course' : 'new_launch_close', {
        course_id: course.id,
        course_title: course.title,
        reason,
      });
    }

    setOpen(false);
    setTimeout(() => {
      setRendered(false);
    }, 260);
  }, [course]);

  // Determine whether popup should schedule open
  useEffect(() => {
    setMounted(true);
    if (!course) return;
    if (pathname !== '/') return;
    if (!isNewLaunchActive(NEW_LAUNCH_CONFIG)) return;

    // Check frequency cap
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.hiddenUntil && Date.now() < Number(parsed.hiddenUntil)) {
          return;
        }
      }
    } catch {
      // ignore
    }

    // Check local purchase cache
    try {
      const purchased = localStorage.getItem('purchased_courses');
      if (purchased) {
        const parsed = JSON.parse(purchased);
        if (Array.isArray(parsed?.courseIds) && parsed.courseIds.includes(course.id)) {
          return;
        }
      }
    } catch {
      // ignore
    }

    let cancelled = false;

    const scheduleOpen = async () => {
      if (user) {
        try {
          const res = await fetch(`/api/payments/check-purchase?courseId=${encodeURIComponent(course.id)}&t=${Date.now()}`);
          const data = await res.json();
          if (data.purchased) return;
        } catch {
          // ignore and continue
        }
      }

      if (cancelled) return;
      prevFocusedRef.current = document.activeElement as HTMLElement | null;
      setRendered(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setOpen(true);
        });
      });
      trackEvent('new_launch_view', {
        course_id: course.id,
        course_title: course.title,
      });
    };

    const timer = setTimeout(scheduleOpen, NEW_LAUNCH_CONFIG.delayMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [course, pathname, user]);

  // iOS Safari safe scroll lock + focus management + Esc & Tab trap
  useEffect(() => {
    if (!rendered) return;

    const scrollY = window.scrollY;
    const prevPosition = document.body.style.position;
    const prevTop = document.body.style.top;
    const prevWidth = document.body.style.width;
    const prevOverflow = document.body.style.overflow;

    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissModal(NEW_LAUNCH_CONFIG.frequencyHours, 'esc');
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);

      document.body.style.position = prevPosition;
      document.body.style.top = prevTop;
      document.body.style.width = prevWidth;
      document.body.style.overflow = prevOverflow;
      window.scrollTo(0, scrollY);

      prevFocusedRef.current?.focus?.();
    };
  }, [rendered, dismissModal]);

  if (!mounted || !rendered || !course) return null;

  const displayPrice = course.price / 100;
  const originalPrice = course.originalPrice ? course.originalPrice / 100 : null;
  const offerEndText = formatOfferEndDate(NEW_LAUNCH_CONFIG.endDate);

  const handleViewCourse = () => {
    dismissModal(NEW_LAUNCH_CONFIG.ctaHideDays * 24, 'view_course');
    setTimeout(() => {
      const target = document.getElementById('new-launch') || document.getElementById('course');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 280);
  };

  return createPortal(
    <div
      className={`sg-nl-overlay${open ? ' is-open' : ''}`}
      onClick={() => dismissModal(NEW_LAUNCH_CONFIG.frequencyHours, 'overlay')}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-launch-modal-title"
        className="sg-nl-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeBtnRef}
          type="button"
          className="sg-nl-close"
          aria-label="Close popup"
          onClick={() => dismissModal(NEW_LAUNCH_CONFIG.frequencyHours, 'close_x')}
        >
          <X style={{ width: 18, height: 18 }} />
        </button>

        {/* Left / Top 16:9 Thumbnail */}
        <div className="sg-nl-media">
          <div className="sg-nl-thumb">
            {course.imageUrl ? (
              <img
                src={course.imageUrl}
                alt={course.title}
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                🎬
              </div>
            )}
          </div>
        </div>

        {/* Right / Bottom Content */}
        <div className="sg-nl-content">
          <span className="sg-nl-badge">
            <Sparkles style={{ width: 12, height: 12 }} />
            {NEW_LAUNCH_CONFIG.badgeText}
          </span>

          <h2
            id="new-launch-modal-title"
            style={{
              fontSize: 'clamp(1.1rem, 2.2vw, 1.32rem)',
              fontWeight: 800,
              lineHeight: 1.3,
              color: '#ffffff',
              paddingRight: '28px',
            }}
          >
            {course.title}
          </h2>

          <p style={{ fontSize: '1rem', color: '#cbd5e1', lineHeight: 1.5 }}>
            {NEW_LAUNCH_CONFIG.benefitLine}
          </p>

          <ul style={{ display: 'flex', flexDirection: 'column', gap: '7px', listStyle: 'none', padding: 0, margin: '2px 0' }}>
            {NEW_LAUNCH_CONFIG.highlights.map((point) => (
              <li
                key={point}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.9rem',
                  color: '#e2e8f0',
                }}
              >
                <span
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    background: 'rgba(16, 185, 129, 0.16)',
                    border: '1px solid rgba(52, 211, 153, 0.35)',
                    color: '#34d399',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Check style={{ width: 12, height: 12 }} />
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>

          {/* Price + Offer End Date */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.55rem', fontWeight: 900, color: '#ffffff' }}>
                ₹{displayPrice.toLocaleString()}
              </span>
              {originalPrice && originalPrice > displayPrice && (
                <span style={{ fontSize: '0.95rem', color: '#94a3b8', textDecoration: 'line-through' }}>
                  ₹{originalPrice.toLocaleString()}
                </span>
              )}
            </div>
            {offerEndText && (
              <p style={{ fontSize: '0.875rem', color: '#fbbf24', fontWeight: 600 }}>
                {NEW_LAUNCH_CONFIG.offerLabel}: ends {offerEndText}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
            <button type="button" className="sg-nl-cta-btn" onClick={handleViewCourse}>
              <span>View Course</span>
              <ArrowRight style={{ width: 16, height: 16 }} />
            </button>
            <button
              type="button"
              className="sg-nl-later-btn"
              onClick={() => dismissModal(NEW_LAUNCH_CONFIG.frequencyHours, 'maybe_later')}
            >
              Maybe later
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
