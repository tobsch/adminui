import React from 'react';

type HeroStat = {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'muted';
};

type AudioHeroProps = {
  stats: HeroStat[];
};

export default function AudioHero({ stats }: AudioHeroProps): JSX.Element {
  return (
    <header className="audio-hero panel">
      <div className="audio-hero__copy">
        <p className="audio-eyebrow">Audio manager & Stream Engine</p>
        <h1>Live sessions</h1>
        <p className="audio-subtitle">
          The Audio Manager owns per-zone sessions, stream URLs, and profile decisions. It hands playback to the Stream Engine,
          which runs per-profile ffmpeg pipelines, buffers audio, and fans out to subscribers (Sendspin, HTTP, AirPlay, DLNA).
          Track live signal flow per zone, see active profiles, and spot throughput or buffer pressure.
        </p>
      </div>
      <div className="audio-hero__stats">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className={`audio-hero__stat data-row${stat.tone === 'muted' ? ' is-muted' : ''}`}
          >
            <span className="data-row__label">{stat.label}</span>
            <span className="data-row__divider" aria-hidden="true" />
            <span className="data-row__value">{stat.value}</span>
            {stat.sub ? <span className="data-row__sub">{stat.sub}</span> : null}
          </div>
        ))}
      </div>
    </header>
  );
}
