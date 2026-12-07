'use client';
import dynamic from 'next/dynamic';
import { useLanguage } from '@/context/LanguageContext';

const Background3D = dynamic(
  () => import('./Background3D').then((mod) => mod.Background3D),
  { ssr: false }
);

export const Hero = () => {
  const { t } = useLanguage();

  const line1Text = t('heroLine1') as string;
  const line2Text = t('heroLine2') as string;

  const scrollToCourses = () => {
    document.getElementById('course')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const stats = [
    { value: '1B+', label: t('heroStatViews') as string },
    { value: '500K+', label: t('heroStatCommunity') as string },
    { value: '150+', label: t('heroStatBrands') as string },
  ];

  return (
    <>
      <Background3D />

      {/* Subtle Grid Overlay */}
      <div
        className="absolute inset-0 pointer-events-none z-0 opacity-[0.03]"
        style={{
          backgroundImage:
            'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <section className="new-hero-layer new-hero-section hero-main-wrapper" id="home">
        {/* Side-only background decorations strictly behind content */}
        <div
          className="absolute inset-0 pointer-events-none overflow-hidden"
          style={{ zIndex: 0 }}
          aria-hidden="true"
        >
          <div className="floating-3d-element glass-sphere" />
          <div className="floating-3d-element glass-ring" />
        </div>

        <div className="sg-hero-inner">
          {/* Live Badge */}
          <div className="sg-hero-badge">
            <span className="sg-hero-badge-dot" aria-hidden="true" />
            <span>{t('newCourseLive')}</span>
          </div>

          {/* Main Headline */}
          <h1 className="sg-hero-headline">
            <span className="sg-hero-line1">{line1Text}</span>
            <span className="sg-hero-line2">{line2Text}</span>
          </h1>

          {/* Subtitle */}
          <p className="sg-hero-subtitle">{t('heroSubtitle')}</p>

          {/* Primary Button */}
          <div className="sg-hero-cta-wrap">
            <button
              type="button"
              onClick={scrollToCourses}
              className="btn-primary sg-hero-button"
            >
              <span>{t('heroExploreCta')}</span>
            </button>
          </div>

          {/* 3-Column Stats */}
          <div className="sg-hero-stats" role="list">
            {stats.map((stat, idx) => (
              <div
                key={stat.value}
                role="listitem"
                className={`sg-hero-stat-col${idx < stats.length - 1 ? ' has-divider' : ''}`}
              >
                <div className="sg-hero-stat-num">{stat.value}</div>
                <div className="sg-hero-stat-label">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
};
