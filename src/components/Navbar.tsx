'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { LogIn, UserPlus, ChevronRight } from 'lucide-react';

export const Navbar = () => {
  const { t, lang, toggleLang } = useLanguage();
  const { user } = useAuth();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState('#home');

  const navLinks = [
    { href: '#home', label: t('footerHome') },
    { href: '#about', label: t('footerAbout') },
    { href: '#video', label: 'Video' },
    { href: '#course', label: t('footerCourse') },
    { href: '#brands', label: t('footerBrands') },
    { href: '#faq', label: t('footerFaq') },
  ];

  useEffect(() => {
    let ticking = false;
    let maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const updateBounds = () => {
      maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    };

    const handleScroll = () => {
      const scrollY = window.scrollY;
      setScrolled(prev => {
        if (scrollY > 50 && !prev) return true;
        if (scrollY <= 50 && prev) return false;
        return prev;
      });

      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }

      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(handleScroll);
        ticking = true;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', updateBounds, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateBounds) : null;
    ro?.observe(document.documentElement);
    handleScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateBounds);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    const sections = ['home', 'about', 'video', 'course', 'brands', 'faq'];
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(`#${entry.target.id}`);
          }
        });
      },
      { rootMargin: '-20% 0px -50% 0px', threshold: 0 }
    );

    sections.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobileMenuOpen]);

  const closeMenu = () => setMobileMenuOpen(false);

  const scrollTo = (href: string) => {
    const id = href.replace('#', '');
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <>
      {/* Scroll Progress Bar */}
      <div ref={progressBarRef} className="scroll-progress-bar" style={{ transform: 'scaleX(0)' }} />

      <nav className="sg-navbar-outer">
        <div className={`sg-navbar-pill${scrolled ? ' is-scrolled' : ''}`}>
          {/* Brand Logo */}
          <Link href="/" onClick={closeMenu} className="sg-brand-link">
            <span className="sg-brand-avatar">
              <picture style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '80%', height: '80%' }}>
                <source media="(max-width: 768px)" srcSet="/logo-mobile.webp" />
                <img src="/logo.webp" alt="Sushant Ghadge Logo" width={32} height={32} decoding="async" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              </picture>
            </span>
            <span className="sg-brand-name">Sushant Ghadge</span>
          </Link>

          {/* Desktop Navigation Links */}
          <div className="sg-desktop-links">
            {navLinks.map((link) => {
              const isActive = pathname === '/' && activeSection === link.href;
              return (
                <a
                  key={link.href}
                  href={pathname === '/' ? link.href : `/${link.href}`}
                  onClick={(e) => {
                    if (pathname === '/') {
                      e.preventDefault();
                      scrollTo(link.href);
                    }
                  }}
                  className={`sg-nav-link${isActive ? ' is-active' : ''}`}
                >
                  {link.label}
                </a>
              );
            })}
          </div>

          {/* Desktop Right Actions + Creative Login & Register Panel */}
          <div className="sg-desktop-actions">
            {/* Language Pill */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Toggle language"
              className="sg-lang-pill"
            >
              <span className={`sg-lang-item${lang === 'mr' ? ' is-active' : ''}`}>मरा</span>
              <span className={`sg-lang-item${lang === 'en' ? ' is-active' : ''}`}>ENG</span>
            </button>

            {/* Join Course CTA */}
            <a
              href={pathname === '/' ? '#course' : '/#course'}
              onClick={(e) => {
                if (pathname === '/') {
                  e.preventDefault();
                  scrollTo('#course');
                }
              }}
              className="sg-join-btn"
            >
              {t('joinCourse')}
            </a>

            {/* Login & Register Capsule Panel or Authenticated User Pill */}
            {user ? (
              <Link href="/dashboard" className="sg-user-pill">
                <span style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '11px',
                  fontWeight: 800,
                  color: '#fff',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}>
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    user.name.charAt(0).toUpperCase()
                  )}
                </span>
                <span>Dashboard</span>
              </Link>
            ) : (
              <div className="sg-auth-panel">
                <Link href="/register" className="sg-auth-register">
                  <UserPlus style={{ width: 14, height: 14, opacity: 0.85 }} />
                  <span>Register</span>
                </Link>
                <Link href="/login" className="sg-auth-login">
                  <LogIn style={{ width: 14, height: 14 }} />
                  <span>Login</span>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Right Actions (Strictly Android-Friendly with Visible Beautified Login Button) */}
          <div className="sg-mobile-actions">
            {user ? (
              <Link href="/dashboard" aria-label="Dashboard" className="sg-mobile-avatar-btn" onClick={closeMenu}>
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  user.name.charAt(0).toUpperCase()
                )}
              </Link>
            ) : (
              <Link href="/login" onClick={closeMenu} className="sg-mobile-login-btn">
                <LogIn style={{ width: 13, height: 13, flexShrink: 0 }} />
                <span>Login</span>
              </Link>
            )}

            <button
              type="button"
              onClick={toggleLang}
              aria-label="Toggle language"
              className="sg-mobile-lang"
            >
              <span className={`sg-lang-item${lang === 'mr' ? ' is-active' : ''}`}>मरा</span>
              <span className={`sg-lang-item${lang === 'en' ? ' is-active' : ''}`}>ENG</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="sg-mobile-menu-btn"
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
            >
              <span style={{ display: 'block', width: '16px', height: '2px', backgroundColor: '#fff', borderRadius: '2px', transition: 'all 0.25s', transform: mobileMenuOpen ? 'translateY(6.5px) rotate(45deg)' : 'none' }} />
              <span style={{ display: 'block', width: '16px', height: '2px', backgroundColor: '#fff', borderRadius: '2px', transition: 'all 0.25s', opacity: mobileMenuOpen ? 0 : 1 }} />
              <span style={{ display: 'block', width: '16px', height: '2px', backgroundColor: '#fff', borderRadius: '2px', transition: 'all 0.25s', transform: mobileMenuOpen ? 'translateY(-6.5px) rotate(-45deg)' : 'none' }} />
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile Drawer Overlay (Android-style touch cards + Login/Register panel) */}
      <div
        className="sg-mobile-drawer"
        style={{
          opacity: mobileMenuOpen ? 1 : 0,
          visibility: mobileMenuOpen ? 'visible' : 'hidden',
          pointerEvents: mobileMenuOpen ? 'auto' : 'none',
        }}
      >
        <div className="sg-mobile-drawer-links">
          {navLinks.map((link) => {
            const isActive = pathname === '/' && activeSection === link.href;
            return (
              <a
                key={link.href}
                href={pathname === '/' ? link.href : `/${link.href}`}
                onClick={(e) => {
                  if (pathname === '/') {
                    e.preventDefault();
                    scrollTo(link.href);
                  }
                  closeMenu();
                }}
                className={`sg-mobile-drawer-link${isActive ? ' is-active' : ''}`}
              >
                <span>{link.label}</span>
                <ChevronRight style={{ width: 18, height: 18, opacity: isActive ? 1 : 0.45, color: isActive ? '#c084fc' : '#94a3b8' }} />
              </a>
            );
          })}
        </div>

        <div className="sg-mobile-drawer-footer">
          {user ? (
            <Link
              href="/dashboard"
              onClick={closeMenu}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                minHeight: '48px',
                fontSize: '1rem',
                fontWeight: 800,
                color: '#ffffff',
                textDecoration: 'none',
                background: 'rgba(168, 85, 247, 0.16)',
                border: '1px solid rgba(192, 132, 252, 0.4)',
                padding: '12px 20px',
                borderRadius: '16px',
                width: '100%',
              }}
            >
              Dashboard
            </Link>
          ) : (
            <div className="sg-mobile-auth-grid">
              <Link
                href="/login"
                onClick={closeMenu}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  minHeight: '48px',
                  fontSize: '0.96rem',
                  fontWeight: 800,
                  color: '#fff',
                  textDecoration: 'none',
                  background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)',
                  border: '1px solid rgba(255,255,255,0.22)',
                  borderRadius: '16px',
                  boxShadow: '0 6px 20px rgba(168, 85, 247, 0.35)',
                }}
              >
                <LogIn style={{ width: 16, height: 16 }} />
                <span>Login</span>
              </Link>
              <Link
                href="/register"
                onClick={closeMenu}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  minHeight: '48px',
                  fontSize: '0.96rem',
                  fontWeight: 700,
                  color: '#f1f5f9',
                  textDecoration: 'none',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.16)',
                  borderRadius: '16px',
                }}
              >
                <UserPlus style={{ width: 16, height: 16 }} />
                <span>Register</span>
              </Link>
            </div>
          )}

          <a
            href={pathname === '/' ? '#course' : '/#course'}
            onClick={(e) => {
              if (pathname === '/') {
                e.preventDefault();
                closeMenu();
                setTimeout(() => scrollTo('#course'), 300);
              } else {
                closeMenu();
              }
            }}
            style={{
              background: '#ffffff',
              color: '#090b12',
              minHeight: '50px',
              padding: '13px 20px',
              borderRadius: '16px',
              fontSize: '1rem',
              fontWeight: 800,
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              boxShadow: '0 8px 25px rgba(255, 255, 255, 0.14)',
            }}
          >
            {t('joinCourse')}
          </a>
        </div>
      </div>
    </>
  );
};
