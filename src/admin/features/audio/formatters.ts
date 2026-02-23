import type { ZonePlaybackState } from '../../services/zonesApi';
import {
  formatAgeMs,
  formatBitrate,
  formatBytes,
  formatSampleRate,
  formatSeconds,
} from '../../utils/format';

export type FormatTechParts = {
  input?: string;
  output?: string;
  session?: string;
  streams?: string;
  quality?: string;
  notes?: string[];
  throughput?: string;
  streamDetails?: string[];
  http?: string;
  backpressure?: string;
  backpressureDrops?: number;
  backpressureRecent?: number;
  clientFormat?: string;
  streamTotal?: string;
  protocol?: string | null;
  subscribers?: number;
  sendspinLead?: string;
  sendspinBuffer?: string;
  sendspinBackpressure?: string;
  sendspinLastDrop?: string;
  engineStatus?: string;
  lastEngineEvent?: string;
  resampler?: string;
};

export function formatBackend(backend: string | null | undefined): string {
  const normalized = (backend ?? '').toLowerCase();
  if (normalized === 'unknown' || normalized === 'uknown' || normalized === '') {
    return 'Temporary sync group';
  }
  return backend ?? 'Temporary sync group';
}

export function formatTech(tech: ZonePlaybackState['tech']): FormatTechParts | null {
  if (!tech) return null;
  const round1 = (value: number): number => Math.round(value * 10) / 10;
  const inputParts: string[] = [];
  const outputParts: string[] = [];
  const notes: string[] = [];
  const providerLabel = tech.inputProvider ? tech.inputProvider : null;
  const inputFormat = (tech.input?.format ?? '').toLowerCase();
  const outputProfile = (tech.output?.profiles?.[0] ?? '').toLowerCase();
  const isLosslessFormat = (fmt?: string | null): boolean => {
    if (!fmt) return false;
    return /(flac|pcm|s\d{2}le|wav|alac)/.test(fmt.toLowerCase());
  };
  const isLossyFormat = (fmt?: string | null): boolean => {
    if (!fmt) return false;
    return /(mp3|aac|m4a|ogg|opus)/.test(fmt.toLowerCase());
  };
  const inputLossless = isLosslessFormat(inputFormat) ? true : isLossyFormat(inputFormat) ? false : undefined;
  const outputLossless = outputProfile === 'pcm' || outputProfile === 'flac';
  if (tech.input) {
    if (tech.input.format) inputParts.push(tech.input.format.toUpperCase());
    const sr = formatSampleRate(tech.input.sampleRate);
    if (sr) inputParts.push(sr);
    if (tech.input.channels) inputParts.push(`${tech.input.channels}ch`);
  }
  if (tech.output) {
    if (tech.output.profiles?.length) outputParts.push((tech.output.profiles[0] ?? '').toUpperCase());
    if (tech.output.bitrate) outputParts.push(tech.output.bitrate.toUpperCase());
    const outSr = formatSampleRate(tech.output.sampleRate);
    if (outSr) outputParts.push(outSr);
    if (tech.output.channels) outputParts.push(`${tech.output.channels}ch`);
    if (tech.output.pcmBitDepth && (tech.output.profiles?.[0] ?? '').toLowerCase() === 'pcm') {
      outputParts.push(`${tech.output.pcmBitDepth}-bit`);
    }
  }
  const target =
    tech.outputTarget ||
    (tech.outputs && tech.outputs.length ? tech.outputs[0] : null) ||
    (tech.transports && tech.transports.length ? tech.transports[0] : null);
  const inputLabel = [providerLabel, ...inputParts].filter(Boolean).join(' • ');
  const outputLabel = [target, ...outputParts].filter(Boolean).join(' • ');
  const outputLossy =
    outputProfile === '' ||
    outputProfile === 'mp3' ||
    outputProfile === 'aac' ||
    outputProfile === 'ogg' ||
    outputProfile === 'opus';
  const isResampled =
    tech.input?.sampleRate &&
    tech.output?.sampleRate &&
    tech.input.sampleRate !== tech.output.sampleRate;
  const quality =
    inputLossless === false || outputLossy
      ? outputProfile
        ? `Lossy (${outputProfile.toUpperCase()})`
        : 'Lossy'
      : outputLossless
        ? isResampled
          ? 'Lossless (resampled)'
          : 'Bit-perfect'
        : 'Lossy';
  if (inputLossless === false && inputFormat) {
    notes.push(`Source is lossy (${inputFormat.toUpperCase()})`);
  }
  if (inputLossless && outputLossy && outputProfile) {
    notes.push(`Transcoding to lossy output (${outputProfile.toUpperCase()})`);
  }
  if (tech.input?.sampleRate && tech.output?.sampleRate && tech.input.sampleRate !== tech.output.sampleRate) {
    const inSr = formatSampleRate(tech.input.sampleRate);
    const outSr = formatSampleRate(tech.output.sampleRate);
    notes.push(`Resampled ${inSr ?? tech.input.sampleRate} → ${outSr ?? tech.output.sampleRate}`);
  }
  if (tech.input?.channels && tech.output?.channels && tech.input.channels !== tech.output.channels) {
    notes.push(
      tech.output.channels < tech.input.channels
        ? `Downmix ${tech.input.channels}ch → ${tech.output.channels}ch`
        : `Upmix ${tech.input.channels}ch → ${tech.output.channels}ch`,
    );
  }
  const resampler = tech.output?.resampler
    ? `${tech.output.resampler.toUpperCase()}${
        tech.output.resamplePrecision ? ` • prec ${tech.output.resamplePrecision}` : ''
      }${tech.output.resampleCutoff ? ` • cutoff ${tech.output.resampleCutoff}` : ''}`
    : undefined;
  const sessionParts: string[] = [];
  if (tech.session?.state) {
    sessionParts.push(tech.session.state);
  }
  const elapsed = formatSeconds(tech.session?.elapsed);
  const duration = formatSeconds(tech.session?.duration);
  if (elapsed || duration) {
    sessionParts.push(`${elapsed ?? '--:--'} / ${duration ?? '--:--'}`);
  }
  const streams: string[] = [];
  if (tech.streams?.mp3) streams.push('MP3 stream');
  if (tech.streams?.pcm) streams.push('PCM stream');
  const primaryStat = tech.streamStats?.[0];
  const throughput = formatBitrate(primaryStat?.bps);
  const totalBps =
    tech.streamStats?.reduce((sum, stat) => (Number.isFinite(stat.bps ?? NaN) ? sum + (stat.bps ?? 0) : sum), 0) ??
    0;
  const streamTotalRaw = formatBitrate(totalBps);
  const streamTotal = streamTotalRaw && streamTotalRaw !== throughput ? streamTotalRaw : undefined;
  const streamDetails =
    tech.streamStats
      ?.map((stat) => {
        const rate = formatBitrate(stat.bps);
        const bufKb =
          typeof stat.bufferedBytes === 'number'
            ? `${Math.round((stat.bufferedBytes / 1024) * 10) / 10} KB`
            : null;
        const subCount = typeof stat.subscribers === 'number' ? stat.subscribers : 1;
        const subs = ` • ${subCount} sub${subCount === 1 ? '' : 's'}`;
        const total = formatBytes(stat.totalBytes);
        const rawUpdated = Number.isFinite(stat.lastUpdated ?? NaN) ? Number(stat.lastUpdated) : null;
        const updatedTs =
          rawUpdated == null ? null : rawUpdated < 1_000_000_000_000 ? rawUpdated * 1000 : rawUpdated;
        const age = updatedTs != null ? formatAgeMs(updatedTs) : null;
        const ageLabel = age && updatedTs != null && Date.now() - updatedTs >= 5000 ? ` • ${age} ago` : '';
        const drops = stat.subscriberDrops ? ` • ${stat.subscriberDrops} drops` : '';
        const restarts = stat.restarts ? ` • ${stat.restarts} restarts` : '';
        const lastDropAge = formatAgeMs(stat.lastSubscriberDropAt);
        const lastDropLabel = lastDropAge ? ` • last drop ${lastDropAge} ago` : '';
        if (!rate && !bufKb && !total) return null;
        return `${stat.profile.toUpperCase()}: ${rate ?? '—'}${bufKb ? ` (${bufKb} buffer)` : ''}${total ? ` • ${total}` : ''}${subs}${ageLabel}${drops}${restarts}${lastDropLabel}`;
      })
      .filter(Boolean) ?? undefined;
  const httpBits: string[] = [];
  if (tech.output?.httpProfile) httpBits.push(`HTTP ${tech.output.httpProfile}`);
  if (tech.output?.httpIcyEnabled) httpBits.push('ICY on');
  if (tech.output?.httpIcyName) httpBits.push(`Name ${tech.output.httpIcyName}`);
  if (tech.output?.prebufferBytes) {
    const kb = Math.round((tech.output.prebufferBytes / 1024) * 10) / 10;
    httpBits.push(`Prebuffer ${kb} KB`);
  }
  if (tech.output?.httpFallbackSeconds) httpBits.push(`Fallback ${tech.output.httpFallbackSeconds}s`);
  if (tech.backpressure) {
    const hasBackpressureIssue = (tech.backpressure.drops ?? 0) > 0 || (tech.backpressure.recentDrops ?? 0) > 0;
    if (hasBackpressureIssue) {
      const dropInfo = `${tech.backpressure.drops} drops`;
      const lastBuf =
        tech.backpressure.lastBytes > 0
          ? `${round1(tech.backpressure.lastBytes / 1024)} KB buffered`
          : null;
      notes.push(`Backpressure ${dropInfo}${lastBuf ? ` (last ${lastBuf})` : ''}`);
    }
  }
  if ((primaryStat?.bufferedBytes ?? 0) >= 512 * 1024) {
    const kb = round1((primaryStat?.bufferedBytes ?? 0) / 1024);
    notes.push(`Buffer ~${kb} KB`);
  }
  const clientFormat = tech.sendspin
    ? `${tech.sendspin.codec.toUpperCase()} ${formatSampleRate(tech.sendspin.sampleRate) ?? tech.sendspin.sampleRate} • ${tech.sendspin.channels}ch${tech.sendspin.bitDepth ? ` • ${tech.sendspin.bitDepth}-bit` : ''}${
        tech.sendspin.bufferCapacity ? ` • buffer ${formatBytes(tech.sendspin.bufferCapacity) ?? `${tech.sendspin.bufferCapacity} bytes`}` : ''
      }`
    : undefined;
  let sendspinLead: string | undefined;
  let sendspinBuffer: string | undefined;
  if (tech.sendspin?.leadUs != null) {
    const leadMs = round1(tech.sendspin.leadUs / 1000);
    const targetMs =
      tech.sendspin.targetLeadUs != null ? round1(tech.sendspin.targetLeadUs / 1000) : null;
    const driftMs = targetMs != null ? leadMs - targetMs : leadMs;
    sendspinLead = targetMs != null ? `${leadMs} ms (target ${targetMs} ms, drift ${driftMs >= 0 ? '+' : ''}${round1(driftMs)} ms)` : `${leadMs} ms`;
    if (tech.sendspin.bufferedBytes) {
      const kb = round1(tech.sendspin.bufferedBytes / 1024);
      const cap = tech.sendspin.bufferCapacity || tech.sendspin.bufferCapacity === 0 ? tech.sendspin.bufferCapacity : null;
      const util = cap && cap > 0 ? ` • ${(Math.min(100, (tech.sendspin.bufferedBytes / cap) * 100)).toFixed(0)}%` : '';
      sendspinBuffer = `Client buffer ~${kb} KB${util}`;
    }
  }
  let sendspinBackpressure: string | undefined;
  let sendspinLastDrop: string | undefined;
  if (tech.backpressure?.lastDropTs) {
    const seconds = Math.max(0, Math.round((Date.now() - tech.backpressure.lastDropTs) / 1000));
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    sendspinLastDrop = `${mins}m ${secs.toString().padStart(2, '0')}s ago`;
  }
  if (tech.backpressure) {
    const hasBackpressureIssue = (tech.backpressure.drops ?? 0) > 0 || (tech.backpressure.recentDrops ?? 0) > 0;
    if (hasBackpressureIssue) {
      sendspinBackpressure = `${tech.backpressure.drops} drops · last ${round1((tech.backpressure.lastBytes ?? 0) / 1024)} KB buffered`;
    }
  }
  const engineRestarts =
    tech.streamStats?.reduce((sum, stat) => sum + (stat.restarts ?? 0), 0) ?? 0;
  const subscriberDrops =
    tech.streamStats?.reduce((sum, stat) => sum + (stat.subscriberDrops ?? 0), 0) ?? 0;
  const lastEngineEvent = tech.streamStats?.reduce(
    (latest: { at: number; label: string } | null, stat) => {
      const candidates: Array<{ at?: number | null; label: string }> = [
        { at: stat.lastExitAt, label: `Exit ${stat.lastExitCode ?? ''}`.trim() },
        { at: stat.lastErrorAt, label: 'Error' },
        { at: stat.lastStderrAt, label: 'Stderr' },
        { at: stat.lastSubscriberDropAt, label: 'Drop' },
      ];
      candidates.forEach((candidate) => {
        if (!candidate.at) return;
        if (!latest || candidate.at > latest.at) {
          latest = { at: candidate.at, label: candidate.label };
        }
      });
      return latest;
    },
    null,
  );
  const lastEngineAge = lastEngineEvent ? formatAgeMs(lastEngineEvent.at) : null;
  const engineStatus = engineRestarts || subscriberDrops ? 'At risk' : undefined;
  return {
    input: inputLabel,
    output: outputLabel,
    session: sessionParts.join(' • '),
    streams: streams.join(' · '),
    quality,
    notes: notes.length ? notes : undefined,
    throughput,
    streamDetails,
    http: httpBits.join(' · '),
    backpressure: tech.backpressure ? `${tech.backpressure.drops} drops` : undefined,
    backpressureDrops: tech.backpressure?.drops,
    backpressureRecent: tech.backpressure?.recentDrops,
    clientFormat,
    streamTotal,
    protocol: tech.sendspin?.protocol ?? null,
    subscribers: (tech.streamStats || []).reduce((sum, stat) => {
      const subCount = typeof stat.subscribers === 'number' ? stat.subscribers : 1;
      return sum + subCount;
    }, 0),
    sendspinLead,
    sendspinBuffer,
    sendspinBackpressure,
    sendspinLastDrop,
    engineStatus,
    lastEngineEvent: lastEngineEvent ? `${lastEngineEvent.label}${lastEngineAge ? ` • ${lastEngineAge} ago` : ''}` : undefined,
    resampler,
  };
}

export function compactIoLabel(value?: string): string | null {
  if (!value) return null;
  return value.split(' • ')[0] ?? value;
}
