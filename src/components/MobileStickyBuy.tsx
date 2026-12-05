'use client';
import { useState, useEffect, useRef } from 'react';

interface CourseData {
  id: string;
  title: string;
  description: string;
  price: number;
  originalPrice: number | null;
  imageUrl?: string | null;
  downloadUrl: string | null;
}

interface MobileStickyBuyProps {
  course: CourseData;
  isPurchased: boolean;
  isDownloading: boolean;
  isBuying: boolean;
  onBuyClick: () => void;
  onDownloadClick: () => void;
  purchaseCardRef: React.RefObject<HTMLDivElement | null>;
}

export const MobileStickyBuy = ({
  course,
  isPurchased,
  isDownloading,
  isBuying,
  onBuyClick,
  onDownloadClick,
  purchaseCardRef,
}: MobileStickyBuyProps) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!purchaseCardRef.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        // Show sticky CTA when purchase card is NOT visible
        setVisible(!entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(purchaseCardRef.current);
    return () => observer.disconnect();
  }, [purchaseCardRef]);

  // Hide when payment modal is open
  const shouldShow = visible && !isBuying;

  const handleGoToCourse = () => {
    const courseEl = document.getElementById('course');
    if (courseEl) {
      courseEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.location.hash = '#course';
    }
  };

  // Keep unused props typed cleanly without changing parent call site
  void course;
  void isPurchased;
  void isDownloading;
  void onBuyClick;
  void onDownloadClick;

  return (
    <div className={`mobile-sticky-buy ${shouldShow ? 'mobile-sticky-buy-visible' : ''}`}>
      <div className="mobile-sticky-buy-inner">
        <button
          type="button"
          onClick={handleGoToCourse}
          className="mobile-sticky-buy-btn"
        >
          🚀 Buy Now
        </button>
      </div>
    </div>
  );
};
