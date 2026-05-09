import { API_BASE } from '../config/apiConfig';
import { requestJson, requestOk } from './http';
import type {
  ZoneEqualizerConfig,
  ZoneInputConfig,
  ZonePowerManagerConfig,
  ZoneTransportConfig,
  ZoneStateConfig,
} from '@/domain/config/types';

export type ZoneUpdatePayload = {
  id: number;
  inputs?: ZoneInputConfig;
  transports?: ZoneTransportConfig[];
  state?: ZoneStateConfig;
  powerManager?: ZonePowerManagerConfig | null;
  equalizer?: ZoneEqualizerConfig | null;
};

export type ZonePlaybackState = {
  id: number;
  name: string;
  title?: string;
  artist?: string;
  album?: string;
  sourceName?: string;
  station?: string;
  state?: string;
  powerState?: 'on' | 'off';
  updatedAt?: string | number | null;
  tech?: {
    input?: {
      kind?: string | null;
      format?: string | null;
      sampleRate?: number | null;
      channels?: number | null;
    } | null;
    output?: {
      profiles?: string[];
      sampleRate?: number;
      channels?: number;
      bitrate?: string;
      pcmBitDepth?: number;
      resampler?: string;
      resamplePrecision?: number;
      resampleCutoff?: number;
      httpProfile?: string;
      httpIcyEnabled?: boolean;
      httpIcyInterval?: number;
      httpIcyName?: string;
      prebufferBytes?: number;
      httpFallbackSeconds?: number;
    };
    inputProvider?: string | null;
    outputTarget?: string | null;
    outputs?: string[];
    transports?: string[];
    session?: {
      state?: string;
      elapsed?: number;
      duration?: number;
      startedAt?: number;
      updatedAt?: number;
    };
    streams?: {
      mp3?: string | null;
      pcm?: string | null;
    };
    streamStats?: Array<{
      profile: string;
      bps?: number | null;
      bufferedBytes?: number;
      totalBytes?: number;
      lastUpdated?: number | null;
      subscribers?: number;
      restarts?: number;
      lastError?: string | null;
      lastErrorAt?: number | null;
      lastStderr?: string | null;
      lastStderrAt?: number | null;
      lastExitCode?: number | null;
      lastExitSignal?: string | null;
      lastExitAt?: number | null;
      subscriberDrops?: number;
      lastSubscriberDropAt?: number | null;
    }>;
    backpressure?: {
      drops: number;
      lastBytes: number;
      lastDropTs: number | null;
      recentDrops: number;
    } | null;
    sendspin?: {
      codec: string;
      sampleRate: number;
      channels: number;
      bitDepth: number;
      bufferCapacity?: number | null;
      leadUs?: number | null;
      targetLeadUs?: number | null;
      bufferedBytes?: number | null;
      leadUpdatedAt?: number | null;
      protocol?: string | null;
    };
  };
};

export type ZoneStatesResponse = {
  zones?: ZonePlaybackState[];
  system?: {
    now?: number;
    loadavg?: number[];
    uptimeSec?: number;
    clockOffsetMs?: number;
    cores?: number;
  };
};

export async function updateZones(zones: ZoneUpdatePayload[]): Promise<void> {
  await requestOk(`${API_BASE}/config/zones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ zones }),
    errorMessage: 'Failed to update zones',
  });
}

export async function setZoneOutputLatency(zoneId: number, latencyMs: number): Promise<void> {
  await requestOk(`${API_BASE}/zones/${zoneId}/output-latency`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ latencyMs }),
    errorMessage: 'Failed to update output latency',
  });
}

async function postZoneMaintenance(path: string, errorMessage: string): Promise<void> {
  await requestOk(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
    errorMessage,
  });
}

export async function purgeFavorites(): Promise<void> {
  await postZoneMaintenance('/zones/favorites/purge', 'Failed to purge favorites');
}

export async function purgeRecents(): Promise<void> {
  await postZoneMaintenance('/zones/recents/purge', 'Failed to purge recently played items');
}

export async function purgeZoneFavorites(zoneId: number): Promise<void> {
  await postZoneMaintenance(`/zones/${zoneId}/favorites/purge`, 'Failed to purge favorites for this zone');
}

export async function purgeZoneRecents(zoneId: number): Promise<void> {
  await postZoneMaintenance(`/zones/${zoneId}/recents/purge`, 'Failed to purge recently played items for this zone');
}

export async function copyZoneFavorites(sourceZoneId: number, destinationZoneIds: number[]): Promise<void> {
  await requestOk(`${API_BASE}/zones/${sourceZoneId}/favorites/copy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destinations: destinationZoneIds }),
    errorMessage: 'Failed to copy favorites',
  });
}

export async function fetchZoneStates(): Promise<{ map: Record<number, ZonePlaybackState>; system?: ZoneStatesResponse['system'] }> {
  const payload = await requestJson<ZoneStatesResponse | ZonePlaybackState[]>(
    `${API_BASE}/zones/states`,
    {
      includeBodyInError: false,
      errorMessage: 'Failed to fetch zone states',
    },
  );
  const list = Array.isArray((payload as any).zones)
    ? (payload as any).zones
    : Array.isArray(payload)
      ? payload
      : [];
  const map: Record<number, ZonePlaybackState> = {};
  list.forEach((entry: ZonePlaybackState) => {
    if (entry && typeof entry.id === 'number') {
      map[entry.id] = entry;
    }
  });
  return { map, system: (payload as any).system };
}
