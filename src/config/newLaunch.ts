export interface NewLaunchConfig {
  enabled: boolean;
  courseId: string;
  startDate: string;
  endDate: string;
  delayMs: number;
  autoHideMs: number;
  frequencyHours: number;
  ctaHideDays: number;
  badgeText: string;
  offerLabel: string;
  benefitLine: string;
  highlights: string[];
}

export const NEW_LAUNCH_CONFIG: NewLaunchConfig = {
  enabled: true,
  courseId: '74393a1f-cf1c-480e-b3c4-41a5b3705e4b',
  startDate: '2026-12-05T00:00:00+05:30',
  endDate: '2026-12-12T23:59:59+05:30',
  delayMs: 2000,
  autoHideMs: 8000,
  frequencyHours: 24,
  ctaHideDays: 7,
  badgeText: 'NEW LAUNCH',
  offerLabel: 'Launch offer',
  benefitLine: 'Master the complete viral Reel creation system from scratch — no guesswork.',
  highlights: [
    '6 Video Lessons + Bonus Guidance',
    '100% Marathi · Step-by-Step',
    'Lifetime Access & Offline Downloads',
  ],
};

export function isNewLaunchActive(config: NewLaunchConfig = NEW_LAUNCH_CONFIG, now: Date = new Date()): boolean {
  if (!config.enabled || !config.courseId) return false;
  const start = new Date(config.startDate).getTime();
  const end = new Date(config.endDate).getTime();
  const current = now.getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return current >= start && current <= end;
}

export function formatOfferEndDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
