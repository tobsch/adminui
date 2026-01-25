import { API_BASE } from '../config/apiConfig';
import { requestJson } from './http';
import type { TransportConfigDefinition } from '@/ports/OutputsTypes';

type TransportDefinitionsResponse = {
  transports?: TransportConfigDefinition[];
};

export type AirplayDeviceResponse = {
  devices?: AirplayDevice[];
};

export interface AirplayDevice {
  id: string;
  name: string;
  host: string;
  address?: string;
  port: number;
  protocol: 'airplay' | 'raop';
  txt?: Record<string, unknown>;
}

export type GoogleCastDeviceResponse = {
  devices?: GoogleCastDevice[];
};

export interface GoogleCastDevice {
  id: string;
  name: string;
  host: string;
  address?: string;
  port: number;
  manufacturer?: string;
  model?: string;
  txt?: Record<string, unknown>;
}

export type DlnaDeviceResponse = {
  devices?: DlnaDevice[];
};

export interface DlnaDevice {
  id: string;
  name?: string;
  host: string;
  address?: string;
  location?: string;
  controlUrl?: string;
  renderingControlUrl?: string;
}

export type SendspinClientResponse = {
  clients?: SendspinClient[];
};

export interface SendspinClient {
  id: string;
  name: string;
  clientId: string;
  host?: string;
  address?: string;
  port?: number;
  path?: string;
  controls?: string[] | null;
  sourceState?: 'idle' | 'streaming' | 'error' | null;
  sourceSignal?: 'present' | 'absent' | 'unknown' | null;
}

export interface SnapcastClient {
  id: string;
  clientId: string;
  streamId?: string;
  connected?: boolean;
  connectedAt?: number;
  latency?: number;
}

export interface SqueezeliteClient {
  id: string;
  playerId: string;
  name?: string;
  address?: string | null;
  port?: number | null;
  state?: string | null;
  connected?: boolean;
}

export type SpotifyDeviceResponse = {
  devices?: SpotifyDevice[];
};

export interface SpotifyDevice {
  id: string;
  name: string;
  host?: string;
  address?: string;
  deviceId?: string;
  accountLabel?: string;
  origin?: string;
  type?: string;
  isActive?: boolean;
  supportsVolume?: boolean;
  volumePercent?: number;
}

export type MusicAssistantPlayerResponse = {
  devices?: MusicAssistantPlayer[];
};

export interface MusicAssistantPlayer {
  id: string;
  name?: string;
  deviceId?: string;
}

export type SonosDeviceResponse = {
  devices?: SonosDevice[];
};

export interface SonosDevice {
  id: string;
  host: string;
  name?: string;
  roomName?: string;
  householdId?: string;
  active?: boolean;
}

export async function getTransportDefinitions(): Promise<TransportConfigDefinition[]> {
  const payload = await requestJson<TransportDefinitionsResponse>(`${API_BASE}/transports`, {
    errorMessage: 'Failed to load transports',
  });
  return payload.transports ?? [];
}

export async function discoverAirplayDevices(): Promise<AirplayDevice[]> {
  const payload = await requestJson<AirplayDeviceResponse>(`${API_BASE}/transports/airplay/devices`, {
    errorMessage: 'Failed to discover AirPlay devices',
  });
  return payload.devices ?? [];
}

export async function discoverGoogleCastDevices(host?: string): Promise<GoogleCastDevice[]> {
  const url =
    host && host.trim().length > 0
      ? `${API_BASE}/transports/googlecast/devices?host=${encodeURIComponent(host.trim())}`
      : `${API_BASE}/transports/googlecast/devices`;
  const payload = await requestJson<GoogleCastDeviceResponse>(url, {
    errorMessage: 'Failed to discover Google Cast devices',
  });
  return payload.devices ?? [];
}

export async function discoverDlnaDevices(host?: string): Promise<DlnaDevice[]> {
  const url =
    host && host.trim().length > 0
      ? `${API_BASE}/transports/dlna/devices?host=${encodeURIComponent(host.trim())}`
      : `${API_BASE}/transports/dlna/devices`;
  const payload = await requestJson<DlnaDeviceResponse>(url, {
    errorMessage: 'Failed to discover DLNA devices',
  });
  return payload.devices ?? [];
}

export async function discoverSonosDevices(params?: {
  name?: string;
  householdId?: string;
  networkScan?: boolean;
  host?: string;
}): Promise<SonosDevice[]> {
  const search = new URLSearchParams();
  if (params?.name) search.set('name', params.name);
  if (params?.householdId) search.set('householdId', params.householdId);
  if (typeof params?.networkScan === 'boolean') search.set('networkScan', String(params.networkScan));
  if (params?.host) search.set('host', params.host);
  const suffix = search.toString();
  const url = suffix
    ? `${API_BASE}/transports/sonos/devices?${suffix}`
    : `${API_BASE}/transports/sonos/devices`;
  const payload = await requestJson<SonosDeviceResponse>(url, {
    errorMessage: 'Failed to discover Sonos devices',
  });
  return payload.devices ?? [];
}

export async function discoverSendspinClients(): Promise<SendspinClient[]> {
  const payload = await requestJson<SendspinClientResponse>(`${API_BASE}/transports/sendspin/clients`, {
    errorMessage: 'Failed to discover Sendspin clients',
  });
  return payload.clients ?? [];
}

export async function discoverSendspinSources(): Promise<SendspinClient[]> {
  const payload = await requestJson<SendspinClientResponse>(`${API_BASE}/transports/sendspin/sources`, {
    errorMessage: 'Failed to discover Sendspin sources',
  });
  return payload.clients ?? [];
}

export async function discoverSnapcastClients(): Promise<SnapcastClient[]> {
  const payload = await requestJson<{ clients?: SnapcastClient[] }>(`${API_BASE}/transports/snapcast/clients`, {
    errorMessage: 'Failed to discover Snapcast clients',
  });
  return payload.clients ?? [];
}

export async function discoverSqueezeliteClients(): Promise<SqueezeliteClient[]> {
  const payload = await requestJson<{ clients?: SqueezeliteClient[] }>(
    `${API_BASE}/transports/squeezelite/clients`,
    {
      errorMessage: 'Failed to discover Squeezelite players',
    },
  );
  return payload.clients ?? [];
}

export async function setSnapcastClientLatency(
  clientId: string,
  latency: number,
): Promise<{ latency: number }> {
  const payload = await requestJson<{ latency?: number }>(
    `${API_BASE}/snapcast/clients/${encodeURIComponent(clientId)}/latency`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ latency }),
      errorMessage: 'Failed to update Snapcast latency',
    },
  );
  return { latency: payload.latency ?? latency };
}

export async function discoverSpotifyDevices(): Promise<SpotifyDevice[]> {
  const payload = await requestJson<SpotifyDeviceResponse>(`${API_BASE}/transports/spotify/devices`, {
    errorMessage: 'Failed to discover Spotify devices',
  });
  return payload.devices ?? [];
}

export async function discoverMusicAssistantPlayers(): Promise<MusicAssistantPlayer[]> {
  const payload = await requestJson<MusicAssistantPlayerResponse>(`${API_BASE}/transports/musicassistant/devices`, {
    errorMessage: 'Failed to discover Music Assistant players',
  });
  return payload.devices ?? [];
}

export async function pingTransport(host: string, port?: number): Promise<{ reachable: boolean }> {
  const body = { host, port };
  return requestJson(`${API_BASE}/transports/ping`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    errorMessage: 'Ping failed',
  });
}
