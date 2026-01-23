import React from 'react';

type HeroStat = {
  label: string;
  value: string | number | null;
  loading?: boolean;
};

type ContentHeroProps = {
  heroStats: HeroStat[];
  renderHeroStatValue: (value: HeroStat['value'], loading?: boolean) => React.ReactNode;
};

export default function ContentHero({
  heroStats,
  renderHeroStatValue,
}: ContentHeroProps): JSX.Element {
  return (
    <div className="content-hero">
      <div className="content-hero__copy">
        <p className="page-hero__eyebrow">AudioServer sources</p>
        <h1 className="page-hero__title">Content</h1>
        <p className="page-hero__subtitle">
          A consolidated view of AudioServer content: built-in Loxone services, external bridges, and alerts for your installation.
        </p>
      </div>
      <ul className="content-hero__stats">
        {heroStats.map((stat) => (
          <li key={stat.label}>
            <span className="content-hero__stat-label">{stat.label}</span>
            <span className="content-hero__stat-value">
              {renderHeroStatValue(stat.value, stat.loading)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
