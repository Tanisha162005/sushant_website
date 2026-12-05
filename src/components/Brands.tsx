'use client';
import { useLanguage } from '@/context/LanguageContext';

export const Brands = () => {
  const { t } = useLanguage();

  const logosRow1 = [
    'CEAT_Tyres_Ltd.webp',
    'Disney+_Hotstar_Logo_2.webp',
    'HDFC_LIFE_idpZrhQAmu_0.webp',
    'ICC_Cricket_Logo_Alternative_2_2.webp',
    'Logo.png',
    'Reliance_Digital.svg.webp',
    'Zee_Marathi_Official_Logo.webp'
  ];

  const logosRow2 = [
    'Zomato_Logo.webp',
    'e2e6ec1b5058125b227993c6619b09.webp',
    'idaY33QoY7_1784705906035.svg',
    'images (1).png',
    'images.jpg',
    'images.png'
  ];

  const renderBrandCard = (logo: string, key: string) => (
    <div key={key} className="brand-card sg-brand-logo-card">
      <img
        src={`/brands/${logo}`}
        alt="Brand Logo"
        width={120}
        height={48}
        loading="lazy"
        decoding="async"
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </div>
  );

  return (
    <section className="brands-section" id="brands">
      <div className="brands-bg-glow brands-glow-1"></div>
      <div className="brands-bg-glow brands-glow-2"></div>

      <div className="container">
        <div className="section-header reveal">
          <span className="section-tag">Brands</span>
          <h2 className="section-title">{t('brandsTitle')}</h2>
          <p className="section-subtitle">{t('brandsSubtitle')}</p>
        </div>
      </div>

      <div className="marquee-container sg-marquee-row-gap">
        <div className="marquee-track marquee-right">
          {logosRow1.map((logo, i) => renderBrandCard(logo, `b1-${i}`))}
          {/* Duplicate for infinite effect */}
          {logosRow1.map((logo, i) => renderBrandCard(logo, `b1-dup-${i}`))}
        </div>
      </div>

      <div className="marquee-container">
        <div className="marquee-track marquee-left">
          {logosRow2.map((logo, i) => renderBrandCard(logo, `b2-${i}`))}
          {logosRow2.map((logo, i) => renderBrandCard(logo, `b2-dup-${i}`))}
        </div>
      </div>
    </section>
  );
};
