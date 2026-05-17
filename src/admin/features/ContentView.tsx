import React from 'react';
import { createPortal } from 'react-dom';
import './ContentView.css';
import { getConfig } from '../services/setupApi';
import { API_BASE } from '../config/apiConfig';
import {
  updateContentConfig,
  fetchLibraryStatus,
  fetchLibraryStorageCovers,
  fetchLibraryStorageStatus,
  uploadLibraryAudio,
  triggerLibraryRescan,
  deleteLibraryAlbum,
  deleteSpotifyAccount,
  fetchSpotifyAuthLink,
  fetchLibraryStorages,
  createLibraryStorage,
  deleteLibraryStorage,
  fetchCustomRadioStations,
  createCustomRadioStation,
  deleteCustomRadioStation,
  validateTuneInUsername,
  createSpotifyBridge,
  deleteSpotifyBridge,
  updateInputsConfig,
} from '../services/contentApi';
import type {
  LibraryStorage,
  CustomRadioEntry,
  LibraryCoverSample,
  SpotifyBridgeConfig,
  CreateSpotifyBridgePayload,
} from '../services/contentApi';
import {
  fetchAppleMusicWidevineStatus,
  uploadAppleMusicWidevineClientId,
  uploadAppleMusicWidevinePrivateKey,
  type AppleMusicWidevineStatus,
} from '../services/appleMusicWidevineApi';
import { useGlobalAlert } from '../components/GlobalAlert';
import { useConfirm } from '../components/ConfirmDialog';
import InlineState from '../components/InlineState';
import Row from '../components/Row';
import { emitAuthReset } from '../services/http';
import { discoverSendspinSources, type SendspinClient } from '../services/transportsApi';
import type { RootConfig } from '../types/config';
import ContentHero from './content/ContentHero';
import ContentFilterBar from './content/ContentFilterBar';
import type { ContentFilterKey } from './content/types';
import Modal from '../components/Modal';

type ContentConfigResponse = {
  config?: RootConfig;
};

type SpotifyAccountConfig = {
  id?: string;
  displayName?: string;
  name?: string;
  user?: string;
  email?: string;
  product?: string;
};

type ScanStatus = 0 | 1 | 2;

type StorageLibraryStats = {
  tracks: number;
  albums: number;
  artists: number;
};

type LineInInputConfig = {
  id?: string;
  name?: string;
  iconType?: LineInIconType;
  metadataEnabled?: boolean;
  autoPlayZoneId?: number;
  source?: {
    type?: LineInSourceType;
    [key: string]: unknown;
  } | null;
};

type ZoneOption = {
  id: number;
  name: string;
};

const AUDIO_EXTENSIONS = new Set(['.mp3', '.flac', '.m4a', '.aac', '.ogg', '.wav']);

type StorageFormState = {
  name: string;
  server: string;
  folder: string;
  type: string;
  username: string;
  password: string;
  guest: boolean;
  options: string;
};

type CustomRadioFormState = {
  name: string;
  stream: string;
  coverurl: string;
};

type BridgeFormState = {
  provider: 'musicassistant' | 'applemusic' | 'ytmusic' | 'deezer' | 'tidal' | 'youtube';
  host: string;
  port: number;
  apiKey: string;
  userToken: string;
  ytmusicCookie: string;
  deezerArl: string;
  tidalAccessToken: string;
  tidalCountryCode: string;
  youtubeApiKey: string;
  mode: 'source' | 'sink';
};

type LineInFormState = {
  name: string;
  iconType: LineInIconType;
  sourceType: LineInSourceType;
  metadataEnabled: boolean;
  autoPlayZoneId: string;
  draftId: string;
  sendspinClientId: string;
  bridgeId: string;
  captureDeviceId: string;
  ingestSampleRate: string;
  ingestChannels: string;
  ingestBitDepth: string;
  ingestCodec: string;
  ingestResampler: string;
  vadThresholdDb: string;
  vadHoldMs: string;
};

enum LineInIconType {
  LineIn = 0,
  CdPlayer = 1,
  Computer = 2,
  IMac = 3,
  IPod = 4,
  Mobile = 5,
  Radio = 6,
  Screen = 7,
  TurnTable = 8,
}

const LINEIN_ICON_OPTIONS: Array<{ value: LineInIconType; label: string }> = [
  { value: LineInIconType.LineIn, label: 'Line in' },
  { value: LineInIconType.CdPlayer, label: 'CD player' },
  { value: LineInIconType.IMac, label: 'iMac' },
  { value: LineInIconType.IPod, label: 'iPod' },
  { value: LineInIconType.Mobile, label: 'Mobile' },
  { value: LineInIconType.Radio, label: 'Radio' },
  { value: LineInIconType.Screen, label: 'Screen' },
  { value: LineInIconType.TurnTable, label: 'Turntable' },
];

type LineInSourceType = 'bridge' | 'ingest' | 'sendspin' | 'lox-beolink';

function describeLineInIcon(iconType: LineInIconType): string {
  switch (iconType) {
    case LineInIconType.LineIn:
      return 'Line in';
    case LineInIconType.CdPlayer:
      return 'CD player';
    case LineInIconType.Computer:
      return 'Computer';
    case LineInIconType.IMac:
      return 'iMac';
    case LineInIconType.IPod:
      return 'iPod';
    case LineInIconType.Mobile:
      return 'Mobile';
    case LineInIconType.Radio:
      return 'Radio';
    case LineInIconType.Screen:
      return 'Screen';
    case LineInIconType.TurnTable:
      return 'Turntable';
    default:
      return 'Line in';
  }
}

function describeLineInSource(sourceType: LineInSourceType): string {
  if (sourceType === 'bridge') return 'Lox-linein-bridge';
  if (sourceType === 'ingest') return 'Ingest (streamed input)';
  if (sourceType === 'sendspin') return 'Sendspin';
  if (sourceType === 'lox-beolink') return 'Lox BeoLink';
  return sourceType;
}

type LineInBridgeStatus = {
  linein_id: string;
  bridge_id?: string | null;
  connected: boolean;
  state: string | null;
  received_at: string | null;
  device?: string | null;
};

type LineInBridgeSummary = {
  bridge_id: string;
  hostname?: string;
  version?: string;
  ip?: string;
  mac?: string;
  assigned_input_id?: string | null;
  last_seen?: string | null;
  capture_devices?: Array<{ id: string; name?: string }>;
};

const LINEIN_STATUS_POLL_MS = 5000;
const SENDSPIN_STATUS_POLL_MS = 5000;
const SENDSPIN_FORMAT_DEFAULTS = {
  ingestCodec: 'pcm',
  ingestSampleRate: '44100',
  ingestChannels: '2',
  ingestBitDepth: '16',
};

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function buildLibraryFallbackCover(album?: string, artist?: string): string {
  const a = (album ?? '').trim();
  const b = (artist ?? '').trim();
  const seed = `${a}::${b}` || 'library';
  const hash = hashSeed(seed);
  const hue = hash % 360;
  const hue2 = (hue + 42) % 360;
  const cx = 18 + (hash % 36);
  const cy = 20 + ((hash >> 4) % 30);
  const r = 8 + ((hash >> 8) % 8);
  const svg = [
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 72 72'>`,
    `<defs><linearGradient id='g' x1='0' x2='1' y1='0' y2='1'>`,
    `<stop offset='0%' stop-color='hsl(${hue} 58% 32%)'/>`,
    `<stop offset='100%' stop-color='hsl(${hue2} 62% 18%)'/>`,
    `</linearGradient></defs>`,
    `<rect width='72' height='72' rx='10' fill='url(#g)'/>`,
    `<circle cx='${cx}' cy='${cy}' r='${r}' fill='rgba(255,255,255,0.2)'/>`,
    `<rect x='16' y='44' width='40' height='4' rx='2' fill='rgba(255,255,255,0.35)'/>`,
    `<rect x='22' y='52' width='28' height='3' rx='1.5' fill='rgba(255,255,255,0.25)'/>`,
    `</svg>`,
  ].join('');
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function parseOptionalNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseNumberOrDefault(value: string, fallback: number): number {
  const parsed = parseOptionalNumber(value);
  return typeof parsed === 'number' ? parsed : fallback;
}

function parseNumberOrNull(value: string): number | null {
  const parsed = parseOptionalNumber(value);
  return typeof parsed === 'number' ? parsed : null;
}

function applySendspinDefaults(form: LineInFormState): LineInFormState {
  return {
    ...form,
    ingestCodec: form.ingestCodec.trim() ? form.ingestCodec : SENDSPIN_FORMAT_DEFAULTS.ingestCodec,
    ingestSampleRate: form.ingestSampleRate.trim() ? form.ingestSampleRate : SENDSPIN_FORMAT_DEFAULTS.ingestSampleRate,
    ingestChannels: form.ingestChannels.trim() ? form.ingestChannels : SENDSPIN_FORMAT_DEFAULTS.ingestChannels,
    ingestBitDepth: form.ingestBitDepth.trim() ? form.ingestBitDepth : SENDSPIN_FORMAT_DEFAULTS.ingestBitDepth,
  };
}

function formatLineInState(state?: string | null): string | null {
  if (!state) return null;
  return state
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function fetchLineInBridgeStatus(inputId: string): Promise<LineInBridgeStatus | null> {
  try {
    const res = await fetch(`${API_BASE}/linein/${encodeURIComponent(inputId)}/bridge-status`, {
      credentials: 'include',
    });
    if (res.status === 401) {
      emitAuthReset();
      return null;
    }
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as LineInBridgeStatus;
  } catch {
    return null;
  }
}

async function fetchLineInBridges(signal?: AbortSignal): Promise<LineInBridgeSummary[]> {
  const res = await fetch(`${API_BASE}/linein/bridges`, { signal, credentials: 'include' });
  if (res.status === 401) {
    emitAuthReset();
    throw new Error('Authentication required.');
  }
  if (!res.ok) {
    throw new Error('Failed to load line-in bridges.');
  }
  const payload = (await res.json()) as LineInBridgeSummary[];
  return Array.isArray(payload) ? payload : [];
}

function resolveLineInIconUrl(iconType: LineInIconType): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const toUrl = (file: string) => `${prefix}linein/${file}`;
  switch (iconType) {
    case LineInIconType.LineIn:
      return toUrl('line-in.svg');
    case LineInIconType.CdPlayer:
      return toUrl('cd-player.svg');
    case LineInIconType.Computer:
      return toUrl('computer.svg');
    case LineInIconType.IMac:
      return toUrl('imac.svg');
    case LineInIconType.IPod:
      return toUrl('ipod.svg');
    case LineInIconType.Mobile:
      return toUrl('mobile.svg');
    case LineInIconType.Radio:
      return toUrl('radio-1.svg');
    case LineInIconType.Screen:
      return toUrl('screen.svg');
    case LineInIconType.TurnTable:
      return toUrl('turntable.svg');
    default:
      return toUrl('line-in.svg');
  }
}

function createLineInId(): string {
  return `linein-${Date.now().toString(36)}`;
}

function getLineInIngestBaseUrl(): string {
  if (typeof window === 'undefined') return 'http://<audioserver-host>';
  return window.location.origin || 'http://<audioserver-host>';
}

function getLineInIngestWsUrl(baseUrl: string): string {
  if (baseUrl.startsWith('https://')) return baseUrl.replace('https://', 'wss://');
  if (baseUrl.startsWith('http://')) return baseUrl.replace('http://', 'ws://');
  return baseUrl;
}

function getLineInIngestTcpHost(): string {
  if (typeof window === 'undefined') return '<audioserver-host>';
  return window.location.hostname || '<audioserver-host>';
}

function getLineInBridgeServerUrl(configuredIp?: string | null): string {
  const host = configuredIp?.trim();
  if (host) {
    return `http://${host}:7090`;
  }
  if (typeof window === 'undefined') return 'http://<lox-host>:7090';
  return `http://${window.location.hostname || '<lox-host>'}:7090`;
}

type FileSystemEntry = {
  isFile: boolean;
  isDirectory: boolean;
  fullPath?: string;
};

type FileSystemFileEntry = FileSystemEntry & {
  file: (success: (file: File) => void, error?: () => void) => void;
};

type FileSystemDirectoryEntry = FileSystemEntry & {
  createReader: () => FileSystemDirectoryReader;
};

type FileSystemDirectoryReader = {
  readEntries: (success: (entries: FileSystemEntry[]) => void, error?: () => void) => void;
};

type DroppedUpload = {
  file: File;
  relativePath?: string;
};
function formatScanStatus(status: ScanStatus | null): { label: string; tone: 'idle' | 'active' | 'error' } {
  if (status === 1) return { label: 'Scanning', tone: 'active' };
  if (status === 2) return { label: 'Error', tone: 'error' };
  return { label: 'Idle', tone: 'idle' };
}

function isAudioFilename(name: string): boolean {
  const parts = name.toLowerCase().split('.');
  if (parts.length < 2) return false;
  return AUDIO_EXTENSIONS.has(`.${parts.pop()}`);
}

function normalizeRelativePath(pathValue: string | undefined | null): string | undefined {
  if (!pathValue) return undefined;
  const cleaned = pathValue.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = cleaned.split('/').filter((part) => part && part !== '.' && part !== '..');
  if (parts.length === 0) return undefined;
  return parts.map((part) => part.replace(/[^A-Za-z0-9._-]/g, '_')).join('/');
}

async function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const entries: FileSystemEntry[] = [];
  return new Promise((resolve) => {
    const readBatch = (): void => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(entries);
            return;
          }
          entries.push(...batch);
          readBatch();
        },
        () => resolve(entries),
      );
    };
    readBatch();
  });
}

async function collectFilesFromEntry(entry: FileSystemEntry | null, out: DroppedUpload[]): Promise<void> {
  if (!entry) return;
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) => {
      (entry as FileSystemFileEntry).file(
        (value) => resolve(value),
        () => resolve(null),
      );
    });
    if (file) {
      const relativePath = normalizeRelativePath(entry.fullPath);
      out.push({ file, relativePath });
    }
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const children = await readAllEntries(reader);
    for (const child of children) {
      await collectFilesFromEntry(child, out);
    }
  }
}

async function collectFilesFromDataTransfer(dataTransfer: DataTransfer): Promise<DroppedUpload[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const files: DroppedUpload[] = [];
  if (items.length > 0) {
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const entry = (item as any).webkitGetAsEntry?.() as FileSystemEntry | null;
      if (entry) {
        await collectFilesFromEntry(entry, files);
      } else {
        const file = item.getAsFile();
        if (file) files.push({ file, relativePath: normalizeRelativePath(file.webkitRelativePath) });
      }
    }
  }
  if (files.length === 0) {
    files.push(
      ...Array.from(dataTransfer.files ?? []).map((file) => ({
        file,
        relativePath: normalizeRelativePath(file.webkitRelativePath),
      })),
    );
  }
  return files;
}

function resolveAccountKey(account: SpotifyAccountConfig | undefined | null): string | null {
  if (!account) return null;
  return account.id ?? account.user ?? account.email ?? account.displayName ?? account.name ?? null;
}

const createEmptyStorageForm = (): StorageFormState => ({
  name: '',
  server: '',
  folder: '',
  type: 'cifs',
  username: '',
  password: '',
  guest: false,
  options: 'rw,file_mode=0644,dir_mode=0755,iocharset=utf8',
});

