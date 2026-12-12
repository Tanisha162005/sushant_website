'use client';
import { useEffect, useRef } from 'react';

export const Background3D = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isMobile = window.innerWidth < 768;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || isMobile) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const particles = Array.from({ length: 64 }, () => ({
      xRatio: Math.random(),
      yRatio: Math.random(),
      radius: 0.7 + Math.random() * 1.1,
      alpha: 0.3 + Math.random() * 0.45,
    }));

    // Render crisp static starfield once & on resize (zero per-frame RAF GPU/CPU drain)
    const drawStars = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.fillStyle = `rgba(156, 163, 175, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.xRatio * width, p.yRatio * height, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawStars();
    window.addEventListener('resize', drawStars, { passive: true });
    return () => window.removeEventListener('resize', drawStars);
  }, []);

  return <canvas ref={canvasRef} id="bg-canvas" className="fixed top-0 left-0 z-0 pointer-events-none" />;
};
