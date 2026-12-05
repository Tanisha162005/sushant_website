'use client';
import { useEffect, useRef } from 'react';

interface StarParticle {
  xRatio: number;
  yRatio: number;
  radius: number;
  vx: number;
  vy: number;
  alpha: number;
}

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

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resizeCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    // Lightweight 2D starfield instead of full WebGL/Three.js scene
    const count = 72;
    const particles: StarParticle[] = Array.from({ length: count }, () => ({
      xRatio: Math.random(),
      yRatio: Math.random(),
      radius: 0.7 + Math.random() * 1.1,
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00014,
      alpha: 0.35 + Math.random() * 0.5,
    }));

    let isVisible = true;
    let observer: IntersectionObserver | null = null;
    const homeEl = document.getElementById('home');
    if (homeEl && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.target.id === 'home') {
              isVisible = entry.isIntersecting;
            }
          }
        },
        { rootMargin: '150px' }
      );
      observer.observe(homeEl);
    }

    let animationId = 0;
    let lastTime = 0;
    const frameInterval = 1000 / 30; // Cap at 30fps to save CPU/GPU

    const drawFrame = (now: number) => {
      animationId = requestAnimationFrame(drawFrame);
      if (!isVisible || document.hidden) return;
      if (now - lastTime < frameInterval) return;
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.xRatio = (p.xRatio + p.vx + 1) % 1;
        p.yRatio = (p.yRatio + p.vy + 1) % 1;

        ctx.fillStyle = `rgba(156, 163, 175, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.xRatio * width, p.yRatio * height, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    animationId = requestAnimationFrame(drawFrame);
    window.addEventListener('resize', resizeCanvas, { passive: true });

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      cancelAnimationFrame(animationId);
      observer?.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} id="bg-canvas" className="fixed top-0 left-0 z-0 pointer-events-none" />;
};
