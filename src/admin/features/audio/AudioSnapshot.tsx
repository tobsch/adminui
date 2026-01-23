import React from 'react';
import { formatBitrate, formatBytes, formatSeconds } from '../../utils/format';
import SnapshotChips from './SnapshotChips';

type StreamTotals = {
  streams: number;
  subscribers: number;
  bufferedBytes: number;
  maxBufferedBytes: number;
  throughputBps: number;
  inputProviders: Set<string>;
  outputTargets: Set<string>;
  protocols: Set<string>;
  activeProfileCounts: Map<string, number>;
  httpOutputs: number;
  losslessPaths: number;
  prebufferBytes: number;
  sendspinBufferedBytes: number;
  sendspinBufferCapacity: number;
  sendspinLeadDriftSum: number;
  sendspinLeadCount: number;
  resampledZones: number;
  downmixZones: number;
  upmixZones: number;
  losslessInputs: number;
  lossyInputs: number;
  lossyOutputs: number;
  engineRestarts: number;
  subscriberDrops: number;
  backpressureDrops: number;
  backpressureRecent: number;
  oldestSessionMs: number | null;
  staleSessions: number;
};

type AudioSnapshotProps = {
  activeCount: number;
  streamTotals: StreamTotals;
};

export default function AudioSnapshot({ activeCount, streamTotals }: AudioSnapshotProps): JSX.Element {
  return (
    <div className="audio-snapshot">
      <div className="audio-snapshot__section">
        <div className="audio-snapshot__section-head">Routing</div>
        <div className="audio-snapshot__grid">
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Active sessions</span>
            <span className="audio-snapshot__value">{activeCount}</span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Streams</span>
            <span className="audio-snapshot__value">{streamTotals.streams}</span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Inputs</span>
            <SnapshotChips items={Array.from(streamTotals.inputProviders.values())} />
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Outputs</span>
            <SnapshotChips items={Array.from(streamTotals.outputTargets.values())} />
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Protocols</span>
            <SnapshotChips items={Array.from(streamTotals.protocols.values())} />
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Profiles</span>
            <SnapshotChips
              items={Array.from(streamTotals.activeProfileCounts.entries()).map(
                ([profile, count]) => `${profile} ${count}`,
              )}
            />
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">HTTP outputs</span>
            <span className="audio-snapshot__value">
              {streamTotals.httpOutputs ? `${streamTotals.httpOutputs}` : '—'}
            </span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Lossless paths</span>
            <span className="audio-snapshot__value">
              {streamTotals.losslessPaths ? `${streamTotals.losslessPaths}` : '0'}
            </span>
          </div>
        </div>
      </div>
      <div className="audio-snapshot__section">
        <div className="audio-snapshot__section-head">Performance</div>
        <div className="audio-snapshot__grid">
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Buffered</span>
            <span className="audio-snapshot__value">
              {formatBytes(streamTotals.bufferedBytes) ?? '—'}
              {streamTotals.maxBufferedBytes > 0 ? (
                <span className="audio-snapshot__value-muted">
                  {' '}
                  · peak {formatBytes(streamTotals.maxBufferedBytes)}
                </span>
              ) : null}
            </span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Subscribers</span>
            <span className="audio-snapshot__value">{streamTotals.subscribers}</span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Throughput</span>
            <span className="audio-snapshot__value">
              {formatBitrate(streamTotals.throughputBps) ?? '—'}
            </span>
          </div>
          <div
            className={`audio-snapshot__item${streamTotals.resampledZones ? ' audio-snapshot__item--warn' : ''}`}
          >
            <span className="audio-snapshot__label">Resampling</span>
            <span className="audio-snapshot__value">
              {streamTotals.resampledZones ? `${streamTotals.resampledZones} zones` : 'None'}
            </span>
          </div>
          <div
            className={`audio-snapshot__item${streamTotals.downmixZones || streamTotals.upmixZones ? ' audio-snapshot__item--warn' : ''}`}
          >
            <span className="audio-snapshot__label">Channel mix</span>
            <span className="audio-snapshot__value">
              {streamTotals.downmixZones || streamTotals.upmixZones
                ? `${streamTotals.downmixZones} downmix · ${streamTotals.upmixZones} upmix`
                : 'None'}
            </span>
          </div>
          <div className={`audio-snapshot__item${streamTotals.lossyInputs ? ' audio-snapshot__item--warn' : ''}`}>
            <span className="audio-snapshot__label">Input quality</span>
            <span className="audio-snapshot__value">
              {streamTotals.losslessInputs || streamTotals.lossyInputs
                ? `${streamTotals.losslessInputs} lossless · ${streamTotals.lossyInputs} lossy`
                : '—'}
            </span>
          </div>
          <div
            className={`audio-snapshot__item${streamTotals.lossyOutputs ? ' audio-snapshot__item--warn' : ''}`}
          >
            <span className="audio-snapshot__label">Lossy outputs</span>
            <span className="audio-snapshot__value">
              {streamTotals.lossyOutputs ? `${streamTotals.lossyOutputs}` : '0'}
            </span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Prebuffer</span>
            <span className="audio-snapshot__value">
              {formatBytes(streamTotals.prebufferBytes) ?? '—'}
            </span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Sendspin buffer</span>
            <span className="audio-snapshot__value">
              {formatBytes(streamTotals.sendspinBufferedBytes) ?? '—'}
              {streamTotals.sendspinBufferCapacity > 0 ? (
                <span className="audio-snapshot__value-muted">
                  {' '}
                  · {Math.min(
                    100,
                    (streamTotals.sendspinBufferedBytes / streamTotals.sendspinBufferCapacity) * 100,
                  ).toFixed(0)}
                  %
                </span>
              ) : null}
            </span>
          </div>
          <div
            className={`audio-snapshot__item${
              streamTotals.sendspinLeadCount &&
              Math.abs(streamTotals.sendspinLeadDriftSum / streamTotals.sendspinLeadCount) > 5
                ? ' audio-snapshot__item--warn'
                : ''
            }`}
          >
            <span className="audio-snapshot__label">Sendspin lead drift</span>
            <span className="audio-snapshot__value">
              {streamTotals.sendspinLeadCount
                ? `${(streamTotals.sendspinLeadDriftSum / streamTotals.sendspinLeadCount).toFixed(1)} ms drift`
                : '—'}
            </span>
          </div>
          <div className={`audio-snapshot__item${streamTotals.engineRestarts ? ' audio-snapshot__item--warn' : ''}`}>
            <span className="audio-snapshot__label">Engine restarts</span>
            <span className="audio-snapshot__value">{streamTotals.engineRestarts ? `${streamTotals.engineRestarts}` : '0'}</span>
          </div>
          <div className={`audio-snapshot__item${streamTotals.subscriberDrops ? ' audio-snapshot__item--warn' : ''}`}>
            <span className="audio-snapshot__label">Subscriber drops</span>
            <span className="audio-snapshot__value">{streamTotals.subscriberDrops ? `${streamTotals.subscriberDrops}` : '0'}</span>
          </div>
          <div
            className={`audio-snapshot__item${streamTotals.backpressureDrops || streamTotals.backpressureRecent ? ' audio-snapshot__item--warn' : ''}`}
          >
            <span className="audio-snapshot__label">Backpressure</span>
            <span className="audio-snapshot__value">
              {streamTotals.backpressureDrops ? `${streamTotals.backpressureDrops} drops` : '0 drops'}
              {streamTotals.backpressureRecent > 0 ? (
                <span className="audio-snapshot__value-muted">
                  {' '}
                  · {streamTotals.backpressureRecent} last 5m
                </span>
              ) : null}
            </span>
          </div>
          <div className="audio-snapshot__item">
            <span className="audio-snapshot__label">Oldest session</span>
            <span className="audio-snapshot__value">
              {streamTotals.oldestSessionMs ? formatSeconds(streamTotals.oldestSessionMs / 1000) ?? '—' : '—'}
            </span>
          </div>
          <div className={`audio-snapshot__item${streamTotals.staleSessions ? ' audio-snapshot__item--warn' : ''}`}>
            <span className="audio-snapshot__label">Stale sessions</span>
            <span className="audio-snapshot__value">{streamTotals.staleSessions ? `${streamTotals.staleSessions}` : '0'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
