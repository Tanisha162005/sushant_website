'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { X, Sparkles, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { NEW_LAUNCH_CONFIG, isNewLaunchActive } from '@/config/newLaunch';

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

const SESSION_DISMISS_KEY = 'sg_new_launch_toast_closed';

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
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef<number>(NEW_LAUNCH_CONFIG.autoHideMs || 8000);
  const lastTickRef = useRef<number>(0);

  const closeToast = useCallback(
    (reason: 'close_x' | 'auto_timeout' | 'view_course', rememberSession: boolean) => {
      if (rememberSession) {
        try {
          sessionStorage.setItem(SESSION_DISMISS_KEY, '1');
        } catch {
          // ignore storage errors
        }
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
      }, 280);
    },
    [course]
  );

  // Schedule non-blocking side popup only when website has an active new launch
  useEffect(() => {
    setMounted(true);
    if (!course) return;
    if (pathname !== '/') return;
    if (!isNewLaunchActive(NEW_LAUNCH_CONFIG)) return;

    try {
      if (sessionStorage.getItem(SESSION_DISMISS_KEY) === '1') {
        return;
      }
    } catch {
      // ignore
    }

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

    const showToast = async () => {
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
      remainingRef.current = NEW_LAUNCH_CONFIG.autoHideMs || 8000;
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

    const delayTimer = setTimeout(showToast, NEW_LAUNCH_CONFIG.delayMs);
    return () => {
      cancelled = true;
      clearTimeout(delayTimer);
    };
  }, [course, pathname, user]);

  // Auto-disappear after autoHideMs (pauses on hover)
  useEffect(() => {
    if (!rendered || !open || paused) return;

    lastTickRef.current = Date.now();
    const timer = setTimeout(() => {
      closeToast('auto_timeout', false);
    }, Math.max(remainingRef.current, 500));

    return () => {
      clearTimeout(timer);
      const elapsed = Date.now() - lastTickRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [rendered, open, paused, closeToast]);

  if (!mounted || !rendered || !course) return null;

  const handleViewCourse = () => {
    closeToast('view_course', true);
    const target = document.getElementById('new-launch') || document.getElementById('course');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return createPortal(
    <aside
      role="status"
      aria-live="polite"
      aria-label="New course launched"
      className={`sg-nl-toast${open ? ' is-open' : ''}${paused ? ' is-paused' : ''}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <button
        type="button"
        className="sg-nl-toast-close"
        aria-label="Dismiss notification"
        onClick={(e) => {
          e.stopPropagation();
          closeToast('close_x', true);
        }}
      >
        <X style={{ width: 15, height: 15 }} />
      </button>

      <div className="sg-nl-toast-body" onClick={handleViewCourse}>
        <div className="sg-nl-toast-thumb">
          {course.imageUrl ? (
            <img
              src={course.imageUrl}
              alt={course.title}
              loading="lazy"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <span>🎬</span>
          )}
        </div>

        <div className="sg-nl-toast-info">
          <span className="sg-nl-toast-badge">
            <Sparkles style={{ width: 10, height: 10 }} />
            {NEW_LAUNCH_CONFIG.badgeText}
          </span>
          <p className="sg-nl-toast-title">{course.title}</p>
          <span className="sg-nl-toast-link">
            View Course <ArrowRight style={{ width: 13, height: 13 }} />
          </span>
        </div>
      </div>

      <div
        className="sg-nl-toast-progress"
        style={{ animationDuration: `${NEW_LAUNCH_CONFIG.autoHideMs || 8000}ms` }}
      />
    </aside>,
    document.body
  );
};
