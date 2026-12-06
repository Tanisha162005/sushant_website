'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Check, Sparkles, ArrowRight } from 'lucide-react';
import { NEW_LAUNCH_CONFIG, isNewLaunchActive, formatOfferEndDate } from '@/config/newLaunch';
import { useAuth } from '@/context/AuthContext';
import type { NewLaunchCourseData } from './NewLaunchModal';

const QuickCheckoutModal = dynamic(
  () => import('./QuickCheckoutModal').then((mod) => mod.QuickCheckoutModal),
  { ssr: false }
);

interface NewLaunchSectionProps {
  course: NewLaunchCourseData | null;
}

export const NewLaunchSection = ({ course }: NewLaunchSectionProps) => {
  const { user } = useAuth();
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [isPurchased, setIsPurchased] = useState(false);

  useEffect(() => {
    if (!user || !course) {
      setIsPurchased(false);
      return;
    }
    fetch(`/api/payments/check-purchase?courseId=${encodeURIComponent(course.id)}&t=${Date.now()}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.purchased) setIsPurchased(true);
      })
      .catch(() => {});
  }, [user, course]);

  if (!course || !isNewLaunchActive(NEW_LAUNCH_CONFIG)) return null;

  const displayPrice = course.price / 100;
  const originalPrice = course.originalPrice ? course.originalPrice / 100 : null;
  const discount = originalPrice && originalPrice > displayPrice
    ? Math.round(((originalPrice - displayPrice) / originalPrice) * 100)
    : 0;
  const offerEndText = formatOfferEndDate(NEW_LAUNCH_CONFIG.endDate);

  const shortDesc = course.description
    ? course.description.split('\n').map((s) => s.trim()).find(Boolean) || NEW_LAUNCH_CONFIG.benefitLine
    : NEW_LAUNCH_CONFIG.benefitLine;

  return (
    <section className="sg-nl-section" id="new-launch">
      <div className="container">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 12px',
                borderRadius: '9999px',
                fontSize: '0.74rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                background: 'linear-gradient(135deg, #a855f7, #ec4899)',
                color: '#ffffff',
                boxShadow: '0 4px 16px rgba(168, 85, 247, 0.4)',
              }}
            >
              <Sparkles style={{ width: 12, height: 12 }} />
              NEW
            </span>
            <h2 style={{ fontSize: 'clamp(1.25rem, 2.5vw, 1.7rem)', fontWeight: 900, color: '#ffffff', letterSpacing: '-0.02em' }}>
              New Launch
            </h2>
          </div>
        </div>

        <div className="sg-nl-section-card">
          {/* Thumbnail (Left on Desktop, Top on Mobile) */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 9',
              borderRadius: '18px',
              overflow: 'hidden',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              background: '#0c071a',
            }}
          >
            {course.imageUrl ? (
              <img
                src={course.imageUrl}
                alt={course.title}
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                🎬
              </div>
            )}
          </div>

          {/* Content (Right on Desktop, Below on Mobile) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
            <h3 style={{ fontSize: 'clamp(1.2rem, 2.2vw, 1.65rem)', fontWeight: 800, color: '#ffffff', lineHeight: 1.3, overflowWrap: 'anywhere' }}>
              {course.title}
            </h3>

            <p style={{ fontSize: '0.96rem', color: '#cbd5e1', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
              {shortDesc}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
              {NEW_LAUNCH_CONFIG.highlights.map((h) => (
                <span key={h} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.875rem', color: '#e2e8f0', fontWeight: 600 }}>
                  <Check style={{ width: 15, height: 15, color: '#34d399', flexShrink: 0 }} />
                  {h}
                </span>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap', paddingTop: '4px' }}>
              <span style={{ fontSize: '1.75rem', fontWeight: 900, color: '#ffffff' }}>
                ₹{displayPrice.toLocaleString()}
              </span>
              {originalPrice && originalPrice > displayPrice && (
                <span style={{ fontSize: '1rem', color: '#94a3b8', textDecoration: 'line-through' }}>
                  ₹{originalPrice.toLocaleString()}
                </span>
              )}
              {discount > 0 && (
                <span style={{ padding: '3px 10px', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 800, background: 'rgba(74, 222, 128, 0.14)', color: '#4ade80', border: '1px solid rgba(74, 222, 128, 0.25)' }}>
                  {discount}% OFF
                </span>
              )}
              {offerEndText && (
                <span style={{ fontSize: '0.82rem', color: '#fbbf24', fontWeight: 600 }}>
                  · {NEW_LAUNCH_CONFIG.offerLabel} ends {offerEndText}
                </span>
              )}
            </div>

            <div className="sg-nl-section-actions">
              {isPurchased ? (
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = '/dashboard?tab=downloads';
                  }}
                  className="btn-primary btn-glow border-0 cursor-pointer"
                  style={{ minHeight: '48px', padding: '12px 24px', borderRadius: '14px', fontWeight: 800 }}
                >
                  📥 Go to Course Downloads
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(true)}
                  className="btn-primary btn-glow border-0 cursor-pointer"
                  style={{ minHeight: '48px', padding: '12px 24px', borderRadius: '14px', fontWeight: 800 }}
                >
                  🚀 Buy Now — ₹{displayPrice.toLocaleString()}
                  <span className="btn-shine"></span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  document.getElementById('course')?.scrollIntoView({ behavior: 'smooth' });
                }}
                style={{
                  minHeight: '48px',
                  padding: '12px 20px',
                  borderRadius: '14px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: 'rgba(255, 255, 255, 0.06)',
                  color: '#ffffff',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <span>View Course</span>
                <ArrowRight style={{ width: 15, height: 15 }} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {checkoutOpen && (
        <QuickCheckoutModal
          course={course}
          onClose={() => setCheckoutOpen(false)}
          onSuccess={() => setIsPurchased(true)}
        />
      )}
    </section>
  );
};
