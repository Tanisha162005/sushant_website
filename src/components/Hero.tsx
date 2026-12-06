'use client';
import dynamic from 'next/dynamic';
import { useLanguage } from '@/context/LanguageContext';

const Background3D = dynamic(
  () => import('./Background3D').then((mod) => mod.Background3D),
  { ssr: false }
);

export const Hero = () => {
  const { t } = useLanguage();

  const line1Words = (t('heroLine1') as string).split(' ');
  const line2Words = (t('heroLine2') as string).split(' ');

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <Background3D />

      {/* Subtle Grid Overlay */}
      <div
        className="absolute inset-0 pointer-events-none z-0 opacity-[0.03]"
        style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '40px 40px' }}
      ></div>

      <div className="new-hero-layer new-hero-section hero-main-wrapper" id="home">
        {/* Decorative 3D Floating Elements */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ zIndex: -1 }}>
          <div className="floating-3d-element glass-sphere"></div>
          <div className="floating-3d-element glass-cube"></div>
          <div className="floating-3d-element glass-ring"></div>
        </div>

        <div
          className="container hero-split-layout"
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: 'auto',
            marginRight: 'auto',
          }}
        >
          <div
            className="hero-split-text"
            style={{
              width: '100%',
              maxWidth: '860px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            {/* Floating Tag */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.65rem',
              backgroundColor: 'rgba(168, 85, 247, 0.1)',
              border: '1px solid rgba(192, 132, 252, 0.28)',
              padding: '0.45rem 1.25rem',
              borderRadius: '9999px',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: '#e9d5ff',
              boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
              marginLeft: 'auto',
              marginRight: 'auto',
            }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#a855f7', boxShadow: '0 0 10px #a855f7', animation: 'pulse 2s infinite' }}></span>
              {t('newCourseLive')}
            </div>

            {/* Main Heading */}
            <h1 style={{
              width: '100%',
              textAlign: 'center',
              fontSize: 'clamp(2.1rem, 6.2vw, 4.75rem)',
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: '-0.025em',
              color: '#ffffff',
              textShadow: '0 10px 30px rgba(0,0,0,0.5)',
              marginTop: '1.35rem',
            }}>
              <div style={{ display: 'block', marginBottom: '0.2rem' }}>
                {line1Words.map((word, i) => (
                  <span key={`l1-${i}`} className="hero-word" style={{ display: 'inline-block', animationDelay: `${0.08 + i * 0.04}s`, marginRight: '0.25em' }}>{word}</span>
                ))}
              </div>
              <div style={{ display: 'block' }}>
                {line2Words.map((word, i) => (
                  <span key={`l2-${i}`} className="hero-word" style={{
                    display: 'inline-block',
                    animationDelay: `${0.22 + i * 0.04}s`,
                    marginRight: '0.25em',
                    background: 'linear-gradient(135deg, #ffffff 0%, #d8b4fe 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}>
                    {word}
                  </span>
                ))}
              </div>
            </h1>

            {/* Subtitle */}
            <p style={{
              color: '#cbd5e1',
              maxWidth: '40rem',
              textAlign: 'center',
              fontSize: 'clamp(0.98rem, 2vw, 1.18rem)',
              lineHeight: 1.6,
              fontWeight: 400,
              marginTop: '1.1rem',
              marginBottom: '1.75rem',
              marginLeft: 'auto',
              marginRight: 'auto',
            }}>
              {t('heroSubtitle')}
            </p>

            {/* Primary & Secondary CTAs */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', alignItems: 'center', width: '100%' }}>
              <button
                type="button"
                onClick={() => scrollToSection('course')}
                className="btn-primary btn-glow"
                style={{ padding: '0.9rem 2rem', borderRadius: '14px', border: 'none', cursor: 'pointer', fontSize: '0.98rem' }}
              >
                <span>🚀</span> Explore Courses
                <span className="btn-shine"></span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('video')}
                style={{
                  padding: '0.9rem 1.65rem',
                  borderRadius: '14px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#f1f5f9',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ▶ Watch Preview
              </button>
            </div>

            {/* Proof Metrics Strip */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: '10px 22px',
              marginTop: '2rem',
              padding: '10px 20px',
              borderRadius: '9999px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              fontSize: '0.84rem',
              fontWeight: 600,
              color: '#cbd5e1',
            }}>
              <span>🔥 1 Billion+ Views</span>
              <span>👥 500K+ Community</span>
              <span>🤝 150+ Brand Collaborations</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
