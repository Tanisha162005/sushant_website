'use client';
import { useEffect, useRef } from 'react';

export const FloatingElements = () => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSmallOrTouch = window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches;
    if (prefersReducedMotion || isSmallOrTouch) {
      container.style.display = 'none';
      return;
    }

    const items = Array.from(container.querySelectorAll<HTMLElement>('[data-speed]')).map((el) => ({
      el,
      speed: parseFloat(el.getAttribute('data-speed') || '0'),
      rotSpeed: parseFloat(el.getAttribute('data-rotate') || '0'),
    }));
    if (items.length === 0) return;

    let ticking = false;
    const handleScroll = () => {
      const scrollY = window.scrollY;
      for (let i = 0; i < items.length; i++) {
        const { el, speed, rotSpeed } = items[i];
        let transform = `translate3d(0, ${scrollY * speed}px, 0)`;
        if (rotSpeed !== 0) {
          transform += ` rotate(${scrollY * rotSpeed}deg)`;
        }
        el.style.transform = transform;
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
    handleScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div ref={containerRef} className="fixed inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 0 }}>
      {/* Glow Orb 1 - Top Left (radial-gradient avoids expensive CSS blur filter on fixed layer) */}
      <div
        className="glow-orb absolute rounded-full opacity-10"
        data-speed="0.15"
        style={{
          width: '400px', height: '400px',
          background: 'radial-gradient(circle, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.22) 35%, rgba(255,255,255,0) 70%)',
          top: '-10%', left: '-5%'
        }}
      />

      {/* Glow Orb 2 - Middle Right */}
      <div
        className="glow-orb absolute rounded-full opacity-5"
        data-speed="-0.2"
        style={{
          width: '500px', height: '500px',
          background: 'radial-gradient(circle, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.22) 35%, rgba(255,255,255,0) 70%)',
          top: '30%', right: '-10%'
        }}
      />

      {/* Floating Hollow Square */}
      <div 
        className="hidden md:block absolute opacity-20"
        data-speed="0.3"
        data-rotate="0.1"
        style={{
          width: '80px', height: '80px',
          border: '2px solid rgba(255, 255, 255, 0.4)',
          borderRadius: '16px',
          top: '20%', left: '3%'
        }}
      />

      {/* Floating Small Circle */}
      <div 
        className="hidden md:block absolute opacity-30"
        data-speed="-0.35"
        style={{
          width: '40px', height: '40px',
          border: '2px solid rgba(255, 255, 255, 0.5)',
          borderRadius: '50%',
          top: '50%', left: '92%'
        }}
      />

      {/* Floating Solid Pill */}
      <div 
        className="hidden md:block absolute opacity-10"
        data-speed="0.25"
        data-rotate="-0.05"
        style={{
          width: '120px', height: '40px',
          backgroundColor: 'rgba(255, 255, 255, 0.5)',
          borderRadius: '9999px',
          top: '75%', left: '3%',
          boxShadow: '0 0 20px rgba(255, 255, 255, 0.3)'
        }}
      />

      {/* Deep Background Star/Dot */}
      <div 
        className="absolute opacity-60"
        data-speed="0.1"
        style={{
          width: '8px', height: '8px',
          backgroundColor: '#fff',
          borderRadius: '50%',
          top: '10%', left: '85%',
          boxShadow: '0 0 10px #fff'
        }}
      />
      
      {/* Deep Background Star/Dot 2 */}
      <div 
        className="absolute opacity-40"
        data-speed="-0.15"
        style={{
          width: '6px', height: '6px',
          backgroundColor: '#fff',
          borderRadius: '50%',
          top: '85%', left: '10%',
          boxShadow: '0 0 10px #fff'
        }}
      />
    </div>
  );
};
