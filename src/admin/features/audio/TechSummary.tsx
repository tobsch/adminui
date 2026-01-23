import React from 'react';
import type { FormatTechParts } from './formatters';

type TechSummaryProps = {
  techParts: FormatTechParts | null;
  protocol?: string | null;
};

export default function TechSummary({ techParts, protocol }: TechSummaryProps): JSX.Element | null {
  if (!techParts) return null;

  return (
    <div className="audio-tech audio-tech--compact">
      <div className="audio-tech__pills">
        {techParts.quality && (
          <span
            className={`audio-quality-badge ${
              techParts.quality.toLowerCase().includes('lossless') ||
              techParts.quality.toLowerCase().includes('bit-perfect')
                ? 'is-lossless'
                : 'is-lossy'
            }`}
          >
            {techParts.quality}
          </span>
        )}
        {protocol && <span className="audio-chip audio-chip--ghost">{protocol}</span>}
        {techParts.streamTotal && <span className="audio-chip audio-chip--ghost">{techParts.streamTotal}</span>}
        {techParts.throughput && <span className="audio-chip audio-chip--ghost">{techParts.throughput}</span>}
        {techParts.subscribers ? (
          <span className="audio-chip audio-chip--ghost">
            {techParts.subscribers} listener{techParts.subscribers === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>
      <div className="audio-tech__grid">
        {techParts.input && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Input</span>
            <span className="audio-tech-value">{techParts.input}</span>
          </div>
        )}
        {techParts.output && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Output</span>
            <span className="audio-tech-value">{techParts.output}</span>
          </div>
        )}
        {techParts.resampler && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Resampler</span>
            <span className="audio-tech-value">{techParts.resampler}</span>
          </div>
        )}
        {techParts.session && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Session</span>
            <span className="audio-tech-value">{techParts.session}</span>
          </div>
        )}
        {techParts.streams && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Streams</span>
            <span className="audio-tech-value">{techParts.streams}</span>
          </div>
        )}
        {techParts.throughput && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Throughput</span>
            <span className="audio-tech-value">{techParts.throughput}</span>
          </div>
        )}
        {techParts.streamDetails?.map((line, idx) => (
          <div key={`stream-detail-${idx}`} className="audio-tech__item">
            <span className="audio-tech-label">Profile</span>
            <span className="audio-tech-value">{line}</span>
          </div>
        ))}
        {techParts.clientFormat && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Client</span>
            <span className="audio-tech-value">{techParts.clientFormat}</span>
          </div>
        )}
        {techParts.http && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">HTTP</span>
            <span className="audio-tech-value">{techParts.http}</span>
          </div>
        )}
        {techParts.backpressureDrops && techParts.backpressureDrops > 0 && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Backpressure</span>
            <span className="audio-tech-value audio-badge warning">{techParts.backpressure}</span>
          </div>
        )}
        {techParts.backpressureRecent && techParts.backpressureRecent > 0 && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Last 5m</span>
            <span className="audio-tech-value audio-badge warning">{techParts.backpressureRecent} drops</span>
          </div>
        )}
        {techParts.sendspinLead && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Sendspin lead</span>
            <span className="audio-tech-value">{techParts.sendspinLead}</span>
          </div>
        )}
        {techParts.sendspinBuffer && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Sendspin buffer</span>
            <span className="audio-tech-value">{techParts.sendspinBuffer}</span>
          </div>
        )}
        {techParts.sendspinBackpressure && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Sendspin WS</span>
            <span className="audio-tech-value">{techParts.sendspinBackpressure}</span>
          </div>
        )}
        {techParts.sendspinLastDrop && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Last drop</span>
            <span className="audio-tech-value">{techParts.sendspinLastDrop}</span>
          </div>
        )}
        {techParts.engineStatus && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">Engine</span>
            <span className="audio-tech-value">{techParts.engineStatus}</span>
          </div>
        )}
        {techParts.lastEngineEvent && (
          <div className="audio-tech__item">
            <span className="audio-tech-label">FFmpeg</span>
            <span className="audio-tech-value">{techParts.lastEngineEvent}</span>
          </div>
        )}
      </div>
      {techParts.notes?.length ? (
        <div className="audio-tech__notes">
          {techParts.notes.map((note, idx) => (
            <span key={`note-${idx}`} className="audio-chip audio-chip--ghost">
              {note}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