function splitCifsOptions(input: string): string[] {
  return input
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function buildReservedCifsOptions(form: StorageFormState): string[] {
  const reserved = ['rw', 'file_mode=0644', 'dir_mode=0755', 'iocharset=utf8'];
  const username = form.username.trim();
  if (form.guest) {
    reserved.push('guest');
  } else if (username) {
    reserved.push(`username=${username}`);
  }
  return reserved;
}

function extractExtraCifsOptions(input: string, form: StorageFormState): string[] {
  const reserved = new Set(buildReservedCifsOptions(form));
  return splitCifsOptions(input).filter((option) => {
    if (reserved.has(option)) return false;
    if (/^username=/i.test(option)) return false;
    if (/^password=/i.test(option)) return false;
    if (/^credentials=/i.test(option)) return false;
    if (/^guest$/i.test(option)) return false;
    return true;
  });
}

function buildEffectiveCifsOptionsLine(form: StorageFormState): string {
  return [...buildReservedCifsOptions(form), ...extractExtraCifsOptions(form.options, form)].join(',');
}

const createEmptyCustomRadioForm = (): CustomRadioFormState => ({
  name: '',
  stream: '',
  coverurl: '',
});

const createEmptyBridgeForm = (): BridgeFormState => ({
  provider: 'musicassistant',
  host: '127.0.0.1',
  port: 8095,
  apiKey: '',
  userToken: '',
  ytmusicCookie: '',
  deezerArl: '',
  tidalAccessToken: '',
  tidalCountryCode: 'US',
  youtubeApiKey: '',
  mode: 'source',
});

const createEmptyLineInForm = (): LineInFormState => ({
  name: '',
  iconType: LineInIconType.CdPlayer,
  sourceType: 'bridge',
  metadataEnabled: true,
  autoPlayZoneId: '',
  draftId: createLineInId(),
  sendspinClientId: '',
  bridgeId: '',
  captureDeviceId: '',
  ingestSampleRate: '',
  ingestChannels: '',
  ingestBitDepth: '',
  ingestCodec: '',
  ingestResampler: 'sinc-fast',
  vadThresholdDb: '-45',
  vadHoldMs: '2000',
});

const normalizeLineInInputs = (inputs: LineInInputConfig[]): LineInInputConfig[] => {
  return inputs.map((entry, index) => ({
    id: entry.id ?? `linein-${index}-${entry.name ?? 'input'}`,
    name: entry.name,
    iconType: typeof entry.iconType === 'number' ? entry.iconType : LineInIconType.CdPlayer,
    metadataEnabled: typeof entry.metadataEnabled === 'boolean' ? entry.metadataEnabled : true,
    autoPlayZoneId:
      typeof entry.autoPlayZoneId === 'number' && Number.isFinite(entry.autoPlayZoneId)
        ? Math.floor(entry.autoPlayZoneId)
        : undefined,
    source: {
      type: entry.source?.type ?? 'bridge',
      ...(entry.source ?? {}),
    },
  }));
};

const normalizeZones = (zones: unknown[] | undefined): ZoneOption[] => {
  if (!Array.isArray(zones)) return [];
  return zones
    .map((zone) => {
      if (!zone || typeof zone !== 'object') return null;
      const record = zone as Record<string, unknown>;
      const idRaw = record.id;
      const nameRaw = record.name;
      const id = typeof idRaw === 'number' ? idRaw : typeof idRaw === 'string' ? Number(idRaw) : NaN;
      if (!Number.isFinite(id) || id <= 0) return null;
      return {
        id: Math.floor(id),
        name: typeof nameRaw === 'string' && nameRaw.trim() ? nameRaw.trim() : `Zone ${Math.floor(id)}`,
      };
    })
    .filter((zone): zone is ZoneOption => Boolean(zone))
    .sort((a, b) => a.name.localeCompare(b.name));
};

function normalizeBridge(bridge: SpotifyBridgeConfig): SpotifyBridgeConfig {
  const provider = (bridge.provider || '').toLowerCase();
  if (provider === 'musicassistant') {
    return { ...bridge, provider: 'musicassistant' };
  }
  return bridge;
}

function resolveBridgeLogoUrl(provider?: string | null): string | null {
  const normalized = provider?.toLowerCase();
  const base = import.meta.env.BASE_URL || '/';
  const p = (name: string) => `${base}${name.replace(/^\//, '')}`;
  switch (normalized) {
    case 'musicassistant':
      return p('providers/music-assistant.png');
    case 'applemusic':
      return p('providers/apple-music.svg');
    case 'ytmusic':
      return p('providers/youtube-music.svg');
    case 'youtube':
      return p('providers/youtube.svg');
    case 'deezer':
      return p('providers/deezer.svg');
    case 'tidal':
      return p('providers/tidal.svg');
    default:
      return null;
  }
}

function sortStorages(entries: LibraryStorage[]): LibraryStorage[] {
  return [...entries].sort((a, b) => {
    const left = (a.name || `${a.server}/${a.folder}` || '').toLowerCase();
    const right = (b.name || `${b.server}/${b.folder}` || '').toLowerCase();
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
}

type FeedbackMessage = { type: 'success' | 'error'; message: string };

type RadioState = {
  username: string;
  initialUsername: string;
  saving: boolean;
  feedback: FeedbackMessage | null;
  presetCount: number | null;
  validationMessage: string | null;
  validationStatus: 'idle' | 'checking' | 'valid' | 'invalid' | 'error';
};

type RadioAction = {
  type: 'update';
  payload: Partial<RadioState> | ((prev: RadioState) => Partial<RadioState>);
};

const initialRadioState: RadioState = {
  username: '',
  initialUsername: '',
  saving: false,
  feedback: null,
  presetCount: null,
  validationMessage: null,
  validationStatus: 'idle',
};

function radioReducer(state: RadioState, action: RadioAction): RadioState {
  if (action.type === 'update') {
    const patch = typeof action.payload === 'function' ? action.payload(state) : action.payload;
    return { ...state, ...patch };
  }
  return state;
}

type SpotifyState = {
  clientId: string;
  initialClientId: string;
  cacheEnabled: boolean;
  initialCacheEnabled: boolean;
  cacheSizeMb: number;
  initialCacheSizeMb: number;
  saving: boolean;
  feedback: FeedbackMessage | null;
  accounts: SpotifyAccountConfig[];
  deletingAccountId: string | null;
  addingAccount: boolean;
  refreshPending: boolean;
  bridges: SpotifyBridgeConfig[];
  bridgeModalOpen: boolean;
  bridgeEditingId: string | null;
  bridgeEditingLabel: string | null;
  bridgeForm: BridgeFormState;
  bridgeSubmitting: boolean;
  bridgeFeedback: FeedbackMessage | null;
  bridgeDeletingId: string | null;
};

type SpotifyAction = {
  type: 'update';
  payload: Partial<SpotifyState> | ((prev: SpotifyState) => Partial<SpotifyState>);
};

const initialSpotifyState: SpotifyState = {
  clientId: '',
  initialClientId: '',
  cacheEnabled: true,
  initialCacheEnabled: true,
  cacheSizeMb: 1024,
  initialCacheSizeMb: 1024,
  saving: false,
  feedback: null,
  accounts: [],
  deletingAccountId: null,
  addingAccount: false,
  refreshPending: false,
  bridges: [],
  bridgeModalOpen: false,
  bridgeEditingId: null,
  bridgeEditingLabel: null,
  bridgeForm: createEmptyBridgeForm(),
  bridgeSubmitting: false,
  bridgeFeedback: null,
  bridgeDeletingId: null,
};

function spotifyReducer(state: SpotifyState, action: SpotifyAction): SpotifyState {
  if (action.type === 'update') {
    const patch = typeof action.payload === 'function' ? action.payload(state) : action.payload;
    return { ...state, ...patch };
  }
  return state;
}

export default function ContentView(): JSX.Element {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [appleMusicWidevineStatus, setAppleMusicWidevineStatus] = React.useState<AppleMusicWidevineStatus | null>(null);
  const [appleMusicWidevineLoading, setAppleMusicWidevineLoading] = React.useState(false);
  const [appleMusicPrivateKeyFile, setAppleMusicPrivateKeyFile] = React.useState<File | null>(null);
  const [appleMusicClientIdFile, setAppleMusicClientIdFile] = React.useState<File | null>(null);
  const [appleMusicWidevineUploading, setAppleMusicWidevineUploading] = React.useState(false);
  const [appleMusicWidevineUploadedAt, setAppleMusicWidevineUploadedAt] = React.useState<{ privateKey: number; clientId: number }>({
    privateKey: 0,
    clientId: 0,
  });

  const [radioState, dispatchRadio] = React.useReducer(radioReducer, initialRadioState);
  const [spotifyState, dispatchSpotify] = React.useReducer(spotifyReducer, initialSpotifyState);
  const setRadioState = React.useCallback((payload: RadioAction['payload']) => {
    dispatchRadio({ type: 'update', payload });
  }, []);
  const setSpotifyState = React.useCallback((payload: SpotifyAction['payload']) => {
    dispatchSpotify({ type: 'update', payload });
  }, []);

  const refreshAppleMusicWidevine = React.useCallback(async (): Promise<void> => {
    setAppleMusicWidevineLoading(true);
    try {
      const payload = await fetchAppleMusicWidevineStatus();
      setAppleMusicWidevineStatus(payload);
    } catch (err) {
      setAppleMusicWidevineStatus({ ok: false, status: 'error', details: [err instanceof Error ? err.message : String(err)] });
    } finally {
      setAppleMusicWidevineLoading(false);
    }
  }, []);
  const {
    username: radioUsername,
    initialUsername: initialRadioUsername,
    saving: radioSaving,
    feedback: radioFeedback,
    presetCount: radioPresetCount,
    validationMessage: radioValidationMessage,
    validationStatus: radioValidationStatus,
  } = radioState;
  const radioParadiseEnabled = true;
  const {
    clientId: spotifyClientId,
    initialClientId: initialSpotifyClientId,
    cacheEnabled: spotifyCacheEnabled,
    initialCacheEnabled: spotifyInitialCacheEnabled,
    cacheSizeMb: spotifyCacheSizeMb,
    initialCacheSizeMb: spotifyInitialCacheSizeMb,
    saving: spotifySaving,
    feedback: spotifyFeedback,
    accounts: spotifyAccounts,
    deletingAccountId,
    addingAccount: addingSpotifyAccount,
    refreshPending: spotifyRefreshPending,
    bridges: spotifyBridges,
    bridgeModalOpen,
    bridgeEditingId,
    bridgeEditingLabel,
    bridgeForm,
    bridgeSubmitting,
    bridgeFeedback,
    bridgeDeletingId,
  } = spotifyState;

  const [libraryStatus, setLibraryStatus] = React.useState<ScanStatus | null>(null);
  const [libraryTrackCount, setLibraryTrackCount] = React.useState<number | null>(null);
  const [libraryAlbumCount, setLibraryAlbumCount] = React.useState<number | null>(null);
  const [libraryArtistCount, setLibraryArtistCount] = React.useState<number | null>(null);
  const [libraryLoading, setLibraryLoading] = React.useState(true);
  const [libraryError, setLibraryError] = React.useState<string | null>(null);
  const [libraryMessage, setLibraryMessage] = React.useState<string | null>(null);
  const [libraryActionPending, setLibraryActionPending] = React.useState(false);
  const [libraryCovers, setLibraryCovers] = React.useState<LibraryCoverSample[]>([]);
  const [libraryCoversLoading, setLibraryCoversLoading] = React.useState(true);
  const [libraryCoversError, setLibraryCoversError] = React.useState<string | null>(null);
  const libraryStatusRef = React.useRef<ScanStatus | null>(null);
  const [libraryUploading, setLibraryUploading] = React.useState(false);
  const [libraryUploadFeedback, setLibraryUploadFeedback] = React.useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [libraryDeleteFeedback, setLibraryDeleteFeedback] = React.useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [libraryDeletingAlbumId, setLibraryDeletingAlbumId] = React.useState<string | null>(null);
  const [libraryDragActive, setLibraryDragActive] = React.useState(false);
  const libraryFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [libraryStorages, setLibraryStorages] = React.useState<LibraryStorage[]>([]);
  const [libraryStorageStats, setLibraryStorageStats] = React.useState<Record<string, StorageLibraryStats>>({});
  const [libraryStorageCovers, setLibraryStorageCovers] = React.useState<Record<string, LibraryCoverSample[]>>({});
  const [storageLoading, setStorageLoading] = React.useState(true);
  const [storageError, setStorageError] = React.useState<string | null>(null);
  const [deletingStorageId, setDeletingStorageId] = React.useState<string | null>(null);
  const [storageFeedback, setStorageFeedback] = React.useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [storageSubmitting, setStorageSubmitting] = React.useState(false);
  const [storageForm, setStorageForm] = React.useState<StorageFormState>(() => createEmptyStorageForm());
  const [storageModalOpen, setStorageModalOpen] = React.useState(false);
  const [storageEditingId, setStorageEditingId] = React.useState<string | null>(null);
  const [storageAdvancedOpen, setStorageAdvancedOpen] = React.useState(false);
  const [lineInInputs, setLineInInputs] = React.useState<LineInInputConfig[]>([]);
  const [zoneOptions, setZoneOptions] = React.useState<ZoneOption[]>([]);
  const [lineInModalOpen, setLineInModalOpen] = React.useState(false);
  const lineInNameInputRef = React.useRef<HTMLInputElement | null>(null);
  const [lineInSubmitting, setLineInSubmitting] = React.useState(false);
  const [lineInEditingId, setLineInEditingId] = React.useState<string | null>(null);
  const [lineInForm, setLineInForm] = React.useState<LineInFormState>(() => createEmptyLineInForm());
  const [lineInStatuses, setLineInStatuses] = React.useState<Record<string, LineInBridgeStatus>>({});
  const [lineInBridges, setLineInBridges] = React.useState<LineInBridgeSummary[]>([]);
  const [lineInBridgesError, setLineInBridgesError] = React.useState<string | null>(null);
  const [audioServerIp, setAudioServerIp] = React.useState<string>('');
  const [sendspinClients, setSendspinClients] = React.useState<SendspinClient[]>([]);
  const [sendspinLoading, setSendspinLoading] = React.useState(false);
  const [sendspinError, setSendspinError] = React.useState<string | null>(null);
  const [customRadios, setCustomRadios] = React.useState<CustomRadioEntry[]>([]);
  const [customRadioLoading, setCustomRadioLoading] = React.useState(true);
  const [customRadioError, setCustomRadioError] = React.useState<string | null>(null);
  const [customRadioSubmitting, setCustomRadioSubmitting] = React.useState(false);
  const [customRadioFeedback, setCustomRadioFeedback] = React.useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [customRadioForm, setCustomRadioForm] = React.useState<CustomRadioFormState>(() => createEmptyCustomRadioForm());
  const [customRadioModalOpen, setCustomRadioModalOpen] = React.useState(false);
  const [contentFilter, setContentFilter] = React.useState<ContentFilterKey>(() => {
    if (typeof window === 'undefined') return 'radio';
    const stored = window.localStorage.getItem('admin-content-filter') as ContentFilterKey | null;
    if (!stored) return 'radio';
    const allowed: ContentFilterKey[] = ['radio', 'library', 'spotify', 'linein', 'custom'];
    return allowed.includes(stored) ? stored : 'radio';
  });
  const spotifyAccountBaselineRef = React.useRef(0);
  const { push: pushAlert } = useGlobalAlert();
  const { confirm } = useConfirm();
  const modalOpen = customRadioModalOpen || bridgeModalOpen || storageModalOpen || lineInModalOpen;
  const libraryCoverSlots = 6;
  const shareCoverSlots = 6;

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem('admin-content-filter', contentFilter);
  }, [contentFilter]);

  const radioDirty = radioUsername.trim() !== initialRadioUsername.trim();
  const spotifyDirty =
    spotifyClientId.trim() !== initialSpotifyClientId.trim() ||
    spotifyCacheEnabled !== spotifyInitialCacheEnabled ||
    spotifyCacheSizeMb !== spotifyInitialCacheSizeMb;
  const storageFormValid = React.useMemo(() => {
    return (
      storageForm.name.trim().length > 0 &&
      storageForm.server.trim().length > 0 &&
      storageForm.folder.trim().length > 0
    );
  }, [storageForm]);
  const storageEffectiveOptionsLine = React.useMemo(
    () => buildEffectiveCifsOptionsLine(storageForm),
    [storageForm],
  );
  const customRadioFormValid = React.useMemo(() => {
    return customRadioForm.name.trim().length > 0 && customRadioForm.stream.trim().length > 0;
  }, [customRadioForm]);
  const bridgeFormValid = React.useMemo(() => {
    if (!bridgeForm.provider.trim()) return false;
    if (bridgeForm.provider === 'musicassistant') {
      return bridgeForm.host.trim().length > 0 && bridgeForm.apiKey.trim().length > 0;
    }
    if (bridgeForm.provider === 'applemusic') {
      return bridgeForm.userToken.trim().length > 0;
    }
    if (bridgeForm.provider === 'ytmusic') {
      return bridgeForm.ytmusicCookie.trim().length > 0;
    }
    if (bridgeForm.provider === 'tidal') {
      return bridgeForm.tidalAccessToken.trim().length > 0;
    }
    if (bridgeForm.provider === 'youtube') {
      return true;
    }
    return true;
  }, [bridgeForm]);
  const bridgeProviderLogoUrl = React.useMemo(
    () => resolveBridgeLogoUrl(bridgeForm.provider),
    [bridgeForm.provider],
  );
  const availableLineInBridges = React.useMemo(() => {
    return lineInBridges.filter((bridge) => {
      const assigned = bridge.assigned_input_id ?? null;
      if (!assigned) return true;
      return assigned === lineInEditingId;
    });
  }, [lineInBridges, lineInEditingId]);
  const activeLineInBridge = React.useMemo(() => {
    if (!lineInForm.bridgeId) return null;
    return lineInBridges.find((bridge) => bridge.bridge_id === lineInForm.bridgeId) ?? null;
  }, [lineInBridges, lineInForm.bridgeId]);
  const activeLineInBridgeDevices = activeLineInBridge?.capture_devices ?? [];
  const sendspinClientMap = React.useMemo(() => {
    const map = new Map<string, SendspinClient>();
    for (const client of sendspinClients) {
      if (client.clientId) {
        map.set(client.clientId, client);
      }
    }
    return map;
  }, [sendspinClients]);
  const zoneNameById = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const zone of zoneOptions) {
      map.set(zone.id, zone.name);
    }
    return map;
  }, [zoneOptions]);

  const validateTuneIn = React.useCallback(
    async (value: string): Promise<{ ok: boolean; message?: string }> => {
      const trimmed = value.trim();
      if (!trimmed) {
        setRadioState({
          presetCount: null,
          validationMessage: null,
          validationStatus: 'idle',
        });
        return { ok: true };
      }
      setRadioState({
        validationStatus: 'checking',
        validationMessage: null,
      });
      try {
        const result = await validateTuneInUsername(trimmed);
        if (result.valid) {
          const count = Number.isFinite(result.presetCount) ? Number(result.presetCount) : null;
          setRadioState({
            presetCount: count,
            validationStatus: 'valid',
          });
          const message =
            count !== null
              ? `${count} preset${count === 1 ? '' : 's'} found.`
            : 'TuneIn username verified.';
          setRadioState({ validationMessage: message });
          return { ok: true, message };
        }
        setRadioState({
          presetCount: null,
          validationStatus: 'invalid',
        });
        const message = result.message ?? 'TuneIn username not found.';
        setRadioState({ validationMessage: message });
        return { ok: false, message };
      } catch (err) {
        setRadioState({
          presetCount: null,
          validationStatus: 'error',
        });
        const message = 'Unable to verify the TuneIn username right now.';
        setRadioState({ validationMessage: message });
        return { ok: false, message };
      }
    },
    [],
  );

  const refreshContent = React.useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      setLoading(true);
      setError(null);
      try {
        const cfg = (await getConfig()) as ContentConfigResponse;
        if (signal?.aborted) return;
        const content = cfg.config?.content ?? {};
        const lineIn = cfg.config?.inputs?.lineIn?.inputs ?? [];
        const currentRadio = content.radio?.tuneInUsername ?? '';
        const currentSpotify = content.spotify?.clientId ?? '';
        const currentAudioServerIp = cfg.config?.system?.audioserver?.ip ?? '';
        setRadioState({ username: currentRadio, initialUsername: currentRadio });
        const cacheEnabled = content.spotify?.cacheEnabled !== false;
        const cacheSizeMb = typeof content.spotify?.cacheSizeMb === 'number' ? content.spotify.cacheSizeMb : 1024;
        setSpotifyState({
          clientId: currentSpotify,
          initialClientId: currentSpotify,
          cacheEnabled,
          initialCacheEnabled: cacheEnabled,
          cacheSizeMb,
          initialCacheSizeMb: cacheSizeMb,
          accounts: Array.isArray(content.spotify?.accounts) ? content.spotify!.accounts! : [],
          bridges: Array.isArray(content.spotify?.bridges)
            ? content.spotify!.bridges!.map((bridge) => normalizeBridge(bridge))
            : [],
        });
        setAudioServerIp(typeof currentAudioServerIp === 'string' ? currentAudioServerIp : '');
        setLineInInputs(Array.isArray(lineIn) ? normalizeLineInInputs(lineIn) : []);
        setZoneOptions(normalizeZones(cfg.config?.zones));
        if (currentRadio.trim()) {
          void validateTuneIn(currentRadio);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load content configuration');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [setRadioState, setSpotifyState, validateTuneIn],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    void refreshContent(controller.signal);
    return () => controller.abort();
  }, [refreshContent]);

  const refreshSpotifyAccounts = React.useCallback(async (): Promise<number | null> => {
    try {
      const cfg = (await getConfig()) as ContentConfigResponse;
      const accounts = Array.isArray(cfg.config?.content?.spotify?.accounts)
        ? (cfg.config?.content?.spotify?.accounts as SpotifyAccountConfig[])
        : [];
      setSpotifyState({ accounts });
      return accounts.length;
    } catch {
      return null;
    }
  }, []);

  const scheduleSpotifyAccountRefresh = React.useCallback((): void => {
    spotifyAccountBaselineRef.current = spotifyAccounts.length;
    setSpotifyState({ refreshPending: true });
  }, [spotifyAccounts.length]);

  React.useEffect(() => {
    if (!spotifyRefreshPending) return undefined;
    let cancelled = false;
    let attempts = 0;
    const tick = async (): Promise<void> => {
      const count = await refreshSpotifyAccounts();
      if (cancelled) return;
      attempts += 1;
      if (count !== null && count !== spotifyAccountBaselineRef.current) {
        setSpotifyState({ refreshPending: false });
        return;
      }
      if (attempts >= 6) {
        setSpotifyState({ refreshPending: false });
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [refreshSpotifyAccounts, spotifyRefreshPending]);

  const refreshLibraryStatus = React.useCallback(
    async (withLoading = false): Promise<void> => {
      if (withLoading) {
        setLibraryLoading(true);
        setLibraryError(null);
      }
      try {
        const [statusPayload, localPayload] = await Promise.all([
          fetchLibraryStatus(),
          fetchLibraryStorageStatus('local'),
        ]);
        setLibraryStatus(statusPayload.status ?? 0);
        setLibraryTrackCount(localPayload.trackCount ?? null);
        setLibraryAlbumCount(localPayload.albumCount ?? null);
        setLibraryArtistCount(localPayload.artistCount ?? null);
      } catch (err) {
        setLibraryError(err instanceof Error ? err.message : 'Failed to load library status');
      } finally {
        setLibraryLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    void refreshLibraryStatus(true);
  }, [refreshLibraryStatus]);

  React.useEffect(() => {
    if (radioFeedback) pushAlert(radioFeedback);
  }, [pushAlert, radioFeedback]);

  React.useEffect(() => {
    if (spotifyFeedback) pushAlert(spotifyFeedback);
  }, [pushAlert, spotifyFeedback]);

  React.useEffect(() => {
    if (bridgeFeedback) pushAlert(bridgeFeedback);
  }, [bridgeFeedback, pushAlert]);

  React.useEffect(() => {
    if (libraryUploadFeedback) pushAlert(libraryUploadFeedback);
  }, [libraryUploadFeedback, pushAlert]);

  React.useEffect(() => {
    if (libraryDeleteFeedback) pushAlert(libraryDeleteFeedback);
  }, [libraryDeleteFeedback, pushAlert]);

  React.useEffect(() => {
    if (storageFeedback) pushAlert(storageFeedback);
  }, [pushAlert, storageFeedback]);

  React.useEffect(() => {
    if (customRadioFeedback) pushAlert(customRadioFeedback);
  }, [customRadioFeedback, pushAlert]);

  React.useEffect(() => {
    if (libraryMessage) pushAlert({ type: 'success', message: libraryMessage });
  }, [libraryMessage, pushAlert]);

  React.useEffect(() => {
    if (libraryError) pushAlert({ type: 'error', message: libraryError });
  }, [libraryError, pushAlert]);

  React.useEffect(() => {
    if (storageError) pushAlert({ type: 'error', message: storageError });
  }, [pushAlert, storageError]);

  React.useEffect(() => {
    if (customRadioError) pushAlert({ type: 'error', message: customRadioError });
  }, [customRadioError, pushAlert]);

  React.useEffect(() => {
    if (libraryCoversError) pushAlert({ type: 'error', message: libraryCoversError });
  }, [libraryCoversError, pushAlert]);

  React.useEffect(() => {
    if (!bridgeModalOpen) return;
    if (bridgeForm.provider !== 'applemusic') return;
    void refreshAppleMusicWidevine();
  }, [bridgeForm.provider, bridgeModalOpen, refreshAppleMusicWidevine]);

  const uploadAppleMusicWidevineFiles = React.useCallback(async (): Promise<void> => {
    if (appleMusicWidevineUploading) return;
    if (!appleMusicPrivateKeyFile && !appleMusicClientIdFile) {
      setSpotifyState({
        bridgeFeedback: { type: 'error', message: 'Select private_key.pem and/or client_id.bin before uploading.' },
      });
      return;
    }
    setAppleMusicWidevineUploading(true);
    try {
      let status: AppleMusicWidevineStatus | null = null;
      const now = Date.now();
      if (appleMusicPrivateKeyFile) {
        status = await uploadAppleMusicWidevinePrivateKey(appleMusicPrivateKeyFile);
        setAppleMusicWidevineUploadedAt((prev) => ({ ...prev, privateKey: now }));
      }
      if (appleMusicClientIdFile) {
        status = await uploadAppleMusicWidevineClientId(appleMusicClientIdFile);
        setAppleMusicWidevineUploadedAt((prev) => ({ ...prev, clientId: now }));
      }
      if (status) {
        setAppleMusicWidevineStatus(status);
      }
      // Always refresh after uploads to reflect missing/invalid remaining file(s).
      await refreshAppleMusicWidevine();
      setSpotifyState({
        bridgeFeedback: { type: 'success', message: 'Widevine files uploaded.' },
      });
      setAppleMusicPrivateKeyFile(null);
      setAppleMusicClientIdFile(null);
    } catch (err) {
      setSpotifyState({
        bridgeFeedback: { type: 'error', message: err instanceof Error ? err.message : 'Widevine upload failed' },
      });
    } finally {
      setAppleMusicWidevineUploading(false);
    }
  }, [
    appleMusicClientIdFile,
    appleMusicPrivateKeyFile,
    appleMusicWidevineUploading,
    refreshAppleMusicWidevine,
    setSpotifyState,
  ]);

  const refreshLibraryCovers = React.useCallback(async (withLoading = false): Promise<void> => {
    if (withLoading) {
      setLibraryCoversLoading(true);
      setLibraryCoversError(null);
    }
    try {
      const payload = await fetchLibraryStorageCovers('local', 0);
      setLibraryCovers(Array.isArray(payload.covers) ? payload.covers : []);
    } catch (err) {
      setLibraryCovers([]);
      setLibraryCoversError(err instanceof Error ? err.message : 'Failed to load library covers');
    } finally {
      setLibraryCoversLoading(false);
    }
  }, []);

  const scheduleLibraryCoverRefresh = React.useCallback((): void => {
    // Small libraries can finish before the status poll notices "scanning".
    window.setTimeout(() => {
      void refreshLibraryStatus(false);
      void refreshLibraryCovers(false);
    }, 2500);
    window.setTimeout(() => {
      void refreshLibraryStatus(false);
      void refreshLibraryCovers(false);
    }, 7000);
  }, [refreshLibraryCovers, refreshLibraryStatus]);

  React.useEffect(() => {
    void refreshLibraryCovers(true);
  }, [refreshLibraryCovers]);

  const refreshLibraryStorages = React.useCallback(async (): Promise<void> => {
    setStorageLoading(true);
    setStorageError(null);
    try {
      const payload = await fetchLibraryStorages();
      setLibraryStorages(sortStorages(Array.isArray(payload.storages) ? payload.storages : []));
    } catch (err) {
      setLibraryStorages([]);
      setStorageError(err instanceof Error ? err.message : 'Failed to load shares');
    } finally {
      setStorageLoading(false);
    }
  }, []);

  const handleDeleteLibraryStorage = React.useCallback(
    async (storageId: string): Promise<void> => {
      if (!storageId || deletingStorageId) return;
      const ok = await confirm({
        title: 'Remove library share?',
        message: 'This will remove the network share from the AudioServer library configuration.',
        confirmLabel: 'Remove',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
      setDeletingStorageId(storageId);
      try {
        await deleteLibraryStorage(storageId);
        await refreshLibraryStorages();
      } catch (err) {
        pushAlert({
          tone: 'error',
          title: 'Share removal failed',
          message: err instanceof Error ? err.message : 'Unable to remove library share.',
        });
      } finally {
        setDeletingStorageId(null);
      }
    },
    [confirm, deletingStorageId, pushAlert, refreshLibraryStorages],
  );

  React.useEffect(() => {
    void refreshLibraryStorages();
  }, [refreshLibraryStorages]);

  const refreshLibraryStorageDetails = React.useCallback(
    async (storages: LibraryStorage[]): Promise<void> => {
      if (storages.length === 0) {
        setLibraryStorageStats({});
        setLibraryStorageCovers({});
        return;
      }
      const statsMap: Record<string, StorageLibraryStats> = {};
      const coversMap: Record<string, LibraryCoverSample[]> = {};
      await Promise.all(
        storages.map(async (storage) => {
          try {
            const [status, covers] = await Promise.all([
              fetchLibraryStorageStatus(storage.id),
              fetchLibraryStorageCovers(storage.id, shareCoverSlots),
            ]);
            statsMap[storage.id] = {
              tracks: Number.isFinite(status.trackCount) ? Number(status.trackCount) : 0,
              albums: Number.isFinite(status.albumCount) ? Number(status.albumCount) : 0,
              artists: Number.isFinite(status.artistCount) ? Number(status.artistCount) : 0,
            };
            coversMap[storage.id] = Array.isArray(covers.covers) ? covers.covers : [];
          } catch {
            statsMap[storage.id] = { tracks: 0, albums: 0, artists: 0 };
            coversMap[storage.id] = [];
          }
        }),
      );
      setLibraryStorageStats(statsMap);
      setLibraryStorageCovers(coversMap);
    },
    [shareCoverSlots],
  );

  React.useEffect(() => {
    if (libraryStorages.length === 0) {
      setLibraryStorageStats({});
      setLibraryStorageCovers({});
      return;
    }
    void refreshLibraryStorageDetails(libraryStorages);
  }, [libraryStorages, refreshLibraryStorageDetails]);

  React.useEffect(() => {
    if (contentFilter !== 'library' || libraryStorages.length === 0) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void refreshLibraryStorageDetails(libraryStorages);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [contentFilter, libraryStorages, refreshLibraryStorageDetails]);

  const refreshCustomRadios = React.useCallback(async (): Promise<void> => {
    setCustomRadioLoading(true);
    setCustomRadioError(null);
    try {
      const payload = await fetchCustomRadioStations();
      setCustomRadios(Array.isArray(payload.stations) ? payload.stations : []);
    } catch (err) {
      setCustomRadios([]);
      setCustomRadioError(err instanceof Error ? err.message : 'Failed to load custom streams');
    } finally {
      setCustomRadioLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshCustomRadios();
  }, [refreshCustomRadios]);

  const openStorageModal = (storage?: LibraryStorage): void => {
    if (storage) {
      setStorageEditingId(storage.id);
      setStorageForm({
        name: storage.name ?? '',
        server: storage.server ?? '',
        folder: storage.folder ?? '',
        type: storage.type ?? 'cifs',
        username: storage.guest ? '' : storage.username ?? '',
        password: storage.guest ? '' : storage.password ?? '',
        guest: storage.guest === true,
        options: [
          'rw',
          'file_mode=0644',
          'dir_mode=0755',
          'iocharset=utf8',
          ...(storage.guest ? ['guest'] : storage.username ? [`username=${storage.username}`] : []),
          ...splitCifsOptions(storage.options ?? ''),
        ].join(','),
      });
      setStorageAdvancedOpen((storage.options ?? '').trim().length > 0);
    } else {
      setStorageEditingId(null);
      setStorageForm(createEmptyStorageForm());
      setStorageAdvancedOpen(false);
    }
    setStorageModalOpen(true);
    setStorageFeedback(null);
  };

  const closeStorageModal = (resetFeedback = true): void => {
    setStorageModalOpen(false);
    if (resetFeedback) {
      setStorageFeedback(null);
    }
    setStorageEditingId(null);
    setStorageAdvancedOpen(false);
    setStorageForm(createEmptyStorageForm());
  };

  const openCustomRadioModal = (): void => {
    setCustomRadioModalOpen(true);
    setCustomRadioFeedback(null);
  };

  const closeCustomRadioModal = (resetFeedback = true): void => {
    setCustomRadioModalOpen(false);
    if (resetFeedback) {
      setCustomRadioFeedback(null);
    }
    setCustomRadioForm(createEmptyCustomRadioForm());
  };

  const openBridgeModal = (): void => {
    setSpotifyState({
      bridgeModalOpen: true,
      bridgeFeedback: null,
      bridgeEditingId: null,
      bridgeEditingLabel: null,
    });
  };

  const openLineInModal = (input?: LineInInputConfig): void => {
    if (input) {
      const rawSource = input.source ?? {};
      const sourceRecord = rawSource as Record<string, unknown>;
      const sendspinClientId = typeof sourceRecord.clientId === 'string' ? sourceRecord.clientId : '';
      const bridgeId = typeof sourceRecord.bridge_id === 'string' ? sourceRecord.bridge_id : '';
      const captureDeviceId = typeof sourceRecord.capture_device === 'string' ? sourceRecord.capture_device : '';
      const ingestCodec =
        typeof sourceRecord.codec === 'string'
          ? sourceRecord.codec
          : typeof sourceRecord.ingest_codec === 'string'
            ? sourceRecord.ingest_codec
            : '';
      const ingestChannels =
        typeof sourceRecord.channels === 'number'
          ? String(sourceRecord.channels)
          : typeof sourceRecord.channels === 'string'
            ? sourceRecord.channels
            : typeof sourceRecord.ingest_channels === 'number'
              ? String(sourceRecord.ingest_channels)
              : typeof sourceRecord.ingest_channels === 'string'
                ? sourceRecord.ingest_channels
                : '';
      const ingestBitDepth =
        typeof sourceRecord.bit_depth === 'number'
          ? String(sourceRecord.bit_depth)
          : typeof sourceRecord.bit_depth === 'string'
            ? sourceRecord.bit_depth
            : typeof sourceRecord.ingest_bit_depth === 'number'
              ? String(sourceRecord.ingest_bit_depth)
              : typeof sourceRecord.ingest_bit_depth === 'string'
                ? sourceRecord.ingest_bit_depth
                : '';
      const ingestSampleRate =
        typeof sourceRecord.sample_rate === 'number'
          ? String(sourceRecord.sample_rate)
          : typeof sourceRecord.sample_rate === 'string'
            ? sourceRecord.sample_rate
            : typeof sourceRecord.ingest_sample_rate === 'number'
              ? String(sourceRecord.ingest_sample_rate)
              : typeof sourceRecord.ingest_sample_rate === 'string'
                ? sourceRecord.ingest_sample_rate
                : '';
      const ingestResampler =
        typeof sourceRecord.ingest_resampler === 'string' ? sourceRecord.ingest_resampler : 'sinc-fast';
      const vadThresholdDb =
        typeof sourceRecord.vad_threshold_db === 'number' ? String(sourceRecord.vad_threshold_db) : '';
      const vadHoldMs =
        typeof sourceRecord.vad_hold_ms === 'number' ? String(sourceRecord.vad_hold_ms) : '';
      const autoPlayZoneId =
        typeof input.autoPlayZoneId === 'number' && Number.isFinite(input.autoPlayZoneId)
          ? String(Math.floor(input.autoPlayZoneId))
          : '';
      setLineInEditingId(input.id ?? null);
      const nextForm: LineInFormState = {
        name: input.name ?? '',
        iconType: typeof input.iconType === 'number' ? input.iconType : LineInIconType.CdPlayer,
        sourceType: input.source?.type ?? 'bridge',
        metadataEnabled: typeof input.metadataEnabled === 'boolean' ? input.metadataEnabled : true,
        autoPlayZoneId,
        draftId: input.id ?? createLineInId(),
        sendspinClientId,
        bridgeId,
        captureDeviceId,
        ingestSampleRate,
        ingestChannels,
        ingestBitDepth,
        ingestCodec,
        ingestResampler,
        vadThresholdDb,
        vadHoldMs,
      };
      setLineInForm(nextForm.sourceType === 'sendspin' ? applySendspinDefaults(nextForm) : nextForm);
    } else {
      setLineInEditingId(null);
      setLineInForm(createEmptyLineInForm());
    }
    setLineInModalOpen(true);
  };

  const openBridgeEditModal = (bridge: SpotifyBridgeConfig): void => {
    setSpotifyState({
      bridgeEditingId: bridge.id,
      bridgeEditingLabel: bridge.label ?? bridge.id,
      bridgeForm: {
        provider: (bridge.provider?.toLowerCase() as BridgeFormState['provider']) || 'musicassistant',
        host: bridge.host ?? '127.0.0.1',
        port: bridge.port ?? 8095,
        apiKey: bridge.apiKey ?? '',
        userToken: bridge.userToken ?? '',
        ytmusicCookie: bridge.ytmusicCookie ?? '',
        deezerArl: bridge.deezerArl ?? '',
        tidalAccessToken: bridge.tidalAccessToken ?? '',
        tidalCountryCode: bridge.tidalCountryCode ?? 'US',
        youtubeApiKey: bridge.youtubeApiKey ?? '',
        mode: bridge.mode === 'sink' ? 'sink' : 'source',
      },
      bridgeFeedback: null,
      bridgeModalOpen: true,
    });
  };

  const closeBridgeModal = (resetFeedback = true): void => {
    setSpotifyState({
      bridgeModalOpen: false,
      bridgeFeedback: resetFeedback ? null : bridgeFeedback,
      bridgeForm: createEmptyBridgeForm(),
      bridgeEditingId: null,
      bridgeEditingLabel: null,
    });
  };

  const closeLineInModal = (): void => {
    setLineInModalOpen(false);
    setLineInEditingId(null);
    setLineInForm(createEmptyLineInForm());
  };

  React.useEffect(() => {
    if (libraryStatus !== 1) return undefined;
    const timer = window.setInterval(() => {
      void refreshLibraryStatus(false);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [libraryStatus, refreshLibraryStatus]);

  React.useEffect(() => {
    const prev = libraryStatusRef.current;
    libraryStatusRef.current = libraryStatus;
    if (prev === 1 && libraryStatus !== 1) {
      void refreshLibraryCovers(false);
    }
  }, [libraryStatus, refreshLibraryCovers]);

  const handleSaveRadio = async (): Promise<void> => {
    if (radioSaving) return;
    setRadioState({ saving: true, feedback: null });
    try {
      const trimmed = radioUsername.trim();
      await updateContentConfig({
        radio: { tuneInUsername: trimmed || null },
      });
      setRadioState({
        username: trimmed,
        initialUsername: trimmed,
        feedback: { type: 'success', message: 'Radio content saved' },
      });
      await validateTuneIn(trimmed);
    } catch (err) {
      setRadioState({
        feedback: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to save radio content',
        },
      });
    } finally {
      setRadioState({ saving: false });
    }
  };

  const handleSaveSpotify = async (): Promise<void> => {
    if (!spotifyDirty || spotifySaving) return;
    setSpotifyState({ saving: true, feedback: null });
    try {
      await updateContentConfig({
        spotify: {
          clientId: spotifyClientId.trim() || null,
          cacheEnabled: spotifyCacheEnabled,
          cacheSizeMb: spotifyCacheSizeMb,
        },
      });
      setSpotifyState({
        initialClientId: spotifyClientId,
        initialCacheEnabled: spotifyCacheEnabled,
        initialCacheSizeMb: spotifyCacheSizeMb,
        feedback: { type: 'success', message: 'Spotify content saved' },
      });
    } catch (err) {
      setSpotifyState({
        feedback: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to save Spotify content',
        },
      });
    } finally {
      setSpotifyState({ saving: false });
    }
  };

  const stickyAction = React.useMemo(() => {
    if (modalOpen) return null;
    if (contentFilter === 'radio' && radioDirty) {
      return {
        label: 'Save radio',
        busy: radioSaving,
        onClick: () => void handleSaveRadio(),
      };
    }
    if (contentFilter === 'spotify' && spotifyDirty) {
      return {
        label: 'Save Spotify',
        busy: spotifySaving,
        onClick: () => void handleSaveSpotify(),
      };
    }
    return null;
  }, [contentFilter, modalOpen, radioDirty, radioSaving, spotifyDirty, spotifySaving]);

  const handleDeleteSpotifyAccount = async (accountKey: string): Promise<void> => {
    if (!accountKey || deletingAccountId === accountKey) return;
    setSpotifyState({ deletingAccountId: accountKey, feedback: null });
    try {
      await deleteSpotifyAccount(accountKey);
      setSpotifyState((prev) => ({
        accounts: prev.accounts.filter((account) => resolveAccountKey(account) !== accountKey),
        feedback: { type: 'success', message: 'Spotify account removed' },
      }));
    } catch (err) {
      setSpotifyState({
        feedback: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to remove Spotify account',
        },
      });
    } finally {
      setSpotifyState({ deletingAccountId: null });
    }
  };

  const handleAddSpotifyAccount = async (): Promise<void> => {
    if (addingSpotifyAccount) return;
    setSpotifyState({ addingAccount: true, feedback: null });
    try {
      const { link } = await fetchSpotifyAuthLink();
      if (!link) {
        throw new Error('No auth link available');
      }
      window.open(link, '_blank', 'noopener,noreferrer');
      setSpotifyState({
        feedback: {
          type: 'success',
          message: 'Follow the Spotify login flow to complete account linking.',
        },
      });
      scheduleSpotifyAccountRefresh();
    } catch (err) {
      setSpotifyState({
        feedback: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to start Spotify login',
        },
      });
    } finally {
      setSpotifyState({ addingAccount: false });
    }
  };

  const handleLibraryRescan = async (): Promise<void> => {
    setLibraryActionPending(true);
    setLibraryMessage(null);
    setLibraryError(null);
    try {
      await triggerLibraryRescan();
      setLibraryMessage('Library rescan started. New tracks will appear shortly.');
      await refreshLibraryStatus(false);
      scheduleLibraryCoverRefresh();
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : 'Failed to trigger rescan');
    } finally {
      setLibraryActionPending(false);
    }
  };

  const handleLibraryUploadFiles = async (files: DroppedUpload[]): Promise<void> => {
    if (libraryUploading) return;
    const audioFiles = files.filter((entry) => isAudioFilename(entry.file.name));
    if (audioFiles.length === 0) {
      setLibraryUploadFeedback({
        type: 'error',
        message: 'No supported audio files found.',
      });
      return;
    }
    setLibraryUploading(true);
    setLibraryUploadFeedback(null);
    setLibraryError(null);
    try {
      for (const entry of audioFiles) {
        const base64 = await fileToBase64(entry.file);
        const relativePath = normalizeRelativePath(
          entry.relativePath ?? entry.file.webkitRelativePath,
        );
        await uploadLibraryAudio(entry.file.name, base64, relativePath);
      }
      const skipped = files.length - audioFiles.length;
      const suffix = skipped > 0 ? ` (${skipped} skipped)` : '';
      setLibraryUploadFeedback({
        type: 'success',
        message: `Uploaded ${audioFiles.length} file${audioFiles.length === 1 ? '' : 's'}${suffix}. Library rescan started; new tracks will appear shortly.`,
      });
      void refreshLibraryStatus(true);
      scheduleLibraryCoverRefresh();
    } catch (err) {
      setLibraryUploadFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to upload audio',
      });
    } finally {
      setLibraryUploading(false);
    }
  };

  const formatLibraryDeleteMessage = (
    result?: { deletedTracks?: number; deletedFiles?: number; missingFiles?: number },
  ): string => {
    const deletedTracks = Number(result?.deletedTracks ?? 0);
    const deletedFiles = Number(result?.deletedFiles ?? 0);
    const missingFiles = Number(result?.missingFiles ?? 0);
    return `Album removed: ${deletedTracks} track${deletedTracks === 1 ? '' : 's'}, ${deletedFiles} file${
      deletedFiles === 1 ? '' : 's'
    } deleted${missingFiles > 0 ? `, ${missingFiles} already missing` : ''}.`;
  };

  const handleDeleteLibraryAlbum = async (cover: LibraryCoverSample): Promise<void> => {
    if (!cover?.id || libraryDeletingAlbumId) return;
    const ok = await confirm({
      title: 'Delete album from library?',
      message: 'This removes all album tracks from disk and deletes them from the local library index.',
      confirmLabel: 'Delete album',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    setLibraryDeletingAlbumId(cover.id);
    setLibraryDeleteFeedback(null);
    try {
      const payload = await deleteLibraryAlbum(cover.id);
      setLibraryDeleteFeedback({ type: 'success', message: formatLibraryDeleteMessage(payload.result) });
      await refreshLibraryStatus(false);
      await refreshLibraryCovers(false);
    } catch (err) {
      setLibraryDeleteFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to remove album' });
    } finally {
      setLibraryDeletingAlbumId(null);
    }
  };

  const handleSaveLibraryStorage = async (): Promise<void> => {
    if (storageSubmitting || !storageFormValid) return;
    setStorageSubmitting(true);
    setStorageFeedback(null);
    const previous = storageEditingId ? libraryStorages.find((entry) => entry.id === storageEditingId) : null;
    const usernameInput = storageForm.username.trim();
    const passwordInput = storageForm.password.trim();
    const options = extractExtraCifsOptions(storageForm.options, storageForm).join(',');
    const draftPayload = {
      name: storageForm.name.trim(),
      server: storageForm.server.trim(),
      folder: storageForm.folder.trim(),
      type: 'cifs',
      guest: storageForm.guest,
      username: storageForm.guest ? undefined : usernameInput || previous?.username || undefined,
      password: storageForm.guest ? undefined : passwordInput || previous?.password || undefined,
      options: options.trim() || undefined,
    };
    try {
      const payload = storageEditingId
        ? await (async () => {
            await deleteLibraryStorage(storageEditingId);
            try {
              return await createLibraryStorage({ ...draftPayload, id: storageEditingId });
            } catch (createErr) {
              if (previous) {
                try {
                  await createLibraryStorage({
                    id: previous.id,
                    name: previous.name,
                    server: previous.server,
                    folder: previous.folder,
                    type: previous.type || 'cifs',
                    guest: previous.guest,
                    username: previous.guest ? undefined : previous.username,
                    password: previous.guest ? undefined : previous.password,
                    options: previous.options,
                  });
                } catch {
                  // Best effort rollback; if this fails we still surface the original error.
                }
              }
              throw createErr;
            }
          })()
        : await createLibraryStorage(draftPayload);
      setLibraryStorages((prev) => {
        const filtered = prev.filter((entry) => entry.id !== payload.storage.id);
        return sortStorages([...filtered, payload.storage]);
      });
      setStorageFeedback({
        type: 'success',
        message: storageEditingId ? 'Share updated successfully' : 'Share added successfully',
      });
      setStorageError(null);
      closeStorageModal(false);
    } catch (err) {
      setStorageFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : storageEditingId ? 'Failed to update share' : 'Failed to add share',
      });
      await refreshLibraryStorages();
    } finally {
      setStorageSubmitting(false);
    }
  };

  const updateStorageForm = (patch: Partial<StorageFormState>): void => {
    setStorageForm((prev) => ({ ...prev, ...patch }));
  };
  const updateCustomRadioForm = (patch: Partial<CustomRadioFormState>): void => {
    setCustomRadioForm((prev) => ({ ...prev, ...patch }));
  };
  const updateBridgeForm = (patch: Partial<BridgeFormState>): void => {
    setSpotifyState((prev) => ({ bridgeForm: { ...prev.bridgeForm, ...patch } }));
  };

  const fileToBase64 = async (file: File): Promise<string> => {
    const buffer = await file.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buffer);
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return window.btoa(binary);
  };

  const handleDropFiles = async (dataTransfer: DataTransfer): Promise<void> => {
    const files = await collectFilesFromDataTransfer(dataTransfer);
    if (files.length === 0) {
      setLibraryUploadFeedback({ type: 'error', message: 'No files detected in drop.' });
      return;
    }
    await handleLibraryUploadFiles(files);
  };

  const handleCustomRadioAdd = async (): Promise<void> => {
    if (customRadioSubmitting || !customRadioFormValid) return;
    setCustomRadioSubmitting(true);
    setCustomRadioFeedback(null);
    try {
      const station = await createCustomRadioStation({
        name: customRadioForm.name.trim(),
        stream: customRadioForm.stream.trim(),
        coverurl: customRadioForm.coverurl.trim() || undefined,
      });
      setCustomRadios((prev) => [...prev, station]);
      setCustomRadioFeedback({ type: 'success', message: 'Station added' });
      setCustomRadioForm(createEmptyCustomRadioForm());
      closeCustomRadioModal(false);
    } catch (err) {
      setCustomRadioFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to add stream',
      });
    } finally {
      setCustomRadioSubmitting(false);
    }
  };

  const handleCustomRadioDelete = async (id: string): Promise<void> => {
    if (!id) return;
    setCustomRadioFeedback(null);
    try {
      await deleteCustomRadioStation(id);
      setCustomRadios((prev) => prev.filter((station) => station.id !== id));
      setCustomRadioFeedback({ type: 'success', message: 'Station removed' });
    } catch (err) {
      setCustomRadioFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to remove stream',
      });
    }
  };

  const handleBridgeAdd = async (): Promise<void> => {
    if (bridgeSubmitting || !bridgeFormValid) return;
    setSpotifyState({ bridgeSubmitting: true, bridgeFeedback: null });
    const provider = bridgeForm.provider.toLowerCase() as BridgeFormState['provider'];
    const payload: CreateSpotifyBridgePayload = {
      provider,
    };
    if (bridgeEditingId) {
      payload.id = bridgeEditingId;
      if (bridgeEditingLabel) payload.label = bridgeEditingLabel;
    }
    if (provider === 'musicassistant') {
      payload.host = bridgeForm.host.trim() || '127.0.0.1';
      payload.port =
        typeof bridgeForm.port === 'number' && Number.isFinite(bridgeForm.port) && bridgeForm.port > 0
          ? Math.round(bridgeForm.port)
          : 8095;
      payload.apiKey = bridgeForm.apiKey.trim();
      payload.mode = bridgeForm.mode === 'sink' ? 'sink' : 'source';
    }
    if (provider === 'applemusic') {
      if (bridgeForm.userToken.trim()) payload.userToken = bridgeForm.userToken.trim();
    }
    if (provider === 'ytmusic') {
      if (bridgeForm.ytmusicCookie.trim()) payload.ytmusicCookie = bridgeForm.ytmusicCookie.trim();
    }
    if (provider === 'deezer') {
      if (bridgeForm.deezerArl.trim()) payload.deezerArl = bridgeForm.deezerArl.trim();
    }
    if (provider === 'tidal') {
      if (bridgeForm.tidalAccessToken.trim()) {
        payload.tidalAccessToken = bridgeForm.tidalAccessToken.trim();
      }
      if (bridgeForm.tidalCountryCode.trim()) {
        payload.tidalCountryCode = bridgeForm.tidalCountryCode.trim().toUpperCase();
      }
    }
    if (provider === 'youtube') {
      if (bridgeForm.youtubeApiKey.trim()) payload.youtubeApiKey = bridgeForm.youtubeApiKey.trim();
    }
    try {
      const { bridge } = await createSpotifyBridge(payload);
      const normalized = normalizeBridge(bridge);
      setSpotifyState((prev) => ({
        bridges: [
          ...prev.bridges.filter((b) => (b.id || '').toLowerCase() !== normalized.id.toLowerCase()),
          normalized,
        ],
        bridgeFeedback: {
          type: 'success',
          message: bridgeEditingId ? 'Bridge updated' : 'Bridge added',
        },
      }));
      closeBridgeModal(false);
    } catch (err) {
      setSpotifyState({
        bridgeFeedback: {
          type: 'error',
          message: err instanceof Error ? err.message : bridgeEditingId ? 'Failed to update bridge' : 'Failed to add bridge',
        },
      });
    } finally {
      setSpotifyState({ bridgeSubmitting: false });
    }
  };

  const handleBridgeDelete = async (id: string): Promise<void> => {
    if (!id || bridgeDeletingId === id) return;
    setSpotifyState({ bridgeDeletingId: id, bridgeFeedback: null });
    try {
      await deleteSpotifyBridge(id);
      setSpotifyState((prev) => ({
        bridges: prev.bridges.filter((bridge) => bridge.id !== id),
        bridgeFeedback: { type: 'success', message: 'Bridge removed' },
      }));
    } catch (err) {
      setSpotifyState({
        bridgeFeedback: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to remove bridge',
        },
      });
    } finally {
      setSpotifyState({ bridgeDeletingId: null });
    }
  };

  const persistLineInInputs = React.useCallback(
    async (inputs: LineInInputConfig[]): Promise<void> => {
      await updateInputsConfig({
        lineIn: {
          inputs: inputs.map((entry) => ({
            id: entry.id,
            name: entry.name,
            iconType: entry.iconType,
            metadataEnabled: entry.metadataEnabled,
            autoPlayZoneId: entry.autoPlayZoneId,
            source: entry.source ?? {},
          })),
        },
      });
    },
    [],
  );

  const lineInBridgeRefreshInFlight = React.useRef(false);

  const refreshLineInBridges = React.useCallback(async (): Promise<void> => {
    if (lineInBridgeRefreshInFlight.current) return;
    lineInBridgeRefreshInFlight.current = true;
    setLineInBridgesError(null);
    const controller = new AbortController();
    let timedOut = false;
    const watchdog = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
      lineInBridgeRefreshInFlight.current = false;
      setLineInBridgesError('Bridge refresh timed out.');
    }, 5000);
    try {
      const bridges = await fetchLineInBridges(controller.signal);
      if (!timedOut) {
        setLineInBridges(bridges);
      }
    } catch (err) {
      if (!timedOut) {
        setLineInBridges([]);
        if (err instanceof Error && err.name === 'AbortError') {
          setLineInBridgesError('Bridge refresh timed out.');
        } else {
          setLineInBridgesError(err instanceof Error ? err.message : 'Unable to load bridges.');
        }
      }
    } finally {
      if (!timedOut) {
        window.clearTimeout(watchdog);
        lineInBridgeRefreshInFlight.current = false;
      }
    }
  }, []);

  const handleLineInSave = React.useCallback(async (): Promise<void> => {
    if (lineInSubmitting) return;
    const name = lineInForm.name.trim();
    if (!name) return;
    if (lineInForm.sourceType === 'sendspin' && !lineInForm.sendspinClientId.trim()) return;
    if (lineInForm.sourceType === 'bridge' && !lineInForm.bridgeId.trim()) {
      pushAlert({
        tone: 'error',
        title: 'Line-in update failed',
        message: 'Select a bridge before saving this line-in input.',
      });
      return;
    }
    setLineInSubmitting(true);
    try {
      const parsedAutoPlayZoneId = parseNumberOrNull(lineInForm.autoPlayZoneId);
      const autoPlayZoneId =
        lineInForm.sourceType === 'sendspin' && parsedAutoPlayZoneId != null && parsedAutoPlayZoneId > 0
          ? Math.floor(parsedAutoPlayZoneId)
          : undefined;
      const nextInputs = [...lineInInputs];
      if (lineInEditingId) {
        const idx = nextInputs.findIndex((entry) => entry.id === lineInEditingId);
        const nextSource: Record<string, unknown> = {
          ...(nextInputs[idx]?.source ?? {}),
          type: lineInForm.sourceType,
        };
        if (lineInForm.sourceType === 'sendspin' && lineInForm.sendspinClientId.trim()) {
          nextSource.clientId = lineInForm.sendspinClientId.trim();
          const threshold = parseNumberOrNull(lineInForm.vadThresholdDb);
          const holdMs = parseNumberOrNull(lineInForm.vadHoldMs);
          const ingestSampleRate = parseNumberOrNull(lineInForm.ingestSampleRate);
          const ingestChannels = parseNumberOrNull(lineInForm.ingestChannels);
          const ingestBitDepth = parseNumberOrNull(lineInForm.ingestBitDepth);
          const ingestCodec = lineInForm.ingestCodec.trim();
          if (ingestSampleRate != null && ingestSampleRate > 0) {
            nextSource.sample_rate = ingestSampleRate;
          } else {
            delete nextSource.sample_rate;
          }
          if (ingestChannels != null && ingestChannels > 0) {
            nextSource.channels = ingestChannels;
          } else {
            delete nextSource.channels;
          }
          if (ingestBitDepth != null && ingestBitDepth > 0) {
            nextSource.bit_depth = ingestBitDepth;
          } else {
            delete nextSource.bit_depth;
          }
          if (ingestCodec) {
            nextSource.codec = ingestCodec;
          } else {
            delete nextSource.codec;
          }
          if (threshold != null) {
            nextSource.vad_threshold_db = threshold;
          } else {
            delete nextSource.vad_threshold_db;
          }
          if (holdMs != null) {
            nextSource.vad_hold_ms = holdMs;
          } else {
            delete nextSource.vad_hold_ms;
          }
          delete nextSource.bridge_id;
          delete nextSource.capture_device;
          delete nextSource.ingest_resampler;
          delete nextSource.ingest_sample_rate;
          delete nextSource.ingest_channels;
          delete nextSource.ingest_bit_depth;
          delete nextSource.ingest_codec;
        } else if ('clientId' in nextSource) {
          delete nextSource.clientId;
        }
        if (lineInForm.sourceType === 'bridge') {
          const threshold = parseNumberOrDefault(lineInForm.vadThresholdDb, -45);
          const holdMs = parseNumberOrDefault(lineInForm.vadHoldMs, 2000);
          const ingestSampleRate = parseNumberOrDefault(lineInForm.ingestSampleRate, 0);
          nextSource.bridge_id = lineInForm.bridgeId.trim();
          if (lineInForm.captureDeviceId.trim()) {
            nextSource.capture_device = lineInForm.captureDeviceId.trim();
          } else {
            delete nextSource.capture_device;
          }
          if (ingestSampleRate > 0) {
            nextSource.ingest_sample_rate = ingestSampleRate;
          } else {
            delete nextSource.ingest_sample_rate;
          }
          if (lineInForm.ingestResampler.trim()) {
            nextSource.ingest_resampler = lineInForm.ingestResampler.trim();
          } else {
            delete nextSource.ingest_resampler;
          }
          nextSource.vad_threshold_db = threshold;
          nextSource.vad_hold_ms = holdMs;
          delete nextSource.sample_rate;
          delete nextSource.channels;
          delete nextSource.bit_depth;
          delete nextSource.codec;
        } else if (lineInForm.sourceType !== 'sendspin') {
          delete nextSource.vad_threshold_db;
          delete nextSource.vad_hold_ms;
          delete nextSource.bridge_id;
          delete nextSource.capture_device;
          delete nextSource.ingest_sample_rate;
          delete nextSource.ingest_resampler;
          delete nextSource.sample_rate;
          delete nextSource.channels;
          delete nextSource.bit_depth;
          delete nextSource.codec;
        }
        const nextEntry: LineInInputConfig = {
          id: lineInEditingId,
          name,
          iconType: lineInForm.iconType ?? LineInIconType.CdPlayer,
          metadataEnabled: lineInForm.metadataEnabled,
          autoPlayZoneId,
          source: nextSource,
        };
        if (idx >= 0) {
          nextInputs[idx] = nextEntry;
        } else {
          nextInputs.push(nextEntry);
        }
      } else {
        const nextId = lineInForm.draftId || createLineInId();
        const nextSource: Record<string, unknown> = { type: lineInForm.sourceType };
        if (lineInForm.sourceType === 'sendspin' && lineInForm.sendspinClientId.trim()) {
          nextSource.clientId = lineInForm.sendspinClientId.trim();
          const threshold = parseNumberOrNull(lineInForm.vadThresholdDb);
          const holdMs = parseNumberOrNull(lineInForm.vadHoldMs);
          const ingestSampleRate = parseNumberOrNull(lineInForm.ingestSampleRate);
          const ingestChannels = parseNumberOrNull(lineInForm.ingestChannels);
          const ingestBitDepth = parseNumberOrNull(lineInForm.ingestBitDepth);
          const ingestCodec = lineInForm.ingestCodec.trim();
          if (ingestSampleRate != null && ingestSampleRate > 0) {
            nextSource.sample_rate = ingestSampleRate;
          }
          if (ingestChannels != null && ingestChannels > 0) {
            nextSource.channels = ingestChannels;
          }
          if (ingestBitDepth != null && ingestBitDepth > 0) {
            nextSource.bit_depth = ingestBitDepth;
          }
          if (ingestCodec) {
            nextSource.codec = ingestCodec;
          }
          if (threshold != null) {
            nextSource.vad_threshold_db = threshold;
          }
          if (holdMs != null) {
            nextSource.vad_hold_ms = holdMs;
          }
        }
        if (lineInForm.sourceType === 'bridge') {
          const threshold = parseNumberOrDefault(lineInForm.vadThresholdDb, -45);
          const holdMs = parseNumberOrDefault(lineInForm.vadHoldMs, 2000);
          const ingestSampleRate = parseNumberOrDefault(lineInForm.ingestSampleRate, 0);
          nextSource.bridge_id = lineInForm.bridgeId.trim();
          if (lineInForm.captureDeviceId.trim()) {
            nextSource.capture_device = lineInForm.captureDeviceId.trim();
          }
          if (ingestSampleRate > 0) {
            nextSource.ingest_sample_rate = ingestSampleRate;
          }
          if (lineInForm.ingestResampler.trim()) {
            nextSource.ingest_resampler = lineInForm.ingestResampler.trim();
          }
          nextSource.vad_threshold_db = threshold;
          nextSource.vad_hold_ms = holdMs;
        }
        nextInputs.push({
          id: nextId,
          name,
          iconType: lineInForm.iconType ?? LineInIconType.CdPlayer,
          metadataEnabled: lineInForm.metadataEnabled,
          autoPlayZoneId,
          source: nextSource,
        });
      }
      await persistLineInInputs(nextInputs);
      setLineInInputs(nextInputs);
      closeLineInModal();
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Line-in update failed',
        message: err instanceof Error ? err.message : 'Unable to update line-in inputs.',
      });
    } finally {
      setLineInSubmitting(false);
    }
  }, [closeLineInModal, lineInEditingId, lineInForm, lineInInputs, lineInSubmitting, persistLineInInputs, pushAlert]);

  const handleSendspinDiscovery = React.useCallback(async (): Promise<void> => {
    if (sendspinLoading) return;
    setSendspinLoading(true);
    setSendspinError(null);
    try {
      const clients = await discoverSendspinSources();
      setSendspinClients(clients);
      if (!clients.length) {
        setSendspinError('No Sendspin clients found.');
      }
    } catch (err) {
      setSendspinClients([]);
      setSendspinError(err instanceof Error ? err.message : 'Discovery failed');
    } finally {
      setSendspinLoading(false);
    }
  }, [sendspinLoading]);

  React.useEffect(() => {
    const needsSendspin = contentFilter === 'linein' || (lineInModalOpen && lineInForm.sourceType === 'sendspin');
    if (!needsSendspin) return;
    void handleSendspinDiscovery();
    const timer = window.setInterval(() => {
      void handleSendspinDiscovery();
    }, SENDSPIN_STATUS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [contentFilter, lineInModalOpen, lineInForm.sourceType, lineInInputs, handleSendspinDiscovery]);

  React.useEffect(() => {
    if (contentFilter !== 'linein' && !lineInModalOpen) return;
    void refreshLineInBridges();
    const timer = window.setInterval(() => {
      void refreshLineInBridges();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [contentFilter, lineInModalOpen, refreshLineInBridges]);

  React.useEffect(() => {
    if (contentFilter !== 'linein' || !lineInInputs.length) {
      return;
    }
    let isActive = true;
    const pollStatus = async () => {
      const results = await Promise.all(
        lineInInputs.map(async (input) => {
          const inputId = input.id ?? '';
          if (!inputId) return null;
          return await fetchLineInBridgeStatus(inputId);
        }),
      );
      if (!isActive) return;
      setLineInStatuses((prev) => {
        const next = { ...prev };
        for (const item of results) {
          if (item?.linein_id) {
            next[item.linein_id] = item;
          }
        }
        return next;
      });
    };
    void pollStatus();
    const timer = window.setInterval(pollStatus, LINEIN_STATUS_POLL_MS);
    return () => {
      isActive = false;
      window.clearInterval(timer);
    };
  }, [contentFilter, lineInInputs]);

  const handleLineInRemove = React.useCallback(
    async (inputId: string, inputName?: string): Promise<void> => {
      if (!inputId && !inputName) return;
      const nextInputs = lineInInputs.filter((entry) => {
        if (inputId) return entry.id !== inputId;
        return entry.name !== inputName;
      });
      try {
        await persistLineInInputs(nextInputs);
        setLineInInputs(nextInputs);
      } catch (err) {
        pushAlert({
          tone: 'error',
          title: 'Line-in update failed',
          message: err instanceof Error ? err.message : 'Unable to remove line-in input.',
        });
      }
    },
    [lineInInputs, persistLineInInputs, pushAlert],
  );

  if (loading) {
    return (
      <div className="content-layout">
        <div className="content-shell panel shell-glass">
          <InlineState kind="loading" title="Loading content" message="Fetching AudioServer sources and configuration…" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="content-layout">
        <div className="content-shell panel shell-glass">
          <InlineState
            kind="error"
            title="Content unavailable"
            message={error}
            action={{ label: 'Retry', onClick: () => void refreshContent() }}
          />
        </div>
      </div>
    );
  }

  const statusMeta = formatScanStatus(libraryStatus);
  const renderHeroStatValue = (value: number | null, loadingState: boolean): string => {
    if (loadingState) return '…';
    if (value == null) return '–';
    return value.toString();
  };
  const heroStats = [
    { label: 'Custom streams', value: customRadios.length, loading: customRadioLoading },
    {
      label: 'Library tracks',
      value: libraryTrackCount ?? 0,
      loading: libraryLoading || libraryTrackCount == null,
    },
    { label: 'Spotify accounts', value: spotifyAccounts.length, loading: false },
    {
      label: 'Active bridges',
      value: spotifyBridges.filter((bridge) => bridge.enabled !== false).length,
      loading: false,
    },
  ];
  const hasSpotifyClientId = spotifyClientId.trim().length > 0;
  const clientIdStatusLabel = hasSpotifyClientId ? 'Client ID set' : 'Client ID required';
  const tuneInStatusLabel = (() => {
    switch (radioValidationStatus) {
      case 'checking':
        return 'Checking';
      case 'valid':
        return 'Verified';
      case 'invalid':
        return 'Not found';
      case 'error':
        return 'Error';
      default:
        return '';
    }
  })();
  const tuneInStatusTone =
    radioValidationStatus === 'valid' || radioValidationStatus === 'checking'
      ? 'active'
      : radioValidationStatus === 'invalid'
        ? 'warn'
        : radioValidationStatus === 'error'
          ? 'error'
          : 'idle';
  const widevineStatus = appleMusicWidevineStatus?.status ?? 'error';
  const widevineTone =
    appleMusicWidevineLoading
      ? 'idle'
      : widevineStatus === 'valid'
        ? 'active'
        : widevineStatus === 'missing' || widevineStatus === 'invalid'
          ? 'warn'
          : widevineStatus === 'error'
            ? 'error'
            : 'idle';
  const widevineLabel =
    appleMusicWidevineLoading
      ? 'Checking…'
      : widevineStatus === 'valid'
        ? 'Widevine ready'
        : widevineStatus === 'missing'
          ? 'Widevine missing files'
          : widevineStatus === 'invalid'
            ? 'Widevine files invalid'
        : 'Widevine check failed';

  const widevineFiles = appleMusicWidevineStatus?.files;
  const formatBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
    return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  };
  const showUploadedBadge = (ts: number): boolean => ts > 0 && Date.now() - ts < 60_000;
  const visibleSpotifyAccounts = spotifyAccounts.filter(
    (account) =>
      resolveAccountKey(account) ||
      account.displayName ||
      account.name ||
      account.user ||
      account.email,
  );
  const visibleLibraryCovers = libraryCovers;
  const libraryCoverPlaceholderCount = libraryCoversLoading
    ? Math.max(libraryCoverSlots - visibleLibraryCovers.length, 0)
    : 0;

  return (
    <div className="content-layout">
      <div className="content-shell panel shell-glass">
        <ContentHero heroStats={heroStats} renderHeroStatValue={renderHeroStatValue} />
        <ContentFilterBar contentFilter={contentFilter} onChange={setContentFilter} />
        {stickyAction && typeof document !== 'undefined'
          ? createPortal(
              <div className="sticky-actionbar" role="region" aria-label="Unsaved changes">
                <span className="form-status is-dirty" aria-live="polite">
                  Unsaved changes
                </span>
                <button type="button" className="primary" onClick={stickyAction.onClick} disabled={stickyAction.busy}>
                  {stickyAction.busy ? 'Saving…' : stickyAction.label}
                </button>
              </div>,
              document.body,
            )
          : null}
      {contentFilter === 'radio' && (
        <section className="content-section">
          <header className="content-section__header">
            <div>
              <p className="content-section__eyebrow">Music sources</p>
              <h2>Radio content</h2>
              <p>
                TuneIn powers the radio catalog—adding a TuneIn username exposes your personal presets, while search scans the
                full TuneIn service. Custom streams are also supported.
              </p>
            </div>
          </header>
          <div className="content-section__body">
            <div className="content-grid content-grid--radio">
              <article className="content-card content-card--radio">
                <header>
                  <div>
                    <h3>TuneIn</h3>
                    <p>Add your TuneIn username to expose your personal presets. If left empty, demo presets will be shown.</p>
                  </div>
                </header>
                <div className="content-pane__section">
                  <div className="content-radio-body">
                    <div className="content-radio-main">
                      <div className="content-form">
                        <label htmlFor="tunein-username">TuneIn username</label>
                        <input
                          id="tunein-username"
                          type="text"
                          autoComplete="off"
                          value={radioUsername}
                          onChange={(e) => {
                            setRadioState({
                              username: e.target.value,
                              presetCount: null,
                              validationMessage: null,
                              validationStatus: 'idle',
                              feedback: null,
                            });
                          }}
                          onBlur={() => {
                            void validateTuneIn(radioUsername);
                          }}
                          placeholder="e.g. mytuneinaccount"
                        />
                      </div>
                    </div>
                    {(radioValidationStatus !== 'idle' || radioValidationMessage) && (
                      <div className="content-radio-meta">
                        <div className="content-tunein-status">
                          {radioValidationStatus !== 'idle' && (
                            <span className={`content-status-pill tone-${tuneInStatusTone}`}>
                              {tuneInStatusLabel}
                            </span>
                          )}
                          {radioValidationStatus === 'valid' && typeof radioPresetCount === 'number' && (
                            <span className="content-tunein-count">
                              {radioPresetCount} preset{radioPresetCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {radioValidationStatus === 'checking' && (
                            <span className="content-tunein-message">Checking presets…</span>
                          )}
                          {radioValidationStatus !== 'checking' &&
                            radioValidationMessage &&
                            (radioValidationStatus !== 'valid' || radioPresetCount == null) && (
                            <span
                              className={
                                radioValidationStatus === 'invalid' || radioValidationStatus === 'error'
                                  ? 'content-tunein-message is-error'
                                  : 'content-tunein-message'
                              }
                            >
                              {radioValidationMessage}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="content-actions">
                    <button
                      type="button"
                      className="secondary"
                      onPointerDown={() => {
                        void handleSaveRadio();
                      }}
                      onClick={() => {
                        void handleSaveRadio();
                      }}
                      disabled={radioSaving}
                    >
                        {radioSaving ? 'Saving…' : 'Save'}
                    </button>
                    <span className={`form-status ${radioDirty ? 'is-dirty' : 'is-saved'}`}>
                      {radioSaving ? 'Saving' : radioDirty ? 'Unsaved changes' : 'Saved'}
                    </span>
                    {/* feedback routed to global alert */}
                  </div>
                </div>
              </article>
              <article className="content-card content-card--radio">
                <header>
                  <div>
                    <h3>Custom streams</h3>
                    <p>Configure custom streams here or using the Loxone app.</p>
                  </div>
                </header>
                <div className="content-pane__section">
                  <div className="content-radio-body">
                    <div className="content-radio-main">
                      {!customRadioModalOpen && customRadioFeedback && (
                        <></>
                      )}
                      {customRadioLoading ? (
                        <InlineState kind="loading" title="Loading custom streams" message="Fetching current configuration…" compact />
                      ) : customRadioError ? (
                        <InlineState
                          kind="error"
                          title="Unable to load custom streams"
                          message={customRadioError}
                          compact
                          action={{ label: 'Retry', onClick: () => void refreshCustomRadios(), variant: 'primary' }}
                        />
                      ) : customRadios.length > 0 ? (
                        <div className="content-list list-dividers">
                          {customRadios.map((station) => (
                            <Row
                              key={station.id}
                              className="row--custom-radio"
                              leading={
                                station.coverurl ? (
                                  <img className="row__icon row__icon--lg" src={station.coverurl} alt="" aria-hidden="true" />
                                ) : null
                              }
                              title={<span className="row__name">{station.name}</span>}
                              subtitle={
                                <a
                                  className="content-custom-radio-stream"
                                  href={station.stream}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={station.stream}
                                >
                                  {station.stream}
                                </a>
                              }
                              meta={
                                station.coverurl ? (
                                  <a
                                    className="content-custom-radio-cover"
                                    href={station.coverurl}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={station.coverurl}
                                  >
                                    Cover art
                                  </a>
                                ) : null
                              }
                              actions={
                                <button
                                  type="button"
                                  className="btn btn--danger-link"
                                  onClick={() => handleCustomRadioDelete(station.id)}
                                >
                                  Remove
                                </button>
                              }
                            />
                          ))}
                        </div>
                      ) : (
                        <InlineState
                          kind="empty"
                          title="No custom streams yet"
                          message="Add one to make it available in Loxone."
                          compact
                        />
                      )}
                    </div>
                    <div className="content-radio-meta">
                      <div className="content-tunein-status content-custom-radio-status content-custom-radio-status--bottom">
                        <span className="content-tunein-count">
                          {customRadioLoading
                            ? 'Loading…'
                            : `${customRadios.length} stream${customRadios.length === 1 ? '' : 's'} configured`}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="content-actions">
                    <button type="button" className="secondary" onClick={openCustomRadioModal}>
                      Add custom stream
                    </button>
                  </div>
                </div>
              </article>
              <article className="content-card content-card--wide content-card--radio-paradise">
                <header className="content-card__header">
                  <div>
                    <h3>Radio Paradise</h3>
                    <p>Curated, high-quality radio streams.</p>
                  </div>
                  <div className="content-input-toggle">
                    <label className="content-switch" htmlFor="radio-paradise-enabled">
                      <input
                        id="radio-paradise-enabled"
                        type="checkbox"
                        checked={radioParadiseEnabled}
                        onChange={(event) => {
                          if (!event.target.checked) {
                            pushAlert({
                              type: 'error',
                              message: 'Radio Paradise cannot be disabled yet (server API not available).',
                            });
                          }
                        }}
                      />
                      <span className="content-switch-slider" />
                    </label>
                  </div>
                </header>
                <div className="content-pane__section">
                  <p className="content-body-copy content-body-copy--muted">
                    Available in the Loxone app under radio sources.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>
      )}

	      {contentFilter === 'spotify' && (
	        <section className="content-section">
          <header className="content-section__header">
            <div>
              <p className="content-section__eyebrow">Music sources</p>
              <h2>Spotify</h2>
              <p>
                Multi-account Spotify is supported out of the box. Create a Spotify app, copy the Client ID, and paste it here.
                No client secret is needed. You can link accounts here or in the Loxone app after the Client ID is set.
              </p>
            </div>
          </header>
          <div className="content-section__body">
            <div className="content-grid content-grid--spotify">
              <article className="content-card">
                <header>
                  <div>
                    <h3>Client ID</h3>
                    <p className="content-body-copy content-body-copy--muted">
                      Configure the Spotify app details and paste the Client ID below.
                    </p>
                  </div>
                </header>
                <div className="content-pane__section content-spotify-card">
                  <div className="content-spotify-body">
                    <div className="content-form">
                      <div className="content-input-hint">
                        Create a new app at{' '}
                        <a href="https://developer.spotify.com/dashboard/create" target="_blank" rel="noreferrer">
                          developer.spotify.com/dashboard/create
                        </a>
                        .
                      </div>
                      <table className="content-input-table">
                        <tbody>
                          <tr>
                            <th scope="row">App name</th>
                            <td><code>lox-audioserver</code></td>
                          </tr>
                          <tr>
                            <th scope="row">Redirect URI</th>
                            <td><code>https://lox-audioserver.github.io/lox-audioserver/spotify-callback/</code></td>
                          </tr>
                          <tr>
                            <th scope="row">Enable APIs</th>
                            <td>Web API, Web Playback SDK</td>
                          </tr>
                        </tbody>
                      </table>
                      <label htmlFor="spotify-client-id">Input your client id here</label>
                      <input
                        id="spotify-client-id"
                        type="text"
                        autoComplete="off"
                        value={spotifyClientId}
                        onChange={(e) => setSpotifyState({ clientId: e.target.value })}
                        placeholder="26faeb2006ba44ed89ac34f9344670e2"
                      />
                    </div>
                  </div>
                  <div className="content-spotify-cache">
                    <div className="content-spotify-cache__header">
                      <div>
                        <p className="content-spotify-cache__title">Track cache</p>
                        <p className="content-spotify-cache__copy">
                          Cache decoded tracks on disk. Repeat plays skip the CDN download and avoid decode errors from partial transfers.
                        </p>
                      </div>
                      <label className="zone-switch">
                        <input
                          type="checkbox"
                          checked={spotifyCacheEnabled}
                          onChange={(e) => setSpotifyState({ cacheEnabled: e.target.checked })}
                        />
                        <span className="zone-switch-slider" />
                      </label>
                    </div>
                    {spotifyCacheEnabled && (
                      <div className="content-spotify-cache__size">
                        <label htmlFor="spotify-cache-size">Cache size (MB)</label>
                        <input
                          id="spotify-cache-size"
                          type="number"
                          min={64}
                          max={32768}
                          step={128}
                          value={spotifyCacheSizeMb}
                          onChange={(e) => {
                            const parsed = parseInt(e.target.value, 10);
                            if (!isNaN(parsed)) setSpotifyState({ cacheSizeMb: parsed });
                          }}
                        />
                      </div>
                    )}
                  </div>
                  <div className="content-actions content-actions--spaced">
                    <button type="button" className="primary" onClick={handleSaveSpotify} disabled={!spotifyDirty || spotifySaving}>
                      {spotifySaving ? 'Saving…' : 'Save'}
                    </button>
                    <span className={`form-status ${spotifyDirty ? 'is-dirty' : 'is-saved'}`}>
                      {spotifySaving ? 'Saving' : spotifyDirty ? 'Unsaved changes' : 'Saved'}
                    </span>
                  </div>
                </div>
              </article>
              <article className="content-card">
                <header>
                  <div>
                    <h3>Accounts</h3>
                    <p className="content-body-copy content-body-copy--muted">
                      Link Spotify accounts here or in the Loxone app.
                    </p>
                  </div>
                </header>
                <div className="content-pane__section content-spotify-card">
	                  <div className="content-spotify-body">
	                    {visibleSpotifyAccounts.length > 0 ? (
	                      <div className="content-account-panel">
	                        <span className="content-account-list__label">Configured accounts</span>
	                        <ul className="content-account-list list-dividers">
	                          {visibleSpotifyAccounts.map((account, index) => {
	                            const accountKey = resolveAccountKey(account) ?? `account-${index}`;
	                            const removableKey = resolveAccountKey(account);
	                            return (
	                              <Row
	                                key={accountKey}
	                                as="li"
	                                compact
	                                title={
	                                  <span className="row__name">
	                                    {account.displayName ?? account.name ?? account.user ?? 'Spotify account'}
	                                  </span>
	                                }
	                                subtitle={account.email ? <span className="row__subtle">{account.email}</span> : undefined}
	                                actions={
	                                  removableKey ? (
	                                    <button
	                                      type="button"
	                                      className="btn btn--danger-link"
	                                      onClick={() => handleDeleteSpotifyAccount(removableKey)}
	                                      disabled={deletingAccountId === removableKey}
	                                    >
	                                      {deletingAccountId === removableKey ? 'Removing…' : 'Remove'}
	                                    </button>
	                                  ) : null
	                                }
	                              />
	                            );
	                          })}
	                        </ul>
	                      </div>
	                    ) : (
                      <InlineState
                        kind="empty"
                        title="No Spotify accounts linked yet"
                        message="Add one to enable Spotify sources in Loxone."
                        compact
                      />
                    )}
                  </div>
                  <div className="content-actions content-actions--spotify">
                    <span className="content-note content-note--spotify">
                      Spotify login may be blocked by popup blockers; allow popups to complete linking.
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      onClick={handleAddSpotifyAccount}
                      disabled={addingSpotifyAccount || !hasSpotifyClientId}
                    >
                      {addingSpotifyAccount ? 'Opening…' : 'Add Spotify account'}
                    </button>
                  </div>
                </div>
                {/* feedback routed to global alert */}
              </article>
            </div>
          </div>
        </section>
      )}

	      {contentFilter === 'library' && (
	        <section className="content-section">
          <header className="content-section__header">
            <div>
              <p className="content-section__eyebrow">Music sources</p>
              <h2>Library</h2>
              <p>
                Loxone supports local and network libraries—we emulate the same experience. Drop files under
                <code>data/music/local</code>, upload audio here, or add network shares here or in the Loxone app.
              </p>
              <div className="content-section__actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={handleLibraryRescan}
                  disabled={libraryActionPending}
                >
                  {libraryActionPending ? 'Rescanning library…' : 'Rescan library'}
                </button>
                <button type="button" className="secondary" onClick={openStorageModal}>
                  Add share
                </button>
              </div>
            </div>
          </header>
	          <div className="content-section__body">
	            <div className="content-grid content-grid--stacked">
              <article className="content-card content-card--library">
                <header className="content-card__header content-card__header--stacked">
                  <div className="content-card__header-row">
                    <h3>Local library</h3>
                  </div>
                  <div className="content-library-header-meta">
                    <div className="content-library-coverstrip" aria-label="Library cover art">
                      <div className="content-library-covers content-library-covers--compact">
                        {visibleLibraryCovers.map((cover, index) => (
                          <div
                            key={`${cover.id}-${index}`}
                            className="content-library-cover content-library-cover--compact"
                            title={`${cover.album} · ${cover.artist}`}
                          >
                            <img
                              src={cover.coverurl?.trim() || buildLibraryFallbackCover(cover.album, cover.artist)}
                              alt={`${cover.album} cover`}
                              loading="lazy"
                              onError={(event) => {
                                const fallback = buildLibraryFallbackCover(cover.album, cover.artist);
                                if (event.currentTarget.src !== fallback) {
                                  event.currentTarget.src = fallback;
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="content-library-cover__delete"
                              onClick={() => void handleDeleteLibraryAlbum(cover)}
                              disabled={libraryDeletingAlbumId !== null}
                              aria-label={`Delete album ${cover.album}`}
                              title={`Delete album ${cover.album}`}
                            >
                              {libraryDeletingAlbumId === cover.id ? (
                                <span className="content-library-cover__delete-busy" aria-hidden="true">
                                  ...
                                </span>
                              ) : (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                  <path d="M4 7h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                  <path d="M9 7V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                  <path d="M7 7l.8 11.2A2 2 0 0 0 9.8 20h4.4a2 2 0 0 0 2-1.8L17 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                  <path d="M10 11v5M14 11v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                </svg>
                              )}
                            </button>
                          </div>
                        ))}
                        {Array.from({ length: libraryCoverPlaceholderCount }).map((_, index) => (
                          <div
                            key={`library-cover-placeholder-${index}`}
                            className="content-library-cover content-library-cover--compact content-library-cover--dummy"
                            aria-hidden="true"
                          >
                            <img
                              src={buildLibraryFallbackCover(`Library ${index + 1}`, 'Local')}
                              alt=""
                              loading="lazy"
                              aria-hidden="true"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="content-library-stats">
                      <div className="content-library-stats__item">
                        <span className="content-library-stats__label">Tracks</span>
                        <span className="content-library-stats__value">
                          {libraryLoading ? '—' : libraryTrackCount ?? 0}
                        </span>
                      </div>
                      <div className="content-library-stats__item">
                        <span className="content-library-stats__label">Albums</span>
                        <span className="content-library-stats__value">
                          {libraryLoading ? '—' : libraryAlbumCount ?? 0}
                        </span>
                      </div>
                      <div className="content-library-stats__item">
                        <span className="content-library-stats__label">Artists</span>
                        <span className="content-library-stats__value">
                          {libraryLoading ? '—' : libraryArtistCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>
                </header>
                <div className="content-pane__section">
                  <div
                    className={`content-dropzone ${libraryDragActive ? 'is-active' : ''} ${
                      libraryUploading ? 'is-disabled' : ''
                    }`}
                    role="button"
                    tabIndex={libraryUploading ? -1 : 0}
                    onClick={() => {
                      if (libraryUploading) return;
                      libraryFileInputRef.current?.click();
                    }}
                    onKeyDown={(event) => {
                      if (libraryUploading) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        libraryFileInputRef.current?.click();
                      }
                    }}
                    onDragEnter={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (!libraryUploading) setLibraryDragActive(true);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = 'copy';
                    }}
                    onDragLeave={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setLibraryDragActive(false);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setLibraryDragActive(false);
                      if (libraryUploading) return;
                      void handleDropFiles(event.dataTransfer);
                    }}
                  >
                    <div className="content-dropzone__title">
                      <span className="content-dropzone__icon" aria-hidden="true">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                          <path d="M12 3v10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                          <path d="M8 7l4-4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M4 14v3.2A2.8 2.8 0 0 0 6.8 20h10.4A2.8 2.8 0 0 0 20 17.2V14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        </svg>
                      </span>
                      {libraryUploading ? 'Uploading…' : 'Drop audio here'}
                    </div>
                    <div className="content-dropzone__meta">or click to select a file</div>
                    <div className="content-dropzone__hint">MP3, FLAC, M4A, AAC, OGG, WAV</div>
                    <input
                      type="file"
                      accept="audio/mp3,audio/flac,audio/x-flac,audio/m4a,audio/aac,audio/ogg,audio/wav"
                      multiple
                      ref={libraryFileInputRef}
                      disabled={libraryUploading}
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []).map((file) => ({
                          file,
                          relativePath: normalizeRelativePath(file.webkitRelativePath),
                        }));
                        void handleLibraryUploadFiles(files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
              </article>
              {storageLoading ? (
                <article className="content-card content-card--wide">
                  <InlineState kind="loading" title="Loading shares" message="Fetching configured network shares…" />
                </article>
              ) : storageError ? (
	                <article className="content-card content-card--wide">
	                  <InlineState
	                    kind="error"
	                    title="Unable to load shares"
	                    message={storageError}
	                    action={{ label: 'Retry', onClick: () => void refreshLibraryStorages(), variant: 'primary' }}
                  />
                </article>
              ) : libraryStorages.length > 0 ? (
                <>
                  {libraryStorages.map((storage) => {
                    const shareStats = libraryStorageStats[storage.id] ?? { tracks: 0, albums: 0, artists: 0 };
                    const shareCovers = libraryStorageCovers[storage.id] ?? [];
                    const visibleShareCovers = shareCovers.slice(0, shareCoverSlots);
                    const shareServer = storage.server || '—';
                    const shareFolder = storage.folder ? `/${storage.folder}` : 'Share root';
                    const shareAccess = storage.guest
                      ? 'Guest'
                      : storage.username
                        ? `User: ${storage.username}`
                        : 'Credentials required';

                    return (
                      <article key={storage.id} className="content-card content-card--library content-card--share">
                        <header className="content-card__header content-card__header--stacked">
                          <div className="content-card__header-row">
                            <div className="content-share-title">
                              <h3>{storage.name}</h3>
                              <span className="content-share-subtitle" title={`${shareServer}${shareFolder}`}>
                                {shareServer}
                                {shareFolder}
                              </span>
                            </div>
                            <div className="library-storage-row-actions">
                              <button
                                type="button"
                                className="secondary"
                                onClick={() => openStorageModal(storage)}
                                disabled={storageSubmitting || deletingStorageId === storage.id}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn--danger-link"
                                onClick={() => handleDeleteLibraryStorage(storage.id)}
                                disabled={storageSubmitting || deletingStorageId === storage.id}
                              >
                                {deletingStorageId === storage.id ? 'Removing…' : 'Remove'}
                              </button>
                            </div>
                          </div>
                          <div className="content-library-header-meta">
                            <div className="content-library-coverstrip content-library-coverstrip--share" aria-label={`${storage.name} cover art`}>
                              <div className="content-library-covers content-library-covers--compact">
                                {visibleShareCovers.map((cover, index) => (
                                  <div
                                    key={`${storage.id}-cover-${cover.id}-${index}`}
                                    className="content-library-cover content-library-cover--compact"
                                    title={`${cover.album} · ${cover.artist}`}
                                  >
                                    <img
                                      src={cover.coverurl?.trim() || buildLibraryFallbackCover(cover.album, cover.artist)}
                                      alt={`${cover.album} cover`}
                                      loading="lazy"
                                      onError={(event) => {
                                        const fallback = buildLibraryFallbackCover(cover.album, cover.artist);
                                        if (event.currentTarget.src !== fallback) {
                                          event.currentTarget.src = fallback;
                                        }
                                      }}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                            <div className="content-library-stats">
                              <div className="content-library-stats__item">
                                <span className="content-library-stats__label">Tracks</span>
                                <span className="content-library-stats__value">{shareStats.tracks}</span>
                              </div>
                              <div className="content-library-stats__item">
                                <span className="content-library-stats__label">Albums</span>
                                <span className="content-library-stats__value">{shareStats.albums}</span>
                              </div>
                              <div className="content-library-stats__item">
                                <span className="content-library-stats__label">Artists</span>
                                <span className="content-library-stats__value">{shareStats.artists}</span>
                              </div>
                            </div>
                            <div className="content-share-info">
                              <div className="content-share-meta-list">
                                <div className="content-share-meta-item">
                                  <span className="content-share-meta-label">Server</span>
                                  <span className="content-share-meta-value" title={shareServer}>
                                    {shareServer}
                                  </span>
                                </div>
                                <div className="content-share-meta-item">
                                  <span className="content-share-meta-label">Share</span>
                                  <span className="content-share-meta-value" title={shareFolder}>
                                    {shareFolder}
                                  </span>
                                </div>
                                <div className="content-share-meta-item">
                                  <span className="content-share-meta-label">Access</span>
                                  <span className="content-share-meta-value" title={shareAccess}>
                                    {shareAccess}
                                  </span>
                                </div>
                                {storage.options ? (
                                  <div className="content-share-meta-item">
                                    <span className="content-share-meta-label">Advanced</span>
                                    <span className="content-share-meta-value" title={storage.options}>
                                      Configured
                                    </span>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </header>
                      </article>
                    );
                  })}
                </>
              ) : null}
            </div>
          </div>
        </section>
      )}

	      {contentFilter === 'custom' && (
	        <section className="content-section">
          <header className="content-section__header">
            <div>
              <p className="content-section__eyebrow">Music sources</p>
              <h2>Custom services</h2>
              <p>
                Loxone only supports Spotify. To expose other services inside the app we introduce bridge providers. Each bridge
                maps one external service to one virtual Spotify account so Loxone can list multiple unsupported sources.
              </p>
              <div className="content-section__actions">
                <button type="button" className="secondary" onClick={openBridgeModal}>
                  Add bridge
                </button>
              </div>
            </div>
          </header>
	          <div className="content-section__body">
	            <div className="content-grid">
	              {spotifyBridges.length > 0 ? (
	                <article className="content-card content-card--wide">
	                  <header className="content-card__header">
	                    <div>
	                      <h3>Configured bridges</h3>
	                      <p className="content-body-copy content-body-copy--muted">
	                        Each bridge maps one external service to a virtual Spotify account.
	                      </p>
	                    </div>
	                  </header>
	                  <div className="content-list list-dividers">
	                    {spotifyBridges.map((bridge) => {
	                      const logoUrl = resolveBridgeLogoUrl(bridge.provider);
	                      const isMusicAssistant = (bridge.provider || '').toLowerCase() === 'musicassistant';
	                      const bridgeMode: 'source' | 'sink' = bridge.mode === 'sink' ? 'sink' : 'source';
	                      return (
	                        <Row
	                          key={bridge.id}
	                          className="row--bridge"
	                          leading={
	                            logoUrl ? (
	                              <img
	                                className="row__icon"
	                                src={logoUrl}
	                                alt=""
	                                loading="lazy"
	                                aria-hidden="true"
	                              />
	                            ) : null
	                          }
	                          title={
	                            <span className="row__name">
	                              {bridge.label ?? bridge.id}
	                              {isMusicAssistant && (
	                                <span
	                                  className={`content-ma-mode-pill content-ma-mode-pill--${bridgeMode}`}
	                                  title={
	                                    bridgeMode === 'sink'
	                                      ? 'Sink — MA players appear as Loxone zone outputs'
	                                      : 'Source — MA streams audio into this server'
	                                  }
	                                >
	                                  {bridgeMode === 'sink' ? 'Sink' : 'Source'}
	                                </span>
	                              )}
	                            </span>
	                          }
	                          subtitle={
	                            <span className="row__code" title={bridge.id}>
	                              {bridge.id}
	                            </span>
	                          }
	                          actions={
	                            <>
	                              <button
	                                type="button"
	                                className="btn btn--secondary"
	                                onClick={() => openBridgeEditModal(bridge)}
	                                disabled={bridgeDeletingId === bridge.id}
	                              >
	                                Edit
	                              </button>
	                              <button
	                                type="button"
	                                className="btn btn--danger-link"
	                                onClick={() => handleBridgeDelete(bridge.id)}
	                                disabled={bridgeDeletingId === bridge.id}
	                              >
	                                {bridgeDeletingId === bridge.id ? 'Removing…' : 'Remove'}
	                              </button>
	                            </>
	                          }
	                        />
	                      );
	                    })}
	                  </div>
	                </article>
	              ) : (
	                <article className="content-card">
	                  <InlineState
	                    kind="empty"
	                    title="No custom services configured yet"
	                    message="Add a bridge to expose Music Assistant, Apple Music, YouTube Music, Deezer, or Tidal."
	                    compact
	                    action={{ label: 'Add bridge', onClick: openBridgeModal, variant: 'primary' }}
	                  />
                </article>
              )}
            </div>
          </div>
        </section>
      )}

	      {contentFilter === 'linein' && (
	        <section className="content-section">
          <header className="content-section__header">
            <div>
              <p className="content-section__eyebrow">Music sources</p>
              <h2>Line-in</h2>
              <p>Manage virtual line-in sources exposed to the Loxone app.</p>
              <div className="content-section__actions">
                <button type="button" className="secondary" onClick={() => openLineInModal()}>
                  Add line-in
                </button>
              </div>
            </div>
          </header>
	          <div className="content-section__body">
	            <div className="content-linein-subsection">
	              <div className="content-linein-subsection__header">
	                <h3>Line-in inputs</h3>
	                <span>Sources selectable in the Loxone app.</span>
	              </div>
	              <div className="content-grid">
	                {lineInInputs.length > 0 ? (
	                  <article className="content-card content-card--wide">
	                    <div className="content-list list-dividers">
	                      {lineInInputs.map((input) => (
	                        <Row
	                          key={input.id ?? input.name}
	                          className="row--linein"
	                          leading={
	                            <img
	                              className="row__icon row__icon--lg"
	                              src={resolveLineInIconUrl(input.iconType)}
	                              alt=""
	                              aria-hidden="true"
	                            />
	                          }
	                          title={<span className="row__name">{input.name || 'Line-in'}</span>}
	                          subtitle={
	                            input.id ? (
	                              <span className="row__code" title={input.id}>
	                                {input.id}
	                              </span>
	                            ) : undefined
	                          }
	                          meta={
	                            <>
                              <span className="content-linein-source">
	                                {(() => {
	                                  const sourceType = input.source?.type ?? 'ingest';
	                                  if (sourceType === 'bridge') {
	                                    return 'lox-linein-bridge';
	                                  }
	                                  return sourceType;
	                                })()}
                              </span>
                              {typeof input.autoPlayZoneId === 'number' && input.autoPlayZoneId > 0 && (
                                <span className="content-linein-source">
                                  Autoplay: {zoneNameById.get(input.autoPlayZoneId) ?? `Zone ${input.autoPlayZoneId}`}
                                </span>
                              )}
                              {input.id && input.source?.type === 'bridge' && (
	                                <div className="content-linein-status-row">
	                                  {(() => {
	                                    const status = lineInStatuses[input.id ?? ''];
	                                    const connected = status?.connected ?? false;
	                                    const stateLabel = formatLineInState(status?.state);
	                                    return (
	                                      <>
	                                        <span
	                                          className={`content-linein-status__pill ${
	                                            connected ? 'is-connected' : 'is-offline'
	                                          }`}
	                                        >
	                                          <span className="content-linein-status__dot" aria-hidden="true" />
	                                          {connected ? 'Connected' : 'Offline'}
	                                        </span>
	                                        {stateLabel && (
	                                          <span className="content-linein-status__state-badge">{stateLabel}</span>
	                                        )}
	                                      </>
	                                    );
	                                  })()}
	                                </div>
	                              )}
	                              {input.source?.type === 'sendspin' && (
	                                <div className="content-linein-status-row">
	                                  {(() => {
	                                    const clientId =
	                                      typeof input.source?.clientId === 'string' ? input.source.clientId : '';
	                                    const client = clientId ? sendspinClientMap.get(clientId) : undefined;
	                                    if (!client) {
	                                      return (
	                                        <span className="content-linein-status__pill is-offline">
	                                          <span className="content-linein-status__dot" aria-hidden="true" />
	                                          Offline
	                                        </span>
	                                      );
	                                    }
	                                    const stateLabel = formatLineInState(client.sourceState);
	                                    const signalLabel = formatLineInState(client.sourceSignal);
	                                    const hasControls = Boolean(client.controls && client.controls.length > 0);
	                                    const signalTone =
	                                      client.sourceSignal === 'present'
	                                        ? 'is-connected'
	                                        : client.sourceSignal === 'absent'
	                                          ? 'is-offline'
	                                          : '';
	                                    if (!stateLabel && !signalLabel) {
	                                      return (
	                                        <>
	                                          <span className="content-linein-status__pill is-connected">
	                                            <span className="content-linein-status__dot" aria-hidden="true" />
	                                            Connected
	                                          </span>
	                                          {hasControls && (
	                                            <span className="content-linein-status__state-badge">Controllable</span>
	                                          )}
	                                        </>
	                                      );
	                                    }
	                                    return (
	                                      <>
	                                        {stateLabel && (
	                                          <span className="content-linein-status__state-badge">{stateLabel}</span>
	                                        )}
	                                        {signalLabel && (
	                                          <span
	                                            className={`content-linein-status__pill${
	                                              signalTone ? ` ${signalTone}` : ''
	                                            }`}
	                                          >
	                                            <span className="content-linein-status__dot" aria-hidden="true" />
	                                            {signalLabel}
	                                          </span>
	                                        )}
	                                        {hasControls && (
	                                          <span className="content-linein-status__state-badge">Controllable</span>
	                                        )}
	                                      </>
	                                    );
	                                  })()}
	                                </div>
	                              )}
	                            </>
	                          }
	                          actions={
	                            <>
	                              <button type="button" className="btn btn--secondary" onClick={() => openLineInModal(input)}>
	                                Edit
	                              </button>
	                              <button
	                                type="button"
	                                className="btn btn--danger-link"
	                                onClick={() => handleLineInRemove(input.id ?? '', input.name)}
	                              >
	                                Remove
	                              </button>
	                            </>
	                          }
	                        />
	                      ))}
	                    </div>
	                  </article>
	                ) : (
	                  <article className="content-card">
	                    <InlineState
	                      kind="empty"
	                      title="No line-in sources configured yet"
	                      message="Add a line-in input to expose it as a selectable source."
	                      compact
	                    />
                  </article>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
      {customRadioModalOpen && (
        <Modal
          open
          onClose={() => closeCustomRadioModal(true)}
          backdropClassName="content-modal-backdrop"
          dialogClassName="content-modal"
          ariaLabelledBy="custom-radio-modal-title"
          closeOnBackdrop
          closeOnEscape
          bodyClasses={['modal-open']}
          scrollToTop
        >
          <div className="content-modal-header">
            <div>
              <h4 id="custom-radio-modal-title">Add custom stream</h4>
              <p className="content-body-copy">
                Provide a label and stream URL. Stations sync to the same store Loxone reads from.
              </p>
            </div>
          </div>
            <div className="content-custom-radio-form">
            <div className="content-custom-radio-field field">
              <label htmlFor="custom-radio-name">Station name</label>
              <input
                id="custom-radio-name"
                type="text"
                value={customRadioForm.name}
                onChange={(e) => updateCustomRadioForm({ name: e.target.value })}
                placeholder="Custom Stream"
                autoComplete="off"
                data-autofocus
              />
            </div>
            <div className="content-custom-radio-field field">
              <label htmlFor="custom-radio-stream">Stream URL</label>
              <input
                id="custom-radio-stream"
                type="text"
                value={customRadioForm.stream}
                onChange={(e) => updateCustomRadioForm({ stream: e.target.value })}
                placeholder="https://example.com/stream.mp3"
                autoComplete="off"
              />
            </div>
            <div className="content-custom-radio-field field">
              <label htmlFor="custom-radio-cover">Cover image URL (optional)</label>
              <input
                id="custom-radio-cover"
                type="text"
                value={customRadioForm.coverurl}
                onChange={(e) => updateCustomRadioForm({ coverurl: e.target.value })}
                placeholder="https://example.com/logo.jpg"
                autoComplete="off"
              />
            </div>
            <div className="content-actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleCustomRadioAdd}
                disabled={!customRadioFormValid || customRadioSubmitting}
              >
                {customRadioSubmitting ? 'Adding…' : 'Add stream'}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => closeCustomRadioModal(true)}
                disabled={customRadioSubmitting}
              >
                Cancel
              </button>
              {/* feedback routed to global alert */}
            </div>
          </div>
        </Modal>
      )}
	      {lineInModalOpen && (
	        <Modal
	          open
	          onClose={() => closeLineInModal()}
	          backdropClassName="content-modal-backdrop"
	          dialogClassName="content-modal"
	          ariaLabelledBy="linein-modal-title"
	          bodyClasses={['modal-open']}
	          scrollToTop
	        >
              <div className="content-modal-header">
                <div>
                  <h4 id="linein-modal-title">{lineInEditingId ? 'Edit line-in' : 'Add line-in'}</h4>
                  <p className="content-body-copy">Define a line-in source for Loxone zones.</p>
                </div>
              </div>
              {(() => {
                const ingestBaseUrl = getLineInIngestBaseUrl();
                const ingestWsUrl = getLineInIngestWsUrl(ingestBaseUrl);
                const ingestTcpHost = getLineInIngestTcpHost();
                const ingestId = lineInEditingId ?? lineInForm.draftId ?? '<line-in-id>';
                return (
                  <div className="content-linein-modal">
                  <div className="content-linein-form">
                    <section className="content-linein-section">
                      <div className="content-linein-section__header">
                        <h5 className="content-linein-section__title">Basics</h5>
                      </div>
	                      <div className="content-custom-radio-field">
	                        <label htmlFor="linein-name">
	                          Name <span className="content-field-required">Required</span>
	                        </label>
		                        <input
		                          ref={lineInNameInputRef}
		                          id="linein-name"
		                          type="text"
		                          value={lineInForm.name}
		                          onChange={(e) => setLineInForm((prev) => ({ ...prev, name: e.target.value }))}
		                          placeholder="Turntable"
		                          autoComplete="off"
		                          data-autofocus
		                        />
                        <p className="content-input-hint">This is the label shown in the Loxone app.</p>
                      </div>
                      <div className="content-custom-radio-field">
                        <label htmlFor="linein-icon">Icon</label>
                        <div className="content-linein-icon-grid" role="listbox" aria-label="Line-in icon">
                          {LINEIN_ICON_OPTIONS.map((option) => {
                            const isSelected = lineInForm.iconType === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                className={`content-linein-icon-option${isSelected ? ' is-selected' : ''}`}
                                onClick={() =>
                                  setLineInForm((prev) => ({ ...prev, iconType: option.value }))
                                }
                                aria-pressed={isSelected}
                              >
                                <img src={resolveLineInIconUrl(option.value)} alt="" aria-hidden="true" />
                                <span className="content-linein-icon-label">{option.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <p className="content-input-hint">Pick the icon to show next to the source.</p>
                      </div>
                    </section>
                    <section className="content-linein-section">
                      <div className="content-linein-section__header">
                        <h5 className="content-linein-section__title">Source</h5>
                      </div>
	                      <div className="content-custom-radio-field">
	                        <label htmlFor="linein-source">Input method</label>
	                        <select
	                          id="linein-source"
	                          className="content-input-select"
	                          value={lineInForm.sourceType}
	                          onChange={(e) =>
	                            setLineInForm((prev) => {
	                              const next = { ...prev, sourceType: e.target.value as LineInSourceType };
	                              return next.sourceType === 'sendspin' ? applySendspinDefaults(next) : next;
	                            })
	                          }
	                        >
                          <option value="bridge">Lox-linein-bridge</option>
                          <option value="ingest">Manual ingest</option>
                          <option value="sendspin">Sendspin</option>
                          <option value="lox-beolink">Lox BeoLink</option>
                        </select>
                        <p className="content-input-hint">Select how audio reaches this input.</p>
                      </div>
                    </section>
                    <section className="content-linein-section">
                      <div className="content-linein-section__header">
                        <h5 className="content-linein-section__title">Preferences</h5>
                      </div>
                      <div className="content-custom-radio-field">
                        <label htmlFor="linein-metadata">Enable acoustic fingerprinting</label>
                        <label className="content-switch" htmlFor="linein-metadata">
                          <input
                            id="linein-metadata"
                            type="checkbox"
                            checked={lineInForm.metadataEnabled}
                            onChange={(e) =>
                              setLineInForm((prev) => ({ ...prev, metadataEnabled: e.target.checked }))
                            }
                          />
                          <span className="content-switch-slider" />
                        </label>
                        <p className="content-input-hint">
                          Tries to identify track metadata for this input.
                        </p>
                      </div>
                    </section>
                  </div>
                <aside className="content-linein-preview">
                  <div className="content-linein-info">
                    {lineInForm.sourceType === 'bridge' && (
                      <div className="content-linein-info__section">
                        <div className="content-linein-info__section-header">
                          <p className="content-linein-info__title">Bridge setup</p>
                        </div>
                        <p className="content-linein-info__copy">
                          Bind a registered bridge and choose its capture device.
                        </p>
	                        <div className="content-linein-select-row">
	                          <select
	                            id="linein-bridge-select"
	                            className="content-input-select"
	                            value={lineInForm.bridgeId}
	                            onChange={(e) =>
	                              setLineInForm((prev) => ({
	                                ...prev,
	                                bridgeId: e.target.value,
	                                captureDeviceId: '',
                              }))
                            }
                          >
                            <option value="">Select a bridge</option>
                            {lineInForm.bridgeId &&
                              !availableLineInBridges.some((bridge) => bridge.bridge_id === lineInForm.bridgeId) && (
                                <option value={lineInForm.bridgeId}>
                                  {lineInForm.bridgeId} (unregistered)
                                </option>
                              )}
                            {availableLineInBridges.map((bridge) => (
                              <option key={bridge.bridge_id} value={bridge.bridge_id}>
                                {bridge.hostname ? `${bridge.hostname} · ${bridge.bridge_id}` : bridge.bridge_id}
                              </option>
                            ))}
                          </select>
                        </div>
                        {lineInBridgesError && <p className="content-linein-error">{lineInBridgesError}</p>}
                        {activeLineInBridge && (
                          <div className="content-linein-meta-grid">
                            <div>
                              <p className="content-linein-info__label">Hostname</p>
                              <p className="content-linein-meta-value">
                                {activeLineInBridge.hostname ?? activeLineInBridge.bridge_id}
                              </p>
                            </div>
                            <div>
                              <p className="content-linein-info__label">Last seen</p>
                              <p className="content-linein-meta-value">
                                {activeLineInBridge.last_seen ?? '—'}
                              </p>
                            </div>
                            <div>
                              <p className="content-linein-info__label">Devices</p>
                              <p className="content-linein-meta-value">
                                {activeLineInBridgeDevices.length || '—'}
                              </p>
                            </div>
                          </div>
                        )}
                        <div className="content-linein-info__select">
                          <label htmlFor="linein-capture-device">Capture device</label>
                          <div className="content-linein-select-row">
		                            <select
		                              id="linein-capture-device"
		                              className="content-input-select"
		                              value={lineInForm.captureDeviceId}
		                              onChange={(e) =>
		                                setLineInForm((prev) => ({ ...prev, captureDeviceId: e.target.value }))
		                              }
		                              disabled={!activeLineInBridge}
	                            >
                              <option value="">Default device</option>
                              {activeLineInBridgeDevices.map((device) => (
                                <option key={device.id} value={device.id}>
                                  {device.name ? `${device.name} · ${device.id}` : device.id}
                                </option>
                              ))}
                            </select>
                          </div>
                          <p className="content-input-hint">
                            {activeLineInBridge
                              ? 'Choose which capture device the bridge should use.'
                              : 'Select a bridge to view capture devices.'}
                          </p>
                        </div>
                        <div className="content-linein-info__vad">
                          <p className="content-linein-info__label">Ingest settings</p>
                          <div className="content-linein-info__vad-grid">
                            <label className="content-linein-info__vad-field">
                              <span>Sample rate (Hz)</span>
                              <input
                                id="linein-sample-rate"
                                type="number"
                                inputMode="numeric"
                                value={lineInForm.ingestSampleRate}
                                onChange={(e) =>
                                  setLineInForm((prev) => ({ ...prev, ingestSampleRate: e.target.value }))
                                }
                                placeholder="44100"
                              />
                            </label>
                            <label className="content-linein-info__vad-field">
                              <span>Resampler</span>
		                            <select
		                              id="linein-resampler"
		                              className="content-input-select"
		                              value={lineInForm.ingestResampler}
		                              onChange={(e) =>
		                                setLineInForm((prev) => ({ ...prev, ingestResampler: e.target.value }))
		                              }
		                            >
                                <option value="linear">Linear (low quality)</option>
                                <option value="sinc-fast">Sinc-fast (balanced)</option>
                                <option value="sinc/rubato">Sinc (highest quality)</option>
                              </select>
                            </label>
                          </div>
                          <p className="content-linein-info__hint">
                            Sample rate must match the bridge capture rate. Resampler sets quality (linear → sinc-fast → sinc).
                          </p>
                        </div>
                        <div className="content-linein-info__vad">
                          <p className="content-linein-info__label">VAD settings</p>
                          <div className="content-linein-info__vad-grid">
                            <label className="content-linein-info__vad-field">
                              <span>Threshold (dB)</span>
                              <input
                                id="linein-vad-threshold"
                                type="number"
                                inputMode="decimal"
                                value={lineInForm.vadThresholdDb}
                                onChange={(e) =>
                                  setLineInForm((prev) => ({ ...prev, vadThresholdDb: e.target.value }))
                                }
                                placeholder="-45"
                              />
                            </label>
                            <label className="content-linein-info__vad-field">
                              <span>Hold (ms)</span>
                              <input
                                id="linein-vad-hold"
                                type="number"
                                inputMode="numeric"
                                value={lineInForm.vadHoldMs}
                                onChange={(e) =>
                                  setLineInForm((prev) => ({ ...prev, vadHoldMs: e.target.value }))
                                }
                                placeholder="2000"
                              />
                            </label>
                          </div>
                          <p className="content-linein-info__hint">Control when streaming starts and stops on silence.</p>
                        </div>
                      </div>
                    )}
                    {lineInForm.sourceType === 'sendspin' && (
                      <div className="content-linein-info__section">
                        <p className="content-linein-info__title">Sendspin</p>
                        <p className="content-linein-info__copy">
                          Stream audio from a Sendspin source client. Select the client ID below and capture will start
                          when the line-in input is selected.
                        </p>
                        <div className="content-linein-info__select">
                          <label htmlFor="linein-sendspin-client">Sendspin client</label>
                          <div className="content-linein-select-row content-linein-select-row--compact">
		                            <select
		                              id="linein-sendspin-client"
		                              className="content-input-select"
		                              value={lineInForm.sendspinClientId}
		                              onChange={(e) => setLineInForm((prev) => ({ ...prev, sendspinClientId: e.target.value }))}
		                            >
                              <option value="">Select a client</option>
                              {sendspinClients.map((client) => (
                                <option key={client.id} value={client.clientId}>
                                  {client.name || client.clientId}
                                </option>
                              ))}
                            </select>
                            <label className="content-linein-inline-field" htmlFor="linein-sendspin-sample-rate">
                              <span>Sample rate (Hz)</span>
                              <input
                                id="linein-sendspin-sample-rate"
                                type="number"
                                inputMode="numeric"
                                value={lineInForm.ingestSampleRate}
                                onChange={(e) =>
                                  setLineInForm((prev) => ({ ...prev, ingestSampleRate: e.target.value }))
                                }
                                placeholder="44100"
                              />
                            </label>
                          </div>
                          <div className="content-linein-format-row">
                            <label className="content-linein-inline-field content-linein-inline-field--wide" htmlFor="linein-sendspin-codec">
                              <span>Codec</span>
		                              <select
		                                id="linein-sendspin-codec"
		                                className="content-input-select"
		                                value={lineInForm.ingestCodec}
		                                onChange={(e) => setLineInForm((prev) => ({ ...prev, ingestCodec: e.target.value }))}
		                              >
                                <option value="pcm">pcm</option>
                                <option value="flac">flac</option>
                                <option value="opus">opus</option>
                                <option value="aac">aac</option>
                              </select>
                            </label>
                            <label className="content-linein-inline-field content-linein-inline-field--narrow" htmlFor="linein-sendspin-channels">
                              <span>Channels</span>
                              <input
                                id="linein-sendspin-channels"
                                type="number"
                                inputMode="numeric"
                                value={lineInForm.ingestChannels}
                                onChange={(e) => setLineInForm((prev) => ({ ...prev, ingestChannels: e.target.value }))}
                                placeholder="2"
                              />
                            </label>
                            <label className="content-linein-inline-field content-linein-inline-field--narrow" htmlFor="linein-sendspin-bit-depth">
                              <span>Bit depth</span>
                              <input
                                id="linein-sendspin-bit-depth"
                                type="number"
                                inputMode="numeric"
                                value={lineInForm.ingestBitDepth}
                                onChange={(e) => setLineInForm((prev) => ({ ...prev, ingestBitDepth: e.target.value }))}
                                placeholder="16"
                              />
                            </label>
                          </div>
                          {sendspinError && <p className="content-linein-error">{sendspinError}</p>}
                        </div>
                        <div className="content-linein-info__vad">
                          <p className="content-linein-info__label">Autoplay</p>
                          <div className="content-linein-info__select">
                            <label htmlFor="linein-autoplay-zone">Default autoplay zone</label>
                            <div className="content-linein-select-row">
                              <select
                                id="linein-autoplay-zone"
                                className="content-input-select"
                                value={lineInForm.autoPlayZoneId}
                                onChange={(e) => setLineInForm((prev) => ({ ...prev, autoPlayZoneId: e.target.value }))}
                              >
                                <option value="">Disabled</option>
                                {zoneOptions.map((zone) => (
                                  <option key={zone.id} value={String(zone.id)}>
                                    {zone.name} (#{zone.id})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <p className="content-linein-info__hint">
                              Starts this Sendspin input automatically in the selected zone when signal appears.
                            </p>
                          </div>
                        </div>
                        <div className="content-linein-info__vad">
                          <p className="content-linein-info__label">Capture settings</p>
                          <div className="content-linein-info__vad-grid">
                            <label className="content-linein-info__vad-field">
                              <span>Threshold (dB)</span>
                              <input
                                id="linein-sendspin-vad-threshold"
                                type="number"
                                inputMode="decimal"
                                value={lineInForm.vadThresholdDb}
                                onChange={(e) =>
                                  setLineInForm((prev) => ({ ...prev, vadThresholdDb: e.target.value }))
                                }
                                placeholder="-45"
                              />
                            </label>
                            <label className="content-linein-info__vad-field">
                              <span>Hold (ms)</span>
                              <input
                                id="linein-sendspin-vad-hold"
                                type="number"
                                inputMode="numeric"
                                value={lineInForm.vadHoldMs}
                                onChange={(e) =>
                                  setLineInForm((prev) => ({ ...prev, vadHoldMs: e.target.value }))
                                }
                                placeholder="2000"
                              />
                            </label>
                          </div>
                          <p className="content-linein-info__hint">
                            Optional controls for when Sendspin starts/stops streaming on silence.
                          </p>
                        </div>
                      </div>
                    )}
                    {lineInForm.sourceType === 'ingest' && (
                      <div className="content-linein-info__section">
                        <p className="content-linein-info__title">Manual ingest</p>
                        <p className="content-linein-info__copy">
                          Manual ingest supports WebSocket and TCP per line-in.
                        </p>
                        <div className="content-linein-info__manual">
                          <p className="content-linein-info__label">Ingest endpoints</p>
                          <div className="content-linein-info__urls">
                            <p className="content-linein-info__label">WebSocket ingest</p>
                            <code>{`${ingestWsUrl}/ingest/${ingestId}`}</code>
                            <p className="content-linein-info__label">TCP ingest</p>
                            <code>{`tcp://${ingestTcpHost}:7080`}</code>
                            <p className="content-linein-info__hint">
                              For manual testing only. Send the line-in ID as the first line (ending with newline),
                              then stream raw audio.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                    {lineInForm.sourceType === 'lox-beolink' && (
                      <div className="content-linein-info__section">
                        <p className="content-linein-info__title">Lox BeoLink</p>
                        <p className="content-linein-info__copy">
                          Lox BeoLink line-in ingests audio from a BeoLink gateway integration.
                        </p>
                      </div>
                    )}
                  </div>
                </aside>
                <div className="content-actions content-actions--linein">
                  <button
                    type="button"
                    className="primary"
                    onClick={handleLineInSave}
                    disabled={
                      !lineInForm.name.trim() ||
                      lineInSubmitting ||
                      (lineInForm.sourceType === 'sendspin' && !lineInForm.sendspinClientId.trim()) ||
                      (lineInForm.sourceType === 'bridge' && !lineInForm.bridgeId.trim())
                    }
                  >
                    {lineInSubmitting ? 'Saving…' : lineInEditingId ? 'Save line-in' : 'Add line-in'}
                  </button>
	                      <button
	                        type="button"
	                        className="secondary"
	                        onClick={() => closeLineInModal()}
	                        disabled={lineInSubmitting}
	                      >
	                        Cancel
	                      </button>
                </div>
                  </div>
                );
              })()}
        </Modal>
      )}
      {bridgeModalOpen && (
        <Modal
          open
          onClose={() => closeBridgeModal(true)}
          backdropClassName="content-modal-backdrop"
          dialogClassName="content-modal"
          ariaLabelledBy="bridge-modal-title"
          closeOnBackdrop
          closeOnEscape
          bodyClasses={['modal-open']}
          scrollToTop
        >
              <div className="content-modal-header">
                <div>
                  <h4 id="bridge-modal-title">{bridgeEditingId ? 'Edit bridge' : 'Add bridge'}</h4>
                  <p className="content-body-copy">
                    Expose bridged service as a Spotify-compatible source.
                  </p>
                </div>
              </div>
              <div className="content-bridge-modal-body">
                <div className="content-bridge-steps">
                  <div className="content-bridge-step">
                    <span className="content-bridge-step-label">Step 1</span>
                    <h5>Choose provider</h5>
                    <p className="content-body-copy content-body-copy--muted">
                      Pick which service you want to expose through the Spotify-compatible bridge.
                    </p>
                    <div className="content-bridge-picker">
                      <div className="content-bridge-logo-swatch" aria-hidden="true">
                        {bridgeProviderLogoUrl ? (
                          <img className="content-bridge-logo" src={bridgeProviderLogoUrl} alt="" loading="lazy" />
                        ) : (
                          <span className="content-bridge-logo-fallback">?</span>
                        )}
                      </div>
                      <div className="content-bridge-picker-field">
                        <label htmlFor="bridge-provider">Provider</label>
                        <select
                          id="bridge-provider"
                          className="content-input-select"
                          value={bridgeForm.provider}
                          onChange={(e) => updateBridgeForm({ provider: e.target.value as BridgeFormState['provider'] })}
                          disabled={bridgeSubmitting}
                          data-autofocus
                        >
                          <option value="musicassistant">Music Assistant</option>
                          <option value="applemusic">Apple Music</option>
                          <option value="ytmusic">YouTube Music</option>
                          <option value="youtube">YouTube</option>
                          <option value="deezer">Deezer</option>
                          <option value="tidal">Tidal</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="content-bridge-step content-bridge-step--info">
                    <div className="content-bridge-provider-info">
                      <div className="content-bridge-provider-header">
                        {bridgeProviderLogoUrl && (
                          <img className="content-bridge-provider-logo" src={bridgeProviderLogoUrl} alt="" loading="lazy" />
                        )}
                        <div>
                          {bridgeForm.provider === 'musicassistant' && <h5>Music Assistant</h5>}
                          {bridgeForm.provider === 'applemusic' && <h5>Apple Music</h5>}
                          {bridgeForm.provider === 'ytmusic' && <h5>YouTube Music</h5>}
                          {bridgeForm.provider === 'youtube' && <h5>YouTube</h5>}
                          {bridgeForm.provider === 'deezer' && <h5>Deezer</h5>}
                          {bridgeForm.provider === 'tidal' && <h5>Tidal</h5>}
                          <p className="content-bridge-provider-subtitle">Bridge setup details</p>
                        </div>
                      </div>
                      {bridgeForm.provider === 'musicassistant' && (
                        <>
                          <p>
                            Music Assistant exposes one Spotify account per configured MA account. Create dedicated MA accounts with
                            provider filters to surface specific services in Loxone.
                          </p>
                          <span className="content-bridge-badge">Requires Music Assistant 2.7+</span>
                        </>
                      )}
                      {bridgeForm.provider === 'applemusic' && (
                        <p>
                          Use a Media User Token from music.apple.com to enable Apple Music browsing and playback. Tokens can be refreshed
                          anytime from your browser session.
                        </p>
                      )}
                      {bridgeForm.provider === 'ytmusic' && (
                        <p>
                          YouTube Music uses browser cookies for authentication. Paste a full Cookie header from your signed-in
                          music.youtube.com session to enable your library and liked songs.
                        </p>
                      )}
                      {bridgeForm.provider === 'deezer' && (
                        <p>
                          Deezer works without credentials for public catalog data. Add an ARL cookie only if you need private playlists or
                          recommendations.
                        </p>
                      )}
                      {bridgeForm.provider === 'tidal' && (
                        <p>
                          Provide a valid access token plus a two-letter country code to enable Tidal catalog and playback.
                        </p>
                      )}
                      {bridgeForm.provider === 'youtube' && (
                        <>
                          <p>
                            YouTube works out of the box with no credentials — search and public playlists are available immediately.
                            Add an API key for better search quality. Add OAuth credentials to browse your liked videos, personal playlists,
                            and subscriptions.
                          </p>
                          <div className="content-bridge-notice">
                            <span className="content-bridge-notice__icon">ℹ</span>
                            <div>
                              <p>
                                <strong>Streams take a few seconds to start.</strong> YouTube does not expose direct audio URLs —
                                each track is resolved on demand via yt-dlp, which typically takes 3–7 seconds on a cold cache.
                              </p>
                              <p>
                                The player shows <em>Loading…</em> immediately when you tap a song, then switches to the track
                                name once audio actually begins. Subsequent plays of the same song are served from a 1-hour cache
                                and start almost instantly.
                              </p>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="content-bridge-step content-bridge-step--form">
                  <span className="content-bridge-step-label">Step 2</span>
                  {bridgeForm.provider === 'musicassistant' && (
                    <div className="content-bridge-form-grid">
                      <div className="content-custom-radio-field">
                        <label htmlFor="bridge-host">Host</label>
                        <input
                          id="bridge-host"
                          type="text"
                          value={bridgeForm.host}
                          onChange={(e) => updateBridgeForm({ host: e.target.value })}
                          placeholder="127.0.0.1"
                          autoComplete="off"
                        />
                      </div>
                      <div className="content-custom-radio-field">
                        <label htmlFor="bridge-port">Port</label>
                        <input
                          id="bridge-port"
                          type="number"
                          value={bridgeForm.port}
                          onChange={(e) => updateBridgeForm({ port: Number(e.target.value) || 0 })}
                          placeholder="8095"
                          min={1}
                        />
                      </div>
                      <div className="content-custom-radio-field content-custom-radio-field--span">
                        <label htmlFor="bridge-apikey">API key</label>
                        <p className="content-input-hint">
                          Generate a long-lived token under your Music Assistant account settings.
                        </p>
                        <input
                          id="bridge-apikey"
                          type="text"
                          value={bridgeForm.apiKey}
                          onChange={(e) => updateBridgeForm({ apiKey: e.target.value })}
                          placeholder="token"
                          autoComplete="off"
                        />
                      </div>
                      <div className="content-custom-radio-field content-custom-radio-field--span">
                        <label>Integration mode</label>
                        <p className="content-input-hint">
                          Choose how Music Assistant integrates with this audio server. You can change this at any time.
                        </p>
                        <div className="content-ma-mode-grid" role="radiogroup" aria-label="Music Assistant integration mode">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={bridgeForm.mode === 'source'}
                            className={`content-ma-mode-card${bridgeForm.mode === 'source' ? ' is-selected' : ''}`}
                            onClick={() => updateBridgeForm({ mode: 'source' })}
                          >
                            <div className="content-ma-mode-card__head">
                              <span className="content-ma-mode-card__badge">Source</span>
                              <span className="content-ma-mode-card__title">MA as a streaming source</span>
                            </div>
                            <p className="content-ma-mode-card__lede">
                              Music Assistant streams audio into this audio server. Each Loxone zone gets a virtual MA player and audio plays through the zone's normal output (sendspin, etc.).
                            </p>
                            <ul className="content-ma-mode-card__points">
                              <li>Audio flows through this server's outputs</li>
                              <li>Other audio sources (Spotify Connect, line-in, alerts) keep working alongside MA</li>
                              <li>Best when MA is your music library/streaming brain and Loxone owns the speakers</li>
                            </ul>
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={bridgeForm.mode === 'sink'}
                            className={`content-ma-mode-card${bridgeForm.mode === 'sink' ? ' is-selected' : ''}`}
                            onClick={() => updateBridgeForm({ mode: 'sink' })}
                          >
                            <div className="content-ma-mode-card__head">
                              <span className="content-ma-mode-card__badge content-ma-mode-card__badge--alt">Sink</span>
                              <span className="content-ma-mode-card__title">MA players as zone outputs</span>
                            </div>
                            <p className="content-ma-mode-card__lede">
                              Existing Music Assistant players (Sonos, Chromecast, snapcast, …) appear as Loxone zone outputs. Audio plays directly on the MA player; this server only proxies commands and mirrors state.
                            </p>
                            <ul className="content-ma-mode-card__points">
                              <li>No audio passes through this server</li>
                              <li>Loxone shows live status from MA (now-playing, volume, queue)</li>
                              <li>Best when Music Assistant is already your primary music server and you just want to mirror it to Loxone — adds MA as an extra link in the chain</li>
                            </ul>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {bridgeForm.provider === 'applemusic' && (
                    <div className="content-bridge-form-grid">
                      <div className="content-custom-radio-field content-custom-radio-field--span">
                        <label htmlFor="bridge-usertoken">Media user token</label>
                        <p className="content-input-hint">Paste a token from your music.apple.com session.</p>
                        <textarea
                          id="bridge-usertoken"
                          value={bridgeForm.userToken}
                          onChange={(e) => updateBridgeForm({ userToken: e.target.value })}
                          placeholder="Media user token"
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          rows={4}
                          className="content-token-textarea"
                        />
                      </div>
                      <div className="content-widevine-panel" role="group" aria-label="Widevine CDM setup">
                        <div className="content-widevine-header">
                          <div>
                            <div className="content-widevine-title">Widevine CDM</div>
                            <div className="content-widevine-subtitle">
                              Required for Apple Music DRM playback. Stored locally under <code>data/widevine_cdm</code>.
                            </div>
                          </div>
                          <span className={`content-status-pill tone-${widevineTone}`}>{widevineLabel}</span>
                        </div>
                        {appleMusicWidevineStatus?.details?.length ? (
                          <ul className="content-widevine-details">
                            {appleMusicWidevineStatus.details.map((detail) => (
                              <li key={detail}>{detail}</li>
                            ))}
                          </ul>
                        ) : null}
                        <div className="content-widevine-grid">
                          <div
                            className={`content-dropzone content-dropzone--widevine ${appleMusicPrivateKeyFile ? 'is-selected' : ''} ${appleMusicWidevineUploading ? 'is-disabled' : ''}`}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                (e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null)?.click();
                              }
                            }}
                            onClick={(e) => {
                              (e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null)?.click();
                            }}
                          >
                            <input
                              id="applemusic-private-key"
                              type="file"
                              accept=".pem"
                              onChange={(e) => setAppleMusicPrivateKeyFile(e.target.files?.[0] ?? null)}
                              disabled={appleMusicWidevineUploading}
                            />
                            <div className="content-dropzone__title">
                              <span className="content-dropzone__icon" aria-hidden="true">
                                PK
                              </span>
                              private_key.pem
                              {appleMusicPrivateKeyFile ? <span className="content-widevine-badge">Selected</span> : null}
                              {!appleMusicPrivateKeyFile && showUploadedBadge(appleMusicWidevineUploadedAt.privateKey)
                                ? <span className="content-widevine-badge content-widevine-badge--ok">Uploaded</span>
                                : null}
                            </div>
                            <div className="content-dropzone__meta">
                              {appleMusicWidevineUploading
                                ? 'Waiting…'
                                : appleMusicPrivateKeyFile
                                  ? appleMusicPrivateKeyFile.name
                                  : widevineFiles?.privateKey?.present
                                    ? `Stored (${formatBytes(widevineFiles.privateKey.bytes)})`
                                    : 'Not stored'}
                            </div>
                            <div className="content-dropzone__hint">PEM</div>
                          </div>
                          <div
                            className={`content-dropzone content-dropzone--widevine ${appleMusicClientIdFile ? 'is-selected' : ''} ${appleMusicWidevineUploading ? 'is-disabled' : ''}`}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                (e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null)?.click();
                              }
                            }}
                            onClick={(e) => {
                              (e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null)?.click();
                            }}
                          >
                            <input
                              id="applemusic-client-id"
                              type="file"
                              accept=".bin,application/octet-stream"
                              onChange={(e) => setAppleMusicClientIdFile(e.target.files?.[0] ?? null)}
                              disabled={appleMusicWidevineUploading}
                            />
                            <div className="content-dropzone__title">
                              <span className="content-dropzone__icon" aria-hidden="true">
                                CID
                              </span>
                              client_id.bin
                              {appleMusicClientIdFile ? <span className="content-widevine-badge">Selected</span> : null}
                              {!appleMusicClientIdFile && showUploadedBadge(appleMusicWidevineUploadedAt.clientId)
                                ? <span className="content-widevine-badge content-widevine-badge--ok">Uploaded</span>
                                : null}
                            </div>
                            <div className="content-dropzone__meta">
                              {appleMusicWidevineUploading
                                ? 'Waiting…'
                                : appleMusicClientIdFile
                                  ? appleMusicClientIdFile.name
                                  : widevineFiles?.clientId?.present
                                    ? `Stored (${formatBytes(widevineFiles.clientId.bytes)})`
                                    : 'Not stored'}
                            </div>
                            <div className="content-dropzone__hint">BIN</div>
                          </div>
                        </div>
                        <div className="content-widevine-actions">
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => void refreshAppleMusicWidevine()}
                            disabled={appleMusicWidevineLoading || appleMusicWidevineUploading}
                          >
                            Refresh status
                          </button>
                          <button
                            type="button"
                            className="primary"
                            onClick={() => void uploadAppleMusicWidevineFiles()}
                            disabled={appleMusicWidevineUploading || (!appleMusicPrivateKeyFile && !appleMusicClientIdFile)}
                          >
                            {appleMusicWidevineUploading ? 'Uploading…' : 'Upload files'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {bridgeForm.provider === 'ytmusic' && (
                    <div className="content-bridge-form-grid">
                      <div className="content-custom-radio-field">
                        <label htmlFor="bridge-ytmusic-cookie">Cookie header</label>
                        <p className="content-input-hint">
                          From <code>music.youtube.com</code> DevTools: Network request, then Request Headers, then{' '}
                          <code>cookie: ...</code> (paste the value only).
                        </p>
                        <textarea
                          id="bridge-ytmusic-cookie"
                          value={bridgeForm.ytmusicCookie}
                          onChange={(e) => updateBridgeForm({ ytmusicCookie: e.target.value })}
                          placeholder="SID=...; HSID=...; SAPISID=...; __Secure-3PAPISID=...; ..."
                          autoComplete="off"
                          rows={5}
                        />
                      </div>
                    </div>
                  )}
                  {bridgeForm.provider === 'deezer' && (
                    <div className="content-bridge-form-grid">
                      <div className="content-custom-radio-field">
                        <label htmlFor="bridge-deezer-arl">ARL cookie (optional)</label>
                        <p className="content-input-hint">
                          Add your Deezer ARL cookie to access private playlists or recommendations.
                        </p>
                        <input
                          id="bridge-deezer-arl"
                          type="text"
                          value={bridgeForm.deezerArl}
                          onChange={(e) => updateBridgeForm({ deezerArl: e.target.value })}
                          placeholder="ARL"
                          autoComplete="off"
                        />
                      </div>
                    </div>
                  )}
                  {bridgeForm.provider === 'tidal' && (
                    <div className="content-bridge-form-grid">
                      <div className="content-custom-radio-field">
                        <label htmlFor="bridge-tidal-token">Access token</label>
                        <p className="content-input-hint">Paste a token from your device authorization flow.</p>
                        <input
                          id="bridge-tidal-token"
                          type="text"
                          value={bridgeForm.tidalAccessToken}
                          onChange={(e) => updateBridgeForm({ tidalAccessToken: e.target.value })}
                          placeholder="Access token"
                          autoComplete="off"
                        />
                      </div>
                      <div className="content-custom-radio-field">
                        <label htmlFor="bridge-tidal-country">Country code</label>
                        <input
                          id="bridge-tidal-country"
                          type="text"
                          value={bridgeForm.tidalCountryCode}
                          onChange={(e) => updateBridgeForm({ tidalCountryCode: e.target.value })}
                          placeholder="US"
                          autoComplete="off"
                          maxLength={2}
                        />
                      </div>
                    </div>
                  )}
                  {bridgeForm.provider === 'youtube' && (
                    <div className="content-bridge-form-grid">
                      <div className="content-custom-radio-field content-custom-radio-field--span">
                        <label htmlFor="bridge-youtube-apikey">YouTube Data API v3 key (optional)</label>
                        <p className="content-input-hint">
                          Enables better search results and trending music charts. Without it, search still works via yt-dlp.
                          Get a free key at{' '}
                          <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">Google Cloud Console</a>{' '}
                          → Enable "YouTube Data API v3" → Create API key.
                        </p>
                        <input
                          id="bridge-youtube-apikey"
                          type="text"
                          value={bridgeForm.youtubeApiKey}
                          onChange={(e) => updateBridgeForm({ youtubeApiKey: e.target.value })}
                          placeholder="AIza..."
                          autoComplete="off"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="content-actions">
                <button
                  type="button"
                  className="primary"
                  onClick={handleBridgeAdd}
                  disabled={!bridgeFormValid || bridgeSubmitting}
                >
                  {bridgeSubmitting ? 'Saving…' : bridgeEditingId ? 'Save bridge' : 'Add bridge'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => closeBridgeModal(true)}
                  disabled={bridgeSubmitting}
                >
                  Cancel
                </button>
                {/* feedback routed to global alert */}
              </div>
        </Modal>
      )}
      {storageModalOpen && (
        <Modal
          open
          onClose={() => closeStorageModal(true)}
          backdropClassName="content-modal-backdrop"
          dialogClassName="content-modal"
          ariaLabelledBy="storage-modal-title"
          closeOnBackdrop
          closeOnEscape
          bodyClasses={['modal-open']}
          scrollToTop
        >
              <div className="content-modal-header">
                <div>
                  <h4 id="storage-modal-title">{storageEditingId ? 'Edit network share' : 'Add network share'}</h4>
                  <p className="content-body-copy">
                    Provide the network details of your NAS or network share. Credentials are optional when guest access is enabled.
                  </p>
                </div>
              </div>
              <div className="library-storage-form">
                <div className="library-storage-form-section">
                  <div className="library-storage-form-section__title">Connection</div>
                  <div className="library-storage-form-field">
                    <label htmlFor="storage-name">Display name</label>
                    <input
                      id="storage-name"
                      type="text"
                      value={storageForm.name}
                      onChange={(e) => updateStorageForm({ name: e.target.value })}
                      placeholder="NASdrive"
                      autoComplete="off"
                      data-autofocus
                    />
                  </div>
                  <div className="library-storage-form__row">
                    <div className="library-storage-form-field">
                      <label htmlFor="storage-server">Server hostname / IP</label>
                      <input
                        id="storage-server"
                        type="text"
                        value={storageForm.server}
                        onChange={(e) => updateStorageForm({ server: e.target.value })}
                        placeholder="192.168.1.20"
                        autoComplete="off"
                      />
                    </div>
                    <div className="library-storage-form-field">
                      <label htmlFor="storage-folder">Share / folder</label>
                      <input
                        id="storage-folder"
                        type="text"
                        value={storageForm.folder}
                        onChange={(e) => updateStorageForm({ folder: e.target.value })}
                        placeholder="Music"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                </div>
                <div className="library-storage-form-section">
                  <div className="library-storage-form-section__title">Access</div>
                  <div className="library-storage-form__row">
                    <div className="library-storage-form-field">
                      <label htmlFor="storage-username">Username</label>
                      <input
                        id="storage-username"
                        type="text"
                        value={storageForm.username}
                        onChange={(e) => updateStorageForm({ username: e.target.value })}
                        placeholder="user"
                        autoComplete="off"
                        disabled={storageForm.guest}
                      />
                    </div>
                    <div className="library-storage-form-field">
                      <label htmlFor="storage-password">Password</label>
                      <input
                        id="storage-password"
                        type="password"
                        value={storageForm.password}
                        onChange={(e) => updateStorageForm({ password: e.target.value })}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        disabled={storageForm.guest}
                      />
                    </div>
                  </div>
                  <label className="library-storage-checkbox" htmlFor="storage-guest">
                    <input
                      id="storage-guest"
                      type="checkbox"
                      checked={storageForm.guest}
                      onChange={(e) =>
                        updateStorageForm({
                          guest: e.target.checked,
                          ...(e.target.checked ? { username: '', password: '' } : {}),
                        })
                      }
                    />
                    Allow guest access (no credentials)
                  </label>
                </div>
                <div className="library-storage-form-section">
                  <button
                    type="button"
                    className="library-storage-advanced-toggle"
                    onClick={() => setStorageAdvancedOpen((prev) => !prev)}
                    aria-expanded={storageAdvancedOpen}
                  >
                    Advanced
                  </button>
                  {storageAdvancedOpen ? (
                    <div className="library-storage-form-field">
                      <label htmlFor="storage-options">CIFS mount options</label>
                      <input
                        id="storage-options"
                        type="text"
                        value={storageEffectiveOptionsLine}
                        onChange={(e) => updateStorageForm({ options: e.target.value })}
                        placeholder="vers=3.0,noserverino,cache=none"
                        autoComplete="off"
                      />
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="content-actions library-storage-actions">
                <button
                  type="button"
                  className="primary"
                  onClick={handleSaveLibraryStorage}
                  disabled={!storageFormValid || storageSubmitting}
                >
                  {storageSubmitting ? 'Saving…' : storageEditingId ? 'Save share' : 'Add share'}
                </button>
                <button type="button" className="secondary" onClick={() => closeStorageModal(true)} disabled={storageSubmitting}>
                  Cancel
                </button>
                {/* feedback routed to global alert */}
              </div>
        </Modal>
      )}
      </div>
    </div>
  );
}
