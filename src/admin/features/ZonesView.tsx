import React from 'react';
import './ZonesView.css';
import { getConfig, updateGroupsConfig } from '../services/setupApi';
import { fetchZoneStates, setZoneOutputLatency, updateZones, type ZonePlaybackState } from '../services/zonesApi';
import { useGlobalAlert } from '../components/GlobalAlert';
import { useConfirm } from '../components/ConfirmDialog';
import InlineState from '../components/InlineState';
import Modal from '../components/Modal';
import SearchInput from '../components/SearchInput';
import Row from '../components/Row';
import {
  getTransportDefinitions,
  discoverAirplayDevices,
  discoverGoogleCastDevices,
  discoverSonosDevices,
  discoverSendspinClients,
  discoverSnapcastClients,
  discoverSqueezeliteClients,
  discoverSpotifyDevices,
  discoverMusicAssistantPlayers,
  getMusicAssistantBridges,
  type AirplayDevice,
  type GoogleCastDevice,
  type SonosDevice,
  type SendspinClient,
  type SnapcastClient,
  type SqueezeliteClient,
  type SpotifyDevice,
  type MusicAssistantPlayer,
  type MusicAssistantBridge,
} from '../services/transportsApi';
import type {
  PowerGroupConfig,
  ZoneEqualizerConfig,
  ZoneEqualizerProvider,
  ZoneInputConfig,
  ZonePowerManagerConfig,
  ZoneStateConfig,
  ZoneTransportConfig,
} from '@/domain/config/types';
import type { TransportConfigDefinition } from '@/outputs/types';
import type { SpotifyAccountConfig } from '@/domain/config/types';

interface Zone {
  id: number;
  name: string;
  source?: string;
  sourceSerial?: string;
  sourceMac?: string;
  inputs?: ZoneInputConfig;
  powerManager?: ZonePowerManagerConfig | null;
  equalizer?: ZoneEqualizerConfig | null;
  state?: ZoneStateConfig;
  transport?: ZoneTransportConfig | null;
  transports?: ZoneTransportConfig[];
}

const STATE_CONTROLLER_OPTIONS = [
  { value: 'internal', label: 'Internal' },
  { value: 'beolink', label: 'BeoLink' },
  { value: 'sonos', label: 'Sonos' },
  { value: 'musicassistant', label: 'Music Assistant' },
] as const;

type AudioServerExtension = {
  mac?: string;
  name?: string;
};

type AudioServerConfig = {
  macId?: string;
  name?: string;
  extensions?: AudioServerExtension[];
};

interface ConfigResponse {
  config?: {
    system?: {
      audioserver?: AudioServerConfig;
    };
    content?: {
      spotify?: {
        accounts?: SpotifyAccountConfig[];
      };
    };
    inputs?: {
      airplay?: { enabled?: boolean };
      spotify?: { enabled?: boolean };
      bluetooth?: { enabled?: boolean };
    };
    groups?: {
      powerGroups?: PowerGroupConfig[];
    };
    zones?: Zone[];
  };
}

interface ZoneGroup {
  key: string;
  label: string;
  sourceSerial?: string;
  zones: Zone[];
  totalZones?: number;
  filteredEmpty?: boolean;
}

interface ExtensionPlaceholder {
  index: number;
  serial: string;
  label: string;
}

export default function ZonesView(): JSX.Element {
  const [zoneGroups, setZoneGroups] = React.useState<ZoneGroup[]>([]);
  const [baseSerial, setBaseSerial] = React.useState<string>('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [extensionPlaceholders, setExtensionPlaceholders] = React.useState<ExtensionPlaceholder[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [activeZoneModal, setActiveZoneModal] = React.useState<{
    zoneId: number;
    groupLabel?: string;
    type: 'output' | 'spotify' | 'power' | 'eq';
  } | null>(null);
  const modalCloseRef = React.useRef<HTMLButtonElement | null>(null);
  const [transportDefinitions, setTransportDefinitions] = React.useState<TransportConfigDefinition[]>([]);
  const [hasSpotifyAccounts, setHasSpotifyAccounts] = React.useState(false);
  const [spotifyDiscovery, setSpotifyDiscovery] = React.useState<Record<number, SpotifyDiscoveryState>>({});
  const [tileOutputLatencyDrafts, setTileOutputLatencyDrafts] = React.useState<Record<number, string>>({});
  const [outputFilter, setOutputFilter] = React.useState<'all' | 'assigned' | 'unassigned'>('all');
  const [zoneQuery, setZoneQuery] = React.useState('');
  const [globalInputs, setGlobalInputs] = React.useState({
    airplayEnabled: true,
    spotifyEnabled: true,
    bluetoothEnabled: true,
  });
  const [powerGroups, setPowerGroups] = React.useState<PowerGroupConfig[]>([]);
  const [zoneStateMap, setZoneStateMap] = React.useState<Record<number, ZonePlaybackState>>({});
  const { push: pushAlert } = useGlobalAlert();
  const { confirm } = useConfirm();
  const closeZoneModal = React.useCallback((): void => {
    setActiveZoneModal(null);
  }, []);

  const refreshZones = React.useCallback(async (signal?: AbortSignal): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, definitions, states] = await Promise.all([
        getConfig(),
        getTransportDefinitions(),
        fetchZoneStates().catch(() => null),
      ]);
      if (signal?.aborted) return;
      const data = cfg as ConfigResponse;
      const rawZones = data.config?.zones ?? [];
      const spotifyAccounts = Array.isArray(data.config?.content?.spotify?.accounts)
        ? data.config?.content?.spotify?.accounts
        : [];
      const base = (data.config?.system?.audioserver?.macId ?? '').toUpperCase();
      const hasAccounts = spotifyAccounts.length > 0;
      const inputs = data.config?.inputs ?? {};
      setHasSpotifyAccounts(hasAccounts);
      setBaseSerial(base);
      setGlobalInputs({
        airplayEnabled: inputs.airplay?.enabled !== false,
        spotifyEnabled: inputs.spotify?.enabled !== false,
        bluetoothEnabled: inputs.bluetooth?.enabled !== false,
      });
      setPowerGroups(Array.isArray(data.config?.groups?.powerGroups) ? data.config?.groups?.powerGroups : []);
      setTransportDefinitions(definitions);
      setZoneStateMap(states?.map ?? {});
      const sanitizedZones = rawZones.map((zone) => {
        const next: Zone = { ...zone };
        const inputs: ZoneInputConfig = { ...(zone.inputs ?? {}) };
        if (!hasAccounts) {
          inputs.spotify = { ...(inputs.spotify ?? {}), enabled: false, offload: false };
          if (inputs.spotify && 'deviceId' in inputs.spotify) {
            delete (inputs.spotify as any).deviceId;
          }
        }
        next.inputs = inputs;
        return next;
      });
      setZoneGroups(groupZones(sanitizedZones, buildSourceDirectory(data.config?.system?.audioserver), base));
    } catch (err) {
      if (signal?.aborted) return;
      setError(String(err));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    void refreshZones(controller.signal);
    return () => controller.abort();
  }, [refreshZones]);

  React.useEffect(() => {
    let cancelled = false;
    const poll = async (): Promise<void> => {
      try {
        const states = await fetchZoneStates();
        if (!cancelled) {
          setZoneStateMap(states.map);
        }
      } catch {
        // Keep current UI state on transient polling failures.
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  function handleTileOutputLatencyChange(zoneId: number, value: string): void {
    setTileOutputLatencyDrafts((prev) => ({ ...prev, [zoneId]: value }));
  }

  async function handleTileOutputLatencyCommit(
    zone: Zone,
    nextValue?: number,
  ): Promise<void> {
    const zoneId = zone.id;
    const raw = tileOutputLatencyDrafts[zoneId];
    if (typeof nextValue !== 'number') {
      if (raw === undefined) return;
      if (String(raw).trim() === '') return;
    }
    const parsed = typeof nextValue === 'number' ? nextValue : Number(raw);
    if (!Number.isFinite(parsed)) {
      pushAlert({ tone: 'error', title: 'Invalid latency', message: 'Latency must be a number.' });
      return;
    }
    const primaryTransport = getPrimaryTransport(zone);
    if (!primaryTransport) return;
    const transportId = (primaryTransport.id ?? '').toLowerCase();
    if (transportId !== 'snapcast' && transportId !== 'squeezelite' && transportId !== 'sendspin') return;
    if (transportId === 'snapcast' && extractClientIds(primaryTransport).length === 0) return;
    if (transportId === 'squeezelite' && !readStringField(primaryTransport as any, 'playerId')) return;

    const currentTransports =
      Array.isArray(zone.transports) && zone.transports.length > 0
        ? zone.transports
        : zone.transport
          ? [zone.transport]
          : [primaryTransport];
    try {
      const clamped = Math.max(0, Math.round(parsed));
      const updatedPrimary: ZoneTransportConfig = {
        ...(currentTransports[0] ?? primaryTransport),
        latencyMs: clamped,
      } as any;
      const nextTransports = [updatedPrimary, ...currentTransports.slice(1)];
      setSaving(true);
      setZoneGroups((prev) =>
        prev.map((group) => ({
          ...group,
          zones: group.zones.map((z) =>
            z.id === zoneId
              ? {
                  ...z,
                  transport: updatedPrimary,
                  transports: nextTransports,
                }
              : z,
          ),
        })),
      );
      await setZoneOutputLatency(zoneId, clamped);
      setTileOutputLatencyDrafts((prev) => ({ ...prev, [zoneId]: String(clamped) }));
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Latency update failed',
        message: err instanceof Error ? err.message : typeof err === 'string' ? err : 'Failed to update latency',
      });
    } finally {
      setSaving(false);
    }
  }

  React.useEffect(() => {
    let cancelled = false;

    return () => {
      cancelled = true;
    };
  }, []);

  const displayGroups = React.useMemo(() => {
    const placeholders: ZoneGroup[] = extensionPlaceholders.map((ph) => ({
      key: `placeholder-${ph.index}`,
      label: ph.label,
      sourceSerial: ph.serial,
      zones: [],
    }));
    return [...zoneGroups, ...placeholders];
  }, [zoneGroups, extensionPlaceholders]);

  const filteredGroups = React.useMemo(() => {
    const groups: ZoneGroup[] = [];
    const query = zoneQuery.trim().toLowerCase();
    displayGroups.forEach((group) => {
      const zones = group.zones.filter((zone) => {
        const hasOutput = Boolean(getPrimaryTransport(zone));
        if (outputFilter === 'assigned') return hasOutput;
        if (outputFilter === 'unassigned') return !hasOutput;
        return true;
      }).filter((zone) => {
        if (!query) return true;
        const name = (zone.name ?? '').toLowerCase();
        const idLabel = String(zone.id ?? '');
        const source = (zone.source ?? '').toLowerCase();
        return name.includes(query) || idLabel.includes(query) || source.includes(query);
      });
      if (zones.length > 0) {
        groups.push({ ...group, zones, totalZones: group.zones.length, filteredEmpty: false });
        return;
      }
      if (group.zones.length === 0) {
        groups.push({ ...group, zones, totalZones: 0, filteredEmpty: false });
        return;
      }
      if (outputFilter !== 'all' || query) {
        groups.push({ ...group, zones, totalZones: group.zones.length, filteredEmpty: true });
      }
    });
    return groups;
  }, [displayGroups, outputFilter, zoneQuery]);

  const totalZones = zoneGroups.reduce((sum, g) => sum + g.zones.length, 0);

  const MAX_EXTENSION_COUNT = 10;

  const extensionCount = React.useMemo(() => {
    const configured = zoneGroups.reduce((count, group) => {
      return extractExtensionIndex(group.label) ? count + 1 : count;
    }, 0);
    return configured + extensionPlaceholders.length;
  }, [zoneGroups, extensionPlaceholders]);

  const canAddExtension = Boolean(baseSerial) && extensionCount < MAX_EXTENSION_COUNT;

  function extractExtensionIndex(label: string | undefined): number | null {
    if (!label) return null;
    const match = label.match(/extension\s*(\d+)/i);
    if (!match) return null;
    const parsed = Number(match[1]);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function computeExtensionSerial(base: string, index: number): string {
    if (!base) return '';
    const value = parseInt(base, 16);
    if (!Number.isFinite(value)) return '';
    const hex = (value + index).toString(16).toUpperCase();
    return hex.padStart(base.length, '0');
  }

  function formatSerial(serial?: string): string {
    if (!serial) return '';
    const compact = serial.replace(/[^0-9A-Fa-f]/g, '');
    return compact.replace(/(..)(?=.)/g, '$1:');
  }


  function handleAddExtension(): void {
    if (!canAddExtension) {
      if (!baseSerial) return;
      pushAlert({
        tone: 'warn',
        title: 'Extension limit reached',
        message: `Maximum of ${MAX_EXTENSION_COUNT} extensions reached.`,
      });
      return;
    }
    const indexes = new Set<number>();
    zoneGroups.forEach((g) => {
      const idx = extractExtensionIndex(g.label);
      if (idx && idx > 0) indexes.add(idx);
    });
    extensionPlaceholders.forEach((ph) => {
      if (ph.index && ph.index > 0) indexes.add(ph.index);
    });
    let highest = 0;
    indexes.forEach((v) => {
      if (v > highest) highest = v;
    });
    if (indexes.size >= MAX_EXTENSION_COUNT) {
      pushAlert({
        tone: 'warn',
        title: 'Extension limit reached',
        message: `Maximum of ${MAX_EXTENSION_COUNT} extensions reached.`,
      });
      return;
    }
    const next = highest + 1;
    const serial = computeExtensionSerial(baseSerial, next);
    setExtensionPlaceholders((prev) => [
      ...prev,
      { index: next, serial, label: `Stereo Extension ${next}` },
    ]);
  }

  const definitionMap = React.useMemo(() => {
    const map = new Map<string, TransportConfigDefinition>();
    transportDefinitions.forEach((def) => map.set(def.id, def));
    return map;
  }, [transportDefinitions]);

  const activeZoneInfo = React.useMemo(() => {
    if (!activeZoneModal) return null;
    for (const group of zoneGroups) {
      const zone = group.zones.find((z) => z.id === activeZoneModal.zoneId);
      if (zone) {
        return { zone, groupLabel: activeZoneModal.groupLabel ?? group.label };
      }
    }
    return null;
  }, [activeZoneModal, zoneGroups]);

  React.useEffect(() => {
    if (activeZoneModal && !activeZoneInfo) {
      setActiveZoneModal(null);
    }
  }, [activeZoneModal, activeZoneInfo]);

  const handleTileInputToggle = React.useCallback(
    (zone: Zone, badge: InputBadge): void => {
      if (!badge.type || badge.disabled) return;
      const current = deriveZoneInputs(zone);
      if (badge.type === 'airplay') {
        current.airplay = { ...(current.airplay ?? {}), enabled: !badge.enabled };
      } else if (badge.type === 'spotify') {
        current.spotify = { ...(current.spotify ?? { publishName: zone.name }), enabled: !badge.enabled };
        if (!current.spotify.enabled) {
          current.spotify.offload = false;
          delete (current.spotify as Record<string, unknown>).deviceId;
        }
      }
      void handleInputChange(zone.id, current);
    },
    [handleInputChange],
  );

  async function handleSpotifyDiscovery(zoneId: number): Promise<void> {
    setSpotifyDiscovery((prev) => ({
      ...prev,
      [zoneId]: {
        devices: prev[zoneId]?.devices ?? [],
        loading: true,
        error: null,
      },
    }));
    try {
      const devices = await discoverSpotifyDevices();
      setSpotifyDiscovery((prev) => ({
        ...prev,
        [zoneId]: {
          devices,
          loading: false,
          error: devices.length ? null : 'No Spotify Connect devices found.',
        },
      }));
    } catch (err) {
      setSpotifyDiscovery((prev) => ({
        ...prev,
        [zoneId]: {
          devices: prev[zoneId]?.devices ?? [],
          loading: false,
          error: err instanceof Error ? err.message : 'Discovery failed',
        },
      }));
    }
  }

  function handleSpotifyOffloadToggle(zone: Zone, enabled: boolean): void {
    const next = deriveZoneInputs(zone);
    const base = next.spotify ?? { publishName: zone.name, enabled: true };
    const spotifyState: ZoneInputConfig['spotify'] = {
      ...base,
      enabled: true,
      offload: enabled,
    };
    if (!enabled) {
      delete (spotifyState as Record<string, unknown>).deviceId;
    }
    next.spotify = spotifyState ?? undefined;
    void handleInputChange(zone.id, next);
  }

  function handleSpotifyDeviceApply(zone: Zone, device: SpotifyDevice): void {
    if (!device.deviceId) return;
    const next = deriveZoneInputs(zone);
    next.spotify = {
      ...(next.spotify ?? { publishName: zone.name, enabled: true }),
      enabled: true,
      offload: true,
      deviceId: device.deviceId,
    };
    void handleInputChange(zone.id, next);
  }

  async function handleInputChange(zoneId: number, inputs: ZoneInputConfig): Promise<void> {
    setSaving(true);
    try {
      setZoneGroups((prev) =>
        prev.map((group) => ({
          ...group,
          zones: group.zones.map((z) => (z.id === zoneId ? { ...z, inputs } : z)),
        })),
      );
      await updateZones([{ id: zoneId, inputs }]);
    } catch (err) {
      pushAlert({ tone: 'error', title: 'Update failed', message: `Failed to update inputs: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  }

  async function handleStateControllerChange(zone: Zone, controller: string): Promise<void> {
    const binding = resolveStateControllerBinding(zone);
    if ((controller === 'beolink' || controller === 'sonos') && !binding.selectable) {
      pushAlert({
        tone: 'warn',
        title: 'State controller unavailable',
        message: 'Select an output with a valid host/IP first.',
      });
      return;
    }
    if (controller === 'musicassistant') {
      const primary = getPrimaryTransport(zone);
      if ((primary?.id ?? '').toLowerCase() !== 'musicassistant') {
        pushAlert({
          tone: 'warn',
          title: 'State controller unavailable',
          message: 'Pick a Music Assistant player as output first.',
        });
        return;
      }
    }
    const nextState = buildNextZoneState(zone.state, controller, binding.outputIp);
    setSaving(true);
    try {
      setZoneGroups((prev) =>
        prev.map((group) => ({
          ...group,
          zones: group.zones.map((z) => (z.id === zone.id ? { ...z, state: nextState } : z)),
        })),
      );
      await updateZones([{ id: zone.id, state: nextState }]);
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Update failed',
        message: `Failed to update state controller: ${String(err)}`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTransportChange(zone: Zone, transport: ZoneTransportConfig | null): Promise<void> {
    setSaving(true);
    const zoneId = zone.id;
    const transports = transport ? [transport] : [];
    const outputIp = extractOutputHostOrIp(transport);
    const currentController = resolveZoneStateController(zone);
    const nextController = resolveControllerForTransport(transport, currentController, outputIp);
    const nextState = buildNextZoneState(zone.state, nextController, outputIp);
    try {
      setZoneGroups((prev) =>
        prev.map((group) => ({
          ...group,
          zones: group.zones.map((z) =>
            z.id === zoneId
              ? {
                  ...z,
                  transport,
                  transports,
                  state: nextState,
                }
              : z,
          ),
        })),
      );
      await updateZones([{ id: zoneId, transports, state: nextState }]);
    } catch (err) {
      pushAlert({ tone: 'error', title: 'Update failed', message: `Failed to update outputs: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  }

  async function handlePowerManagerChange(zoneId: number, powerManager: ZonePowerManagerConfig | null): Promise<boolean> {
    setSaving(true);
    try {
      setZoneGroups((prev) =>
        prev.map((group) => ({
          ...group,
          zones: group.zones.map((z) => (z.id === zoneId ? { ...z, powerManager } : z)),
        })),
      );
      await updateZones([{ id: zoneId, powerManager }]);
      return true;
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Update failed',
        message: `Failed to update power management: ${String(err)}`,
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleEqualizerChange(zoneId: number, equalizer: ZoneEqualizerConfig | null): Promise<boolean> {
    setSaving(true);
    try {
      setZoneGroups((prev) =>
        prev.map((group) => ({
          ...group,
          zones: group.zones.map((z) => (z.id === zoneId ? { ...z, equalizer } : z)),
        })),
      );
      await updateZones([{ id: zoneId, equalizer }]);
      return true;
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Update failed',
        message: `Failed to update equalizer forwarding: ${String(err)}`,
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handlePowerGroupsSave(groups: PowerGroupConfig[]): Promise<boolean> {
    setSaving(true);
    try {
      const normalized = normalizePowerGroupsForSave(groups);
      await updateGroupsConfig({ powerGroups: normalized });
      setPowerGroups(normalized);
      return true;
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Update failed',
        message: `Failed to update shared power groups: ${String(err)}`,
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="zones-layout">
      <div className="zones-shell shell-glass">
        <header className="zones-hero panel">
          <div>
            <p className="zones-hero__eyebrow page-hero__eyebrow">AudioServer zones</p>
            <h1 className="page-hero__title">Zones & outputs</h1>
            <p className="zones-hero__subtitle page-hero__subtitle">
              See every zone per source, toggle inputs, and assign outputs or extensions.
            </p>
          </div>
          <div className="zones-hero__actions">
            <SearchInput
              className="zones-search"
              value={zoneQuery}
              onChange={setZoneQuery}
              placeholder="Search zones"
              ariaLabel="Search zones"
            />
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleAddExtension}
              disabled={!canAddExtension}
            >
              Add extension
            </button>
          </div>
        </header>

        {loading && (
          <InlineState kind="loading" title="Loading zones" message="Fetching zone configuration and outputs…" />
        )}
        {error && (
          <InlineState
            kind="error"
            title="Zones unavailable"
            message={error}
            action={{ label: 'Retry', onClick: () => void refreshZones() }}
          />
        )}

        {!loading && !error && (
          <div className="zones-grid">
            {filteredGroups.length === 0 && (
              <InlineState
                kind="empty"
                title="No zones match this filter"
                message="Try switching the output filter to see all zones, or clear your search."
                action={{
                  label: 'Clear filters',
                  onClick: () => {
                    setZoneQuery('');
                    setOutputFilter('all');
                  },
                }}
              />
            )}
            {filteredGroups.map((group) => (
              <article key={group.key} className="zone-card card card--hover">
                <header>
                  <div>
                    <p className="zone-source">{group.label || 'AudioServer'}</p>
                    <p className="zone-serial">{formatSerial(group.sourceSerial ?? baseSerial)}</p>
                  </div>
                  <div className="zone-card__header-right">
                    <div className="zones-filter-actions zone-card__filters">
                      <button
                        type="button"
                        className={`chip chip--sm${outputFilter === 'all' ? ' is-active' : ''}`}
                        onClick={() => setOutputFilter('all')}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        className={`chip chip--sm${outputFilter === 'assigned' ? ' is-active' : ''}`}
                        onClick={() => setOutputFilter('assigned')}
                      >
                        With output
                      </button>
                      <button
                        type="button"
                        className={`chip chip--sm${outputFilter === 'unassigned' ? ' is-active' : ''}`}
                        onClick={() => setOutputFilter('unassigned')}
                      >
                        Needs output
                      </button>
                    </div>
                  </div>
                  <div className="zone-count">
                    <span className="zone-count__value">{group.totalZones ?? group.zones.length}</span>
                    <span className="zone-count__label">zones</span>
                  </div>
                </header>
                <ul>
                  {group.filteredEmpty && (
                    <li className="zone-empty">No zones match this filter</li>
                  )}
                  {!group.filteredEmpty && group.zones.length === 0 && (
                    <li className="zone-empty">No zones assigned yet</li>
                  )}
                  {group.zones.map((zone) => {
                    const zoneInputs = deriveZoneInputs(zone);
                    const inputBadges = buildInputBadges(
                      zoneInputs,
                      hasSpotifyAccounts,
                      globalInputs.airplayEnabled,
                    );
                    const primaryTransport = getPrimaryTransport(zone);
                    const outputsLabel = primaryTransport ? describeTransport(primaryTransport) : 'No output';
                    const outputType = primaryTransport
                      ? primaryTransport.id === 'googleCast' && (primaryTransport as any).useSendspin
                        ? 'Sendspin over Google Cast'
                      : definitionMap.get(primaryTransport.id ?? '')?.label ?? primaryTransport.id ?? 'Custom'
                      : 'Offload only';
                  const chips =
                    inputBadges.length > 0 ? inputBadges : [{ key: 'none', label: 'No inputs', muted: true, subtle: true }];
                  const spotifyConfig = zoneInputs.spotify ?? { publishName: zone.name, enabled: true };
                  const spotifyEnabled = spotifyConfig.enabled ?? false;
                  const spotifyOffloadEnabled = spotifyConfig.offload === true;
                  const selectedSpotifyDeviceId = spotifyConfig.deviceId ?? '';
                  const discoveryState = spotifyDiscovery[zone.id];
                  const spotifyDevices = discoveryState?.devices ?? [];
                  const selectedSpotifyDevice =
                    selectedSpotifyDeviceId && spotifyDevices.find((device) => device.deviceId === selectedSpotifyDeviceId);
                  let spotifyStatusLabel = hasSpotifyAccounts ? 'Spotify Connect disabled' : 'Spotify account required';
                  let spotifyStatusHint = hasSpotifyAccounts
                    ? 'Enable to publish this room as a Spotify client'
                    : 'Add a Spotify account first';
                  if (hasSpotifyAccounts && spotifyEnabled) {
                    if (spotifyOffloadEnabled) {
                      spotifyStatusLabel = selectedSpotifyDevice?.name ?? selectedSpotifyDeviceId ?? 'Select device';
                      spotifyStatusHint = 'Offloaded player';
                    } else {
                      spotifyStatusLabel = 'Internal player';
                      spotifyStatusHint = 'Internal player';
                    }
                  }
                  const zoneOrigin = zone.source || group.label || 'AudioServer';
                  const stateController = resolveZoneStateController(zone);
                  const stateBinding = resolveStateControllerBinding(zone);
                  const stateControllerValue = stateBinding.selectable ? stateController : 'internal';
                  const stateRowClassName = `zone-state-row${
                    stateControllerValue === 'internal' ? '' : ' is-external'
                  }`;
                  const hasWebPlayer = zoneHasWebPlayer(zone);
                  const snapcastClientIds =
                    primaryTransport?.id === 'snapcast' ? extractClientIds(primaryTransport) : [];
                  const squeezelitePlayerId =
                    primaryTransport?.id === 'squeezelite' ? readStringField(primaryTransport as any, 'playerId') : '';
                  const latencyMode =
                    primaryTransport?.id === 'snapcast'
                      ? 'snapcast'
                      : primaryTransport?.id === 'squeezelite'
                        ? 'squeezelite'
                        : primaryTransport?.id === 'sendspin'
                          ? 'sendspin'
                          : null;
                  const derivedLatencyValue = (() => {
                    const rawLatency = (primaryTransport as any)?.latencyMs;
                    return typeof rawLatency === 'number' && Number.isFinite(rawLatency) ? String(rawLatency) : '';
                  })();
                  const latencyValue = tileOutputLatencyDrafts[zone.id] ?? derivedLatencyValue;
                  const latencyHint =
                    latencyMode === 'snapcast' && snapcastClientIds.length === 0
                      ? 'Select a Snapcast client in Output settings to adjust latency.'
                      : latencyMode === 'squeezelite' && !squeezelitePlayerId
                        ? 'Select a Squeezelite player in Output settings to adjust latency.'
                        : latencyMode === null
                          ? 'Latency is not available for this output.'
                          : null;
                  const powerSummary = describePowerManager(zone.powerManager, zoneStateMap[zone.id]?.powerState);
                  const powerIsOn = zoneStateMap[zone.id]?.powerState === 'on';
                  const powerIsOff = !powerIsOn;
                  const powerSummaryLabel = powerIsOn ? 'On' : 'Off';
                  const switchingEnabled = Boolean(
                    zone.powerManager?.gpio?.enabled ||
                    zone.powerManager?.url?.enabled ||
                    zone.powerManager?.udp?.enabled ||
                    zone.powerManager?.crelay?.enabled,
                  );
                  const switchingLabel = switchingEnabled ? 'On' : 'State only';
                  const eqProvider: ZoneEqualizerProvider =
                    zone.equalizer?.provider === 'squeezelite-mr'
                      ? 'squeezelite-mr'
                      : zone.equalizer?.provider === 'builtin'
                        ? 'builtin'
                        : 'off';
                  const eqProviderLabel =
                    eqProvider === 'squeezelite-mr'
                      ? 'Squeezelite MR'
                      : eqProvider === 'builtin'
                        ? 'Built-in (ffmpeg)'
                        : 'Off';
                  const eqUrlSet = Boolean(zone.equalizer?.callbackUrl?.trim());
                  const eqActive =
                    eqProvider === 'builtin' || (eqProvider === 'squeezelite-mr' && eqUrlSet);
                  const eqNeedsUrl = eqProvider === 'squeezelite-mr' && !eqUrlSet;
                  const eqStateChipLabel = eqNeedsUrl
                    ? 'Set URL'
                    : eqProvider === 'builtin'
                      ? 'Active'
                      : eqProvider === 'squeezelite-mr'
                        ? 'Forwarding'
                        : 'Off';
                  return (
                    <li key={zone.id} className="zone-row card card--pad-sm card--hover">
                      <Row
                        className="zone-row__header"
                        compact
                        title={<span className="zone-name">{zone.name}</span>}
                        subtitle={
                          zone.sourceSerial ? <span className="zone-meta">{formatSerial(zone.sourceSerial)}</span> : undefined
                        }
                        actions={<span className="zone-id-plain">#{zone.id}</span>}
                      />

                      <div className="zone-tile__split">
                        <div className="zone-section zone-section--power">
                          <div className="zone-section-head">
                            <p className="zone-section-label">Power state</p>
                            <span
                              className={`chip chip--sm chip--static zone-power-state-chip${
                                powerIsOn ? ' zone-power-state-chip--on' : ''
                              }${powerIsOff ? ' zone-power-state-chip--off' : ''}`}
                            >
                              {powerSummaryLabel}
                            </span>
                          </div>
                          <div className="zone-output-row zone-power-tile">
                            <div className="zone-power-tile__content">
                              <p className="zone-power-tile__eyebrow">Power management</p>
                              <p className="zone-power-tile__value">{switchingLabel}</p>
                            </div>
                            <button
                              type="button"
                              className="zone-power-tile__action"
                              onClick={() =>
                                setActiveZoneModal({ zoneId: zone.id, groupLabel: group.label, type: 'power' })
                              }
                              disabled={saving}
                            >
                              Configure
                            </button>
                          </div>
                        </div>
                        <div className="zone-section">
                          <div className="zone-section-head">
                            <p className="zone-section-label">State controller</p>
                          </div>
                          {(() => {
                            const primaryId = (getPrimaryTransport(zone)?.id ?? '').toLowerCase();
                            const isMaOutput = primaryId === 'musicassistant';
                            if (isMaOutput) {
                              return (
                                <div className={`${stateRowClassName} zone-state-row--locked`}>
                                  <div
                                    className="zone-state-locked"
                                    role="status"
                                    aria-label={`State controller for ${zone.name} is locked to Music Assistant`}
                                  >
                                    <svg
                                      className="zone-state-locked__icon"
                                      viewBox="0 0 24 24"
                                      width="14"
                                      height="14"
                                      aria-hidden="true"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <rect x="5" y="11" width="14" height="9" rx="2" />
                                      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                                    </svg>
                                    <div className="zone-state-locked__text">
                                      <span className="zone-state-locked__value">Music Assistant</span>
                                      <span className="zone-state-locked__hint">Linked to the Music Assistant output</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <div className={stateRowClassName}>
                                <div className="zone-state-row__control">
                                  <select
                                    value={stateControllerValue}
                                    disabled={saving}
                                    onChange={(event) => void handleStateControllerChange(zone, event.target.value)}
                                    aria-label={`State controller for ${zone.name}`}
                                  >
                                    {STATE_CONTROLLER_OPTIONS.map((option) => {
                                      let disabled = false;
                                      if (option.value === 'musicassistant') {
                                        disabled = true;
                                      } else if (option.value !== 'internal') {
                                        disabled = !stateBinding.selectable;
                                      }
                                      return (
                                        <option key={option.value} value={option.value} disabled={disabled}>
                                          {option.label}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                        <div className="zone-section">
                          <div className="zone-section-head">
                            <p className="zone-section-label">Inputs</p>
                          </div>
                          <div className="zone-input-switches">
                            {chips.map((badge, index) => (
                              <div
                                key={badge.key}
                                className={`zone-input-switch${badge.disabled ? ' is-disabled' : ''}${
                                  index === chips.length - 1 ? ' zone-input-switch--last' : ''
                                }`}
                              >
                                <div className="zone-input-switch__row">
                                  <span className="zone-input-switch__label">{badge.label}</span>
                                  {badge.type ? (
                                    <label className="zone-switch zone-switch--compact">
                                      <input
                                        type="checkbox"
                                        checked={badge.enabled}
                                        disabled={saving || badge.disabled}
                                        onChange={() => handleTileInputToggle(zone, badge)}
                                        aria-label={`Toggle ${badge.label}`}
                                      />
                                      <span className="zone-switch-slider" />
                                    </label>
                                  ) : (
                                    <span className="zone-input-switch__status">{badge.label}</span>
                                  )}
                                </div>
                                {badge.type === 'spotify' && (
                                  <div className="zone-input-hint">
                                    <span>{spotifyStatusHint}</span>
                                    <button
                                      type="button"
                                      className="zone-link-button"
                                      onClick={() =>
                                        setActiveZoneModal({ zoneId: zone.id, groupLabel: group.label, type: 'spotify' })
                                      }
                                      disabled={badge.disabled || !badge.enabled}
                                    >
                                      Configure
                                    </button>
                                  </div>
                                )}
                                {badge.type === 'airplay' && badge.disabled && (
                                  <div className="zone-input-hint">
                                    <span>Disabled globally in Setup.</span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="zone-section zone-section--eq">
                          <div className="zone-section-head">
                            <p className="zone-section-label">Equalizer handling</p>
                            <span
                              className={`chip chip--sm chip--static zone-eq-state-chip${
                                eqActive ? ' zone-eq-state-chip--on' : ''
                              }${eqNeedsUrl ? ' zone-eq-state-chip--warn' : ''}`}
                            >
                              {eqStateChipLabel}
                            </span>
                          </div>
                          <div className="zone-output-row zone-eq-tile">
                            <div className="zone-eq-tile__content">
                              <p className="zone-eq-tile__eyebrow">Handling</p>
                              <p className="zone-eq-tile__value">{eqProviderLabel}</p>
                            </div>
                            <button
                              type="button"
                              className="zone-eq-tile__action"
                              onClick={() =>
                                setActiveZoneModal({ zoneId: zone.id, groupLabel: group.label, type: 'eq' })
                              }
                              disabled={saving}
                            >
                              Configure
                            </button>
                          </div>
                        </div>
                        <div className="zone-section">
                          <div className="zone-section-head">
                            <p className="zone-section-label">Output</p>
                          </div>
                          <div className="zone-output-row">
                            <div className={`zone-output-chip${primaryTransport ? ' is-active' : ' is-empty'}`}>
                              <button
                                type="button"
                                className="zone-output-chip__action"
                                onClick={() =>
                                  setActiveZoneModal({ zoneId: zone.id, groupLabel: group.label, type: 'output' })
                                }
                              >
                                <span className="zone-output-name">{outputsLabel}</span>
                                <span className="zone-output-type">{outputType}</span>
                              </button>
                              {hasWebPlayer && (
                                <button
                                  type="button"
                                  className="zone-output-audio-button"
                                  aria-label="Open web player"
                                  title="Listen"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    window.open(`/zoneplayer/?zone=${zone.id}&autoconnect=1`, '_blank', 'noopener,noreferrer');
                                  }}
                                >
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M4 9h4l5-4v14l-5-4H4z" />
                                    <path d="M16 8a4 4 0 0 1 0 8" />
                                    <path d="M18.5 5.5a7.5 7.5 0 0 1 0 13" />
                                  </svg>
                                  <span className="zone-output-audio-label">Listen</span>
                                </button>
                              )}
                            </div>
                            <div className="zone-output-latency zone-output-latency--tile">
                              <div className="zone-output-latency__single">
                                <div className="zone-output-latency__rowline">
                                  <p className="zone-output-latency__label">Output latency</p>
                                  {latencyHint ? (
                                    <span
                                      className="zone-output-latency__status"
                                      title={latencyHint}
                                      aria-label={latencyHint}
                                    >
                                      {latencyHint === 'Latency is not available for this output.'
                                        ? 'Not available'
                                        : 'Needs setup'}
                                    </span>
                                  ) : (
                                    <div className="zone-output-latency__control" aria-label="Output latency">
                                      <input
                                        aria-label="Latency in milliseconds"
                                        className="zone-output-latency__input"
                                        type="number"
                                        min={0}
                                        step={10}
                                        inputMode="numeric"
                                        value={latencyValue}
                                        placeholder="0"
                                        onChange={(event) => handleTileOutputLatencyChange(zone.id, event.target.value)}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Enter') {
                                            event.currentTarget.blur();
                                          }
                                        }}
                                        onBlur={() => {
                                          if (!latencyMode) return;
                                          void handleTileOutputLatencyCommit(zone);
                                        }}
                                        disabled={saving}
                                      />
                                      <span className="zone-output-latency__unit" aria-hidden="true">
                                        ms
                                      </span>
                                    </div>
                                  )}
                                </div>
                                {latencyHint && latencyHint !== 'Latency is not available for this output.' ? (
                                  <p className="zone-output-latency__hint">{latencyHint}</p>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </article>
            ))}
          </div>
        )}
        {activeZoneInfo?.zone && activeZoneModal?.type === 'output' && (
          <Modal
            open
            onClose={() => closeZoneModal()}
            backdropClassName="zones-modal-backdrop"
            dialogClassName="zones-modal zones-modal--output"
            ariaLabelledBy="zone-output-modal-title"
            ariaDescribedBy="zone-output-modal-meta"
            closeOnBackdrop
            closeOnEscape
            bodyClasses={['modal-open']}
            scrollToTop
            initialFocusRef={modalCloseRef}
          >
	            <div className="zones-modal__body">
	              {(() => {
	                const activeTransport = getPrimaryTransport(activeZoneInfo.zone);
	                const activeLabel = activeTransport ? describeTransport(activeTransport) : 'No output';
	                const activeType =
                  activeTransport && activeTransport.id
                    ? activeTransport.id === 'googleCast' && (activeTransport as any)?.useSendspin
                      ? 'Sendspin over Cast'
                      : definitionMap.get(activeTransport.id)?.label ?? activeTransport.id
                    : 'Offload only';
                const hasWebPlayer = zoneHasWebPlayer(activeZoneInfo.zone);
	                return (
	                  <section className="zone-detail-block">
	                    <header className="zone-output-modal__header">
	                      <div className="zone-detail-row zone-output-modal__title-row">
	                        <div className="zone-output-modal__title-stack">
	                          <div className="zone-output-modal__heading">
	                            <p className="zone-output-modal__zone-name" id="zone-output-modal-title">
	                              {activeZoneInfo.zone.name}
	                            </p>
	                            <p className="zone-output-modal__zone-id">#{activeZoneInfo.zone.id}</p>
	                          </div>
	                          <p className="zone-output-modal__meta" id="zone-output-modal-meta">
	                            Output routing
	                          </p>
	                        </div>
	                      </div>
	                    </header>
	                    <div className="zone-output-modal__layout">
	                      <aside className="card card--pad-sm zone-output-modal__summary-card">
	                        <div className="card__header zone-output-modal__summary-header">
	                          <div>
	                            <span className="chip chip--sm chip--static is-active">Current</span>
	                            <p className="card__title zone-output-modal__summary-title">{activeLabel}</p>
	                            <p className="card__subtitle zone-output-modal__summary-subtitle">{activeType}</p>
	                          </div>
	                          <div className="zone-output-modal__summary-actions">
	                            {hasWebPlayer && (
	                              <button
	                                type="button"
	                                className="btn btn--secondary btn--compact"
	                                onClick={() =>
	                                  window.open(
	                                    `/zoneplayer/?zone=${activeZoneInfo.zone.id}&autoconnect=1`,
	                                    '_blank',
	                                    'noopener,noreferrer',
	                                  )
	                                }
	                              >
	                                Listen
	                              </button>
	                            )}
	                            {activeTransport && (
	                              <button
	                                type="button"
	                                className="btn btn--danger btn--compact"
	                                onClick={async () => {
	                                  const ok = await confirm({
	                                    title: 'Clear output?',
	                                    message: `Remove output routing for ${activeZoneInfo.zone.name}?`,
	                                    confirmLabel: 'Clear output',
	                                    cancelLabel: 'Cancel',
	                                    tone: 'danger',
	                                  });
	                                  if (ok) {
                                    void handleTransportChange(activeZoneInfo.zone, null);
                                  }
                                }}
                              >
                                Clear
	                              </button>
	                            )}
	                          </div>
	                        </div>
	                        <p className="zone-output-modal__summary-note">Changes apply instantly.</p>
	                      </aside>
                      <ZoneOutputEditor
                        zone={activeZoneInfo.zone}
                        definitions={transportDefinitions}
                        onChange={(config) => handleTransportChange(activeZoneInfo.zone, config)}
                        saving={saving}
                        describe={describeTransport}
                      />
                    </div>
                    <div className="zone-output-modal__footer">
                      <button type="button" className="primary" onClick={closeZoneModal} disabled={saving}>
                        Done
                      </button>
                    </div>
                  </section>
                );
              })()}
            </div>
          </Modal>
        )}
        {activeZoneInfo?.zone && activeZoneModal?.type === 'spotify' && (
          <Modal
            open
            onClose={() => closeZoneModal()}
            backdropClassName="zones-modal-backdrop"
            dialogClassName="zones-modal"
            ariaLabelledBy="zone-spotify-modal-title"
            closeOnBackdrop
            closeOnEscape
            bodyClasses={['modal-open']}
            scrollToTop
            initialFocusRef={modalCloseRef}
          >
            <div className="zones-modal__body">
              <section className="zone-detail-block zone-detail-block--flat">
                <div className="zone-detail-row">
                  <p className="zone-section-title" id="zone-spotify-modal-title">
                    Spotify Connect routing
                  </p>
                </div>
                <div className="zone-detail-stack">
                  <div className="zone-detail-explainer">
                    <p className="zone-detail-text muted">
                      Spotify does not expose direct stream URLs, so lox-audioserver needs a player instance to resolve the Spotify URI and
                      decode the audio.
                    </p>
                    <ul className="zone-detail-list">
                      <li>
                        Default: lox-audioserver runs a built-in player per zone. It appears as a Spotify Connect device, so you can target
                        the zone from Spotify apps, and audio routes through the zone output.
                      </li>
                      <li>
                        Offload: play on an external Spotify Connect device. Loxone playback routes directly to that device and bypasses
                        lox-audioserver processing, while state/control still syncs back.
                      </li>
                    </ul>
                    <p className="zone-detail-text zone-detail-note">
                      When input is disabled, lox-audioserver will still spin up the built-in player on demand, but it is not published as
                      a Spotify Connect device.
                    </p>
                  </div>
                </div>
                <ZoneSpotifyOffloadSection
                  zone={activeZoneInfo.zone}
                  config={
                    deriveZoneInputs(activeZoneInfo.zone).spotify ?? { enabled: true, publishName: activeZoneInfo.zone.name }
                  }
                  discovery={spotifyDiscovery[activeZoneInfo.zone.id]}
                  saving={saving}
                  onToggle={(enabled) => handleSpotifyOffloadToggle(activeZoneInfo.zone, enabled)}
                  onDiscover={() => handleSpotifyDiscovery(activeZoneInfo.zone.id)}
                  onApply={(device) => handleSpotifyDeviceApply(activeZoneInfo.zone, device)}
                />
                <div className="zone-output-modal__footer">
                  <button
                    ref={modalCloseRef}
                    type="button"
                    className="secondary"
                    onClick={closeZoneModal}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button type="button" className="primary" onClick={closeZoneModal} disabled={saving}>
                    Save
                  </button>
                </div>
              </section>
            </div>
          </Modal>
        )}
        {activeZoneInfo?.zone && activeZoneModal?.type === 'power' && (
          <Modal
            open
            onClose={() => closeZoneModal()}
            backdropClassName="zones-modal-backdrop"
            dialogClassName="zones-modal zones-modal--power"
            ariaLabelledBy="zone-power-modal-title"
            closeOnBackdrop
            closeOnEscape
            bodyClasses={['modal-open']}
            scrollToTop
          >
            <div className="zones-modal__body">
              <section className="zone-power-shell">
                <div className="zone-detail-row">
                  <div className="zone-output-modal__title-stack">
                    <div className="zone-output-modal__heading">
                      <p className="zone-output-modal__zone-name" id="zone-power-modal-title">
                        {activeZoneInfo.zone.name}
                      </p>
                      <p className="zone-output-modal__zone-id">#{activeZoneInfo.zone.id}</p>
                    </div>
                    <p className="zone-output-modal__meta">Zone power state</p>
                  </div>
                </div>
                <div className="zone-detail-stack">
                  <div className="zone-power-hero">
                    <p className="zone-power-hero__eyebrow">Power orchestration</p>
                    <p className="zone-power-hero__copy">
                      Configure local switching for this zone, or link it to a shared amp/PSU group. ON runs when
                      playback starts. OFF runs when playback pauses or stops. Shared groups switch immediately;
                      wake-up delay stays per zone.
                    </p>
                  </div>
                </div>
                <ZonePowerManagerSection
                  zone={activeZoneInfo.zone}
                  config={activeZoneInfo.zone.powerManager}
                  powerGroups={powerGroups}
                  saving={saving}
                  onChange={async (powerManager) => {
                    const ok = await handlePowerManagerChange(activeZoneInfo.zone.id, powerManager);
                    if (ok) closeZoneModal();
                  }}
                  onSavePowerGroups={handlePowerGroupsSave}
                  onCancel={closeZoneModal}
                />
              </section>
            </div>
          </Modal>
        )}
        {activeZoneInfo?.zone && activeZoneModal?.type === 'eq' && (
          <Modal
            open
            onClose={() => closeZoneModal()}
            backdropClassName="zones-modal-backdrop"
            dialogClassName="zones-modal zones-modal--eq"
            ariaLabelledBy="zone-eq-modal-title"
            closeOnBackdrop
            closeOnEscape
            bodyClasses={['modal-open']}
            scrollToTop
          >
            <div className="zones-modal__body">
              <section className="zone-eq-shell">
                <div className="zone-detail-row">
                  <div className="zone-output-modal__title-stack">
                    <div className="zone-output-modal__heading">
                      <p className="zone-output-modal__zone-name" id="zone-eq-modal-title">
                        {activeZoneInfo.zone.name}
                      </p>
                      <p className="zone-output-modal__zone-id">#{activeZoneInfo.zone.id}</p>
                    </div>
                    <p className="zone-output-modal__meta">Equalizer handling</p>
                  </div>
                </div>
                <div className="zone-detail-stack">
                  <div className="zone-power-hero">
                    <p className="zone-power-hero__eyebrow">10-band EQ handling</p>
                    <p className="zone-power-hero__copy">
                      Decide what happens with the 10-band EQ values the Loxone App sends
                      to this zone. With <strong>Off</strong> writes are ignored. Pick a{' '}
                      <strong>built-in</strong> provider to apply the EQ on this audioserver,
                      or a <strong>forwarder</strong> to mirror the changes to an external
                      equalizer.
                    </p>
                  </div>
                </div>
                <ZoneEqualizerSection
                  zone={activeZoneInfo.zone}
                  saving={saving}
                  onChange={async (eq) => {
                    await handleEqualizerChange(activeZoneInfo.zone.id, eq);
                  }}
                />
                <div className="zone-output-modal__footer">
                  <button type="button" className="primary" onClick={closeZoneModal}>
                    Done
                  </button>
                </div>
              </section>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}

interface SourceDescriptor {
  serial: string;
  label: string;
}

function groupZones(
  zones: Zone[],
  sources: Record<string, SourceDescriptor>,
  fallbackSerial?: string,
): ZoneGroup[] {
  const groups = new Map<string, ZoneGroup>();
  zones.forEach((zone) => {
    const sourceMac = zone.sourceMac?.toUpperCase() ?? fallbackSerial;
    const descriptor = (sourceMac && sources[sourceMac]) || null;
    const label = descriptor?.label || zone.source?.trim() || 'AudioServer';
    const serial = descriptor?.serial || sourceMac || zone.sourceSerial || label;
    const key = serial.toLowerCase();
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        key,
        label,
        sourceSerial: serial,
        zones: [zone],
      });
    } else {
      existing.zones.push(zone);
    }
  });
  return Array.from(groups.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function buildSourceDirectory(audioServer?: AudioServerConfig): Record<string, SourceDescriptor> {
  const directory: Record<string, SourceDescriptor> = {};
  if (!audioServer) return directory;

  const baseSerial = audioServer.macId?.toUpperCase() ?? null;
  if (baseSerial) {
    directory[baseSerial] = {
      serial: baseSerial,
      label: audioServer.name?.trim() || 'AudioServer',
    };
  }

  audioServer.extensions?.forEach((extension, index) => {
    const serial = extension.mac?.toUpperCase();
    if (!serial) return;
    directory[serial] = {
      serial,
      label: extension.name?.trim() || `Stereo Extension ${index + 1}`,
    };
  });

  return directory;
}

type InputBadge = {
  key: string;
  label: string;
  enabled: boolean;
  type?: 'airplay' | 'spotify';
  muted?: boolean;
  subtle?: boolean;
  disabled?: boolean;
};

type SpotifyDiscoveryState = {
  loading: boolean;
  error: string | null;
  devices: SpotifyDevice[];
};

type ZoneOutputEditorProps = {
  zone: Zone;
  saving: boolean;
  definitions: TransportConfigDefinition[];
  onChange: (transport: ZoneTransportConfig | null) => void;
  describe: (config: ZoneTransportConfig | null) => string;
};

type ZoneSpotifyOffloadProps = {
  zone: Zone;
  config: ZoneInputConfig['spotify'] | null | undefined;
  discovery?: SpotifyDiscoveryState;
  saving: boolean;
  onToggle: (enabled: boolean) => void;
  onDiscover: () => void;
  onApply: (device: SpotifyDevice) => void;
};

type ZonePowerManagerProps = {
  zone: Zone;
  config: ZonePowerManagerConfig | null | undefined;
  powerGroups: PowerGroupConfig[];
  saving: boolean;
  onChange: (config: ZonePowerManagerConfig | null) => void | Promise<void>;
  onSavePowerGroups: (groups: PowerGroupConfig[]) => Promise<boolean>;
  onCancel: () => void;
};

type ZoneEqualizerSectionProps = {
  zone: Zone;
  saving: boolean;
  onChange: (config: ZoneEqualizerConfig | null) => void | Promise<void>;
};

const EQ_PROVIDER_OPTIONS: ReadonlyArray<{ value: ZoneEqualizerProvider; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'builtin', label: 'Built-in (ffmpeg)' },
  { value: 'squeezelite-mr', label: 'Squeezelite Multi-Room' },
];

function normalizeEqProvider(value: unknown): ZoneEqualizerProvider {
  if (value === 'squeezelite-mr') return 'squeezelite-mr';
  if (value === 'builtin') return 'builtin';
  return 'off';
}

function ZoneEqualizerSection({ zone, saving, onChange }: ZoneEqualizerSectionProps): JSX.Element {
  const eq = zone.equalizer ?? null;
  const provider: ZoneEqualizerProvider = normalizeEqProvider(eq?.provider);
  const [callbackUrl, setCallbackUrl] = React.useState<string>(eq?.callbackUrl ?? '');

  React.useEffect(() => {
    setCallbackUrl(zone.equalizer?.callbackUrl ?? '');
  }, [zone.id, zone.equalizer?.callbackUrl]);

  const buildPayload = (
    nextProvider: ZoneEqualizerProvider,
    nextCallbackUrl: string,
  ): ZoneEqualizerConfig => {
    const next: ZoneEqualizerConfig = { provider: nextProvider };
    if (Array.isArray(eq?.bands)) {
      next.bands = [...eq!.bands!];
    }
    if (nextProvider === 'squeezelite-mr') {
      const trimmed = nextCallbackUrl.trim();
      if (trimmed) next.callbackUrl = trimmed;
    }
    return next;
  };

  function handleProviderChange(event: React.ChangeEvent<HTMLSelectElement>): void {
    void onChange(buildPayload(normalizeEqProvider(event.target.value), callbackUrl));
  }

  function commitCallbackUrl(): void {
    if ((eq?.callbackUrl ?? '') === callbackUrl.trim()) return;
    void onChange(buildPayload(provider, callbackUrl));
  }

  return (
    <aside className="card card--pad-sm zone-equalizer-section">
      <div className="zone-output-fields">
        <label className="zone-output-field">
          <span>Provider</span>
          <select value={provider} onChange={handleProviderChange} disabled={saving}>
            {EQ_PROVIDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {provider === 'builtin' && (
          <div className="zone-eq-provider-detail">
            <p className="zone-eq-provider-detail__intro">
              Bakes the 10-band EQ into the ffmpeg pipeline on this audioserver, applied
              after resampling. Bands map onto ISO frequencies (31 Hz &mdash; 16 kHz) at Q&nbsp;1.
              Slider changes restart the encoder, so expect a brief gap (&lt;1 s) in audio
              while you adjust. Sync-group members follow the leader&rsquo;s EQ.
            </p>
          </div>
        )}
        {provider === 'squeezelite-mr' && (
          <div className="zone-eq-provider-detail">
            <p className="zone-eq-provider-detail__intro">
              Forwarder for the LoxBerry <em>Squeezelite Multi-Room</em> plugin. On every
              App-driven EQ write the audioserver POSTs{' '}
              <code>{'{ zoneId, bands }'}</code> to the plugin endpoint, which applies the
              10-band values to the matching zone&rsquo;s alsaequal chain.
            </p>
            <label className="zone-output-field">
              <span>Callback URL</span>
              <input
                type="url"
                value={callbackUrl}
                onChange={(event) => setCallbackUrl(event.target.value)}
                onBlur={commitCallbackUrl}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    (event.target as HTMLInputElement).blur();
                  }
                }}
                placeholder="http://loxberry/plugins/squeezelite_mr/api.php?op=loxone_eq_set"
                disabled={saving}
              />
              <p className="zone-output-help">
                Point this at your LoxBerry host. Leave blank to keep the provider
                selected without forwarding &mdash; the chip on the tile turns amber to
                signal a missing URL.
              </p>
            </label>
          </div>
        )}
      </div>
    </aside>
  );
}

function ZoneOutputEditor({
  zone,
  saving,
  definitions,
  onChange,
  describe,
}: ZoneOutputEditorProps): JSX.Element {
  const primary = React.useMemo(() => getPrimaryTransport(zone), [zone]);
  const [selectedId, setSelectedId] = React.useState<string>(primary?.id ?? '');
  const [fieldValues, setFieldValues] = React.useState<Record<string, string>>(
    () => extractTransportFields(primary),
  );
  const [airplayDevices, setAirplayDevices] = React.useState<AirplayDevice[] | null>(null);
  const [discoveringAirplay, setDiscoveringAirplay] = React.useState(false);
  const [airplayError, setAirplayError] = React.useState<string | null>(null);
  const [castDevices, setCastDevices] = React.useState<GoogleCastDevice[] | null>(null);
  const [discoveringCast, setDiscoveringCast] = React.useState(false);
  const [castError, setCastError] = React.useState<string | null>(null);
  const [sendspinClients, setSendspinClients] = React.useState<SendspinClient[] | null>(null);
  const [discoveringSendspin, setDiscoveringSendspin] = React.useState(false);
  const [sendspinError, setSendspinError] = React.useState<string | null>(null);
  // Listen-only satellite clients (e.g. a subwoofer) fed the same audio as the
  // primary Sendspin client. Persisted on the zone output as `satellites`.
  const [satelliteIds, setSatelliteIds] = React.useState<string[]>(
    () => extractSatelliteIds(primary),
  );
  const [squeezeliteClients, setSqueezeliteClients] = React.useState<SqueezeliteClient[] | null>(
    null,
  );
  const [discoveringSqueezelite, setDiscoveringSqueezelite] = React.useState(false);
  const [squeezeliteError, setSqueezeliteError] = React.useState<string | null>(null);
  const [sonosDevices, setSonosDevices] = React.useState<SonosDevice[] | null>(null);
  const [discoveringSonos, setDiscoveringSonos] = React.useState(false);
  const [sonosError, setSonosError] = React.useState<string | null>(null);
  const [snapcastClients, setSnapcastClients] = React.useState<SnapcastClient[] | null>(null);
  const [discoveringSnapcast, setDiscoveringSnapcast] = React.useState(false);
  const [snapcastError, setSnapcastError] = React.useState<string | null>(null);
  const [maPlayers, setMaPlayers] = React.useState<MusicAssistantPlayer[] | null>(null);
  const [discoveringMa, setDiscoveringMa] = React.useState(false);
  const [maError, setMaError] = React.useState<string | null>(null);
  const [maBridges, setMaBridges] = React.useState<MusicAssistantBridge[] | null>(null);
  const [loadingMaBridges, setLoadingMaBridges] = React.useState(false);
  const [maSelectedBridgeId, setMaSelectedBridgeId] = React.useState<string>('');
  const [maBridgeMode, setMaBridgeMode] = React.useState<'source' | 'sink'>('source');
  const activeAirplayHost =
    selectedId === 'airplay'
      ? fieldValues.host || (primary as any)?.host || ''
      : primary?.id === 'airplay'
        ? (primary as any)?.host ?? ''
        : '';
  const activeCastHost =
    selectedId === 'googleCast'
      ? fieldValues.host || (primary as any)?.host || ''
      : primary?.id === 'googleCast'
        ? (primary as any)?.host ?? ''
        : '';
  const activeSendspinId =
    selectedId === 'sendspin'
      ? fieldValues.clientId || (primary as any)?.clientId || ''
      : primary?.id === 'sendspin'
        ? (primary as any)?.clientId ?? ''
        : '';
  const activeSqueezeliteId =
    selectedId === 'squeezelite'
      ? fieldValues.playerId || (primary as any)?.playerId || ''
      : primary?.id === 'squeezelite'
        ? (primary as any)?.playerId ?? ''
        : '';
  const activeSqueezeliteName =
    selectedId === 'squeezelite'
      ? fieldValues.playerName || (primary as any)?.playerName || ''
      : primary?.id === 'squeezelite'
        ? (primary as any)?.playerName ?? ''
        : '';
  const activeSonosHost =
    selectedId === 'sonos'
      ? fieldValues.host || (primary as any)?.host || ''
      : primary?.id === 'sonos'
        ? (primary as any)?.host ?? ''
        : '';
  const activeSendspinCastHost =
    selectedId === 'sendspin'
      ? fieldValues.host || ''
      : primary?.id === 'googleCast' && (primary as any)?.useSendspin
        ? (primary as any)?.host ?? ''
        : '';
  const activeSnapcastCastHost =
    selectedId === 'snapcast'
      ? fieldValues.host || (primary as any)?.host || ''
      : primary?.id === 'snapcast-cast'
        ? (primary as any)?.host ?? ''
        : '';

  const parseFriendlyName = (
    value: string | undefined,
  ): { primary: string; secondary?: string } => {
    if (!value) return { primary: '' };
    const atParts = value.split('@');
    const base = atParts.length > 1 ? atParts[atParts.length - 1] : value;
    return { primary: base.trim() };
  };

  const normalizeValue = (value: string | undefined): string => (value ?? '').trim().toLowerCase();
  const [deviceQuery, setDeviceQuery] = React.useState('');
  const normalizedDeviceQuery = normalizeValue(deviceQuery);
  const matchesDeviceQuery = (...values: Array<string | undefined | null>): boolean => {
    if (!normalizedDeviceQuery) return true;
    return values.some((value) => normalizeValue(String(value ?? '')).includes(normalizedDeviceQuery));
  };

  const tailLabel = (value: string | undefined): string => {
    if (!value) return '';
    const tokens = value.split(/[-.]/).map((part) => part.trim()).filter(Boolean);
    return tokens.length ? tokens[tokens.length - 1] : value.trim();
  };
  const formatSqueezeliteMeta = (client: SqueezeliteClient): string => {
    const state = client.state ? client.state.replace(/_/g, ' ') : '';
    const address = client.address ? `${client.address}${client.port ? `:${client.port}` : ''}` : '';
    const parts = [state, address].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'Squeezelite';
  };
  const activeSendspinCastLabel =
    (selectedId === 'sendspin' ? fieldValues.name : undefined) ||
    ((primary as any)?.name as string | undefined) ||
    tailLabel(activeSendspinCastHost);
  const activeSnapcastCastLabel =
    (selectedId === 'snapcast' ? fieldValues.name : undefined) ||
    ((primary as any)?.name as string | undefined) ||
    tailLabel(activeSnapcastCastHost);
  const definitionMap = React.useMemo(() => {
    const map = new Map<string, TransportConfigDefinition>();
    definitions.forEach((def) => map.set(def.id, def));
    return map;
  }, [definitions]);

  React.useEffect(() => {
    const nextId = primary?.id === 'snapcast-cast' ? 'snapcast' : primary?.id ?? '';
    setSelectedId(nextId);
    setFieldValues(extractTransportFields(primary));
    setSatelliteIds(extractSatelliteIds(primary));
  }, [primary]);

  const selectedDefinition = selectedId ? definitionMap.get(selectedId) ?? null : null;
  const hasFallbackOption = Boolean(selectedId && !selectedDefinition && primary);
  const isAirplay = selectedDefinition?.id === 'airplay';
  const isGoogleCast = selectedDefinition?.id === 'googleCast';
  const isSendspin = selectedDefinition?.id === 'sendspin';
  const isSqueezelite = selectedDefinition?.id === 'squeezelite';
  const isSnapcast = selectedDefinition?.id === 'snapcast';
  const isSonos = selectedDefinition?.id === 'sonos';
  const isMusicAssistant = selectedDefinition?.id === 'musicassistant';
  React.useEffect(() => {
    if (!isAirplay) {
      setAirplayDevices(null);
      setAirplayError(null);
      setDiscoveringAirplay(false);
    }
    if (!isGoogleCast && !isSendspin && !isSnapcast) {
      setCastDevices(null);
      setCastError(null);
      setDiscoveringCast(false);
    }
    if (!isSendspin) {
      setSendspinClients(null);
      setSendspinError(null);
      setDiscoveringSendspin(false);
    }
    if (!isSqueezelite) {
      setSqueezeliteClients(null);
      setSqueezeliteError(null);
      setDiscoveringSqueezelite(false);
    }
    if (!isSonos) {
      setSonosDevices(null);
      setSonosError(null);
      setDiscoveringSonos(false);
    }
    if (!isSnapcast) {
      setSnapcastClients(null);
      setSnapcastError(null);
      setDiscoveringSnapcast(false);
    }
    if (!isMusicAssistant) {
      setMaPlayers(null);
      setMaError(null);
      setDiscoveringMa(false);
      setMaBridges(null);
      setMaSelectedBridgeId('');
    }
  }, [isAirplay, isGoogleCast, isSendspin, isSqueezelite, isSonos, isSnapcast, isMusicAssistant]);

  React.useEffect(() => {
    if (isAirplay && !airplayDevices && !discoveringAirplay) {
      void handleAirplayDiscovery();
    }
  }, [isAirplay, airplayDevices, discoveringAirplay]);

  React.useEffect(() => {
    if (isGoogleCast && !castDevices && !discoveringCast) {
      void handleGoogleCastDiscovery();
    }
  }, [isGoogleCast, castDevices, discoveringCast]);

  React.useEffect(() => {
    if ((isSendspin || isSnapcast) && !castDevices && !discoveringCast) {
      void handleGoogleCastDiscovery();
    }
  }, [isSendspin, isSnapcast, castDevices, discoveringCast]);

  React.useEffect(() => {
    if (isSendspin && !sendspinClients && !discoveringSendspin) {
      void handleSendspinDiscovery();
    }
  }, [isSendspin, sendspinClients, discoveringSendspin]);

  React.useEffect(() => {
    if (isSqueezelite && !squeezeliteClients && !discoveringSqueezelite) {
      void handleSqueezeliteDiscovery();
    }
  }, [isSqueezelite, squeezeliteClients, discoveringSqueezelite]);

  React.useEffect(() => {
    if (isSonos && !sonosDevices && !discoveringSonos) {
      void handleSonosDiscovery();
    }
  }, [isSonos, sonosDevices, discoveringSonos]);

  React.useEffect(() => {
    if (isSnapcast && !snapcastClients && !discoveringSnapcast) {
      void handleSnapcastDiscovery();
    }
  }, [isSnapcast, snapcastClients, discoveringSnapcast]);

  // Load bridge list on mount so the MA output chip can be disabled when no
  // sink-mode bridge exists, without requiring the user to select MA first.
  React.useEffect(() => {
    if (maBridges !== null || loadingMaBridges) return;
    setLoadingMaBridges(true);
    setMaError(null);
    void (async () => {
      try {
        const bridges = await getMusicAssistantBridges();
        setMaBridges(bridges);
        const savedBridgeId = (fieldValues.bridgeId || (primary as any)?.bridgeId || '').trim();
        const sinkBridges = bridges.filter((b) => b.mode === 'sink' && b.enabled);
        const matchSaved = savedBridgeId
          ? bridges.find((b) => b.id.toLowerCase() === savedBridgeId.toLowerCase())
          : null;
        const initial = matchSaved ?? sinkBridges[0] ?? bridges[0] ?? null;
        if (initial) {
          setMaSelectedBridgeId(initial.id);
          setMaBridgeMode(initial.mode);
        } else {
          setMaError('No Music Assistant bridge configured. Add one under Content first.');
        }
      } catch (err) {
        setMaError(err instanceof Error ? err.message : 'Failed to load MA bridges');
      } finally {
        setLoadingMaBridges(false);
      }
    })();
  }, [maBridges, loadingMaBridges, fieldValues.bridgeId, primary]);

  // (Re)fetch players whenever the chosen bridge changes.
  React.useEffect(() => {
    if (!isMusicAssistant || !maSelectedBridgeId) return;
    void handleMusicAssistantDiscovery();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMusicAssistant, maSelectedBridgeId]);


  function persist(transportId: string, values: Record<string, string>): void {
    if (!transportId) {
      onChange(null);
      return;
    }
    const definition = definitionMap.get(transportId);
    if (!definition) return;
    const payload: ZoneTransportConfig = { id: transportId };
    definition.fields.forEach((field) => {
      const value = values[field.id];
      if (value && value.trim()) {
        payload[field.id] = value.trim();
      }
    });
    onChange(payload);
  }

  function persistSqueezelite(values: Record<string, string>): void {
    const payload: ZoneTransportConfig = {
      ...((primary?.id === 'squeezelite' ? primary : null) ?? {}),
      id: 'squeezelite',
    };
    const definition = definitionMap.get('squeezelite');
    definition?.fields.forEach((field) => {
      if (!Object.prototype.hasOwnProperty.call(values, field.id)) return;
      const value = values[field.id];
      if (value && value.trim()) {
        payload[field.id] = value.trim();
      } else {
        delete payload[field.id];
      }
    });
    ['host', 'address'].forEach((fieldId) => {
      if (!Object.prototype.hasOwnProperty.call(values, fieldId)) return;
      const value = values[fieldId];
      if (value && value.trim()) {
        payload[fieldId] = value.trim();
      } else {
        delete payload[fieldId];
      }
    });
    onChange(payload);
  }

  function handleModuleSelect(nextId: string): void {
    setDeviceQuery('');
    setSelectedId(nextId);
    const nextValues = nextId === '' ? {} : extractDefaultFieldValues(nextId, definitionMap);
    setFieldValues(nextValues);
    if (nextId === 'airplay') {
      onChange(null);
      setAirplayDevices(null);
      setAirplayError(null);
      setDiscoveringAirplay(false);
      void handleAirplayDiscovery();
      return;
    }
    if (nextId === 'googleCast') {
      onChange(null);
      setCastDevices(null);
      setCastError(null);
      setDiscoveringCast(false);
      void handleGoogleCastDiscovery();
      return;
    }
    if (nextId === 'sendspin') {
      onChange(null);
      setSendspinClients(null);
      setSendspinError(null);
      setDiscoveringSendspin(false);
      void handleSendspinDiscovery();
      return;
    }
    if (nextId === 'squeezelite') {
      onChange(null);
      setSqueezeliteClients(null);
      setSqueezeliteError(null);
      setDiscoveringSqueezelite(false);
      void handleSqueezeliteDiscovery();
      return;
    }
    if (nextId === 'sonos') {
      onChange(null);
      setSonosDevices(null);
      setSonosError(null);
      setDiscoveringSonos(false);
      void handleSonosDiscovery();
      return;
    }
    if (nextId === 'snapcast') {
      onChange(null);
      setSnapcastClients(null);
      setSnapcastError(null);
      setDiscoveringSnapcast(false);
      void handleSnapcastDiscovery();
      return;
    }
    persist(nextId, nextValues);
  }

  function handleFieldChange(fieldId: string, value: string): void {
    setFieldValues((prev) => ({ ...prev, [fieldId]: value }));
  }

  function handleFieldBlur(): void {
    if (!selectedId) {
      onChange(null);
      return;
    }
    if (
      selectedId === 'airplay' ||
      selectedId === 'googleCast' ||
      selectedId === 'sendspin'
    ) {
      return;
    }
    if (selectedId === 'squeezelite') {
      persistSqueezelite(fieldValues);
      return;
    }
    persist(selectedId, fieldValues);
  }

  async function handleAirplayDiscovery(): Promise<void> {
    if (!isAirplay || discoveringAirplay) return;
    setDiscoveringAirplay(true);
    setAirplayError(null);
    try {
      const devices = await discoverAirplayDevices();
      setAirplayDevices(devices);
      if (!devices.length) {
        setAirplayError('No AirPlay devices found.');
      }
    } catch (err) {
      setAirplayDevices([]);
      setAirplayError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringAirplay(false);
    }
  }

  function applyAirplayDevice(device: AirplayDevice): void {
    if (!selectedId) {
      setSelectedId('airplay');
    }
    const host = device.address || device.host || '';
    const payload: ZoneTransportConfig = {
      id: 'airplay',
      host,
      port: device.port,
      name: device.name,
      forceAp2: device.protocol === 'airplay',
    };
    onChange(payload);
  }

  async function handleGoogleCastDiscovery(): Promise<void> {
    if (!(isGoogleCast || isSendspin || isSnapcast) || discoveringCast) return;
    setDiscoveringCast(true);
    setCastError(null);
    try {
      const devices = await discoverGoogleCastDevices();
      setCastDevices(devices);
      if (!devices.length) {
        setCastError(null);
      }
    } catch (err) {
      setCastDevices([]);
      setCastError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringCast(false);
    }
  }

  function applyGoogleCastDevice(device: GoogleCastDevice): void {
    if (!selectedId) {
      setSelectedId('googleCast');
    }
    const host = device.address || device.host || '';
    const payload: ZoneTransportConfig = {
      id: 'googleCast',
      host,
      name: device.name,
      useSendspin: undefined,
    };
    setFieldValues({
      host,
      name: device.name || '',
    });
    onChange(payload);
  }

  async function applyGoogleCastManual(): Promise<void> {
    const hostInput = (fieldValues.host ?? '').trim();
    const ipPattern = /^\d{1,3}(\.\d{1,3}){3}$/;
    if (!hostInput) {
      setCastError('Enter a Cast IP address to continue.');
      return;
    }
    if (!ipPattern.test(hostInput)) {
      setCastError('Use a numeric IP address, e.g. 192.168.1.50');
      return;
    }
    setCastError(null);
    setDiscoveringCast(true);
    try {
      const devices = await discoverGoogleCastDevices(hostInput);
      setCastDevices(devices);
      const match =
        devices.find((device) => device.address === hostInput || device.host === hostInput) ||
        devices[0];
      const resolvedHost = match?.address || match?.host || hostInput;
      const resolvedName = match?.name || tailLabel(resolvedHost) || 'Google Cast';
      const payload: ZoneTransportConfig = {
        id: 'googleCast',
        host: resolvedHost,
        name: resolvedName,
        useSendspin: undefined,
      };
      setFieldValues({
        host: resolvedHost,
        name: resolvedName,
      });
      onChange(payload);
      return;
    } catch (err) {
      setCastDevices([]);
      setCastError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Manual probe failed',
      );
    } finally {
      setDiscoveringCast(false);
    }
  }

  async function handleSendspinDiscovery(): Promise<void> {
    if (!isSendspin || discoveringSendspin) return;
    setDiscoveringSendspin(true);
    setSendspinError(null);
    try {
      const clients = await discoverSendspinClients();
      setSendspinClients(clients);
      if (!clients.length) {
        setSendspinError('No Sendspin clients found.');
      }
    } catch (err) {
      setSendspinClients([]);
      setSendspinError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringSendspin(false);
    }
  }

  async function handleSonosDiscovery(): Promise<void> {
    if (!isSonos || discoveringSonos) return;
    setDiscoveringSonos(true);
    setSonosError(null);
    try {
      const devices = await discoverSonosDevices({
        host: activeSonosHost,
      });
      setSonosDevices(devices);
      if (!devices.length) {
        setSonosError('No Sonos devices found.');
      }
    } catch (err) {
      setSonosDevices([]);
      setSonosError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringSonos(false);
    }
  }

  function applySonosDevice(device: SonosDevice): void {
    if (!selectedId) {
      setSelectedId('sonos');
    }
    const payload: ZoneTransportConfig = {
      id: 'sonos',
      host: device.host,
      deviceName: device.name ?? device.roomName ?? '',
      householdId: device.householdId,
    };
    setFieldValues({
      host: device.host,
      deviceName: device.name ?? device.roomName ?? '',
      householdId: device.householdId ?? '',
    });
    onChange(payload);
  }

  async function handleMusicAssistantDiscovery(): Promise<void> {
    if (!isMusicAssistant || discoveringMa) return;
    if (!maSelectedBridgeId) return;
    setDiscoveringMa(true);
    setMaError(null);
    try {
      const result = await discoverMusicAssistantPlayers(maSelectedBridgeId);
      setMaPlayers(result.devices);
      setMaBridgeMode(result.bridgeMode);
      if (result.bridgeMode !== 'sink') {
        setMaError(
          'The selected Music Assistant bridge is in source mode. Switch it to sink mode under Content to use it as a zone output.',
        );
      } else if (!result.devices.length) {
        setMaError('No Music Assistant players found on this bridge.');
      }
    } catch (err) {
      setMaPlayers([]);
      setMaError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringMa(false);
    }
  }

  function applyMusicAssistantPlayer(player: MusicAssistantPlayer): void {
    if (!selectedId) {
      setSelectedId('musicassistant');
    }
    const playerName = player.name ?? player.id;
    const payload: ZoneTransportConfig = {
      id: 'musicassistant',
      bridgeId: maSelectedBridgeId,
      playerId: player.id,
      playerName,
    };
    setFieldValues({
      bridgeId: maSelectedBridgeId,
      playerId: player.id,
      playerName,
    });
    onChange(payload);
  }

  function buildSendspinPayload(clientId: string, satellites: string[]): ZoneTransportConfig {
    const payload: Record<string, unknown> = { id: 'sendspin', clientId };
    const cleaned = satellites.filter((id) => id && id !== clientId);
    if (cleaned.length > 0) {
      payload.satellites = cleaned.map((id) => ({ clientId: id }));
    }
    return payload as ZoneTransportConfig;
  }

  function applySendspinClient(client: SendspinClient): void {
    if (!selectedId) {
      setSelectedId('sendspin');
    }
    // Keep any configured satellites, but a client promoted to primary can't also
    // be its own satellite.
    const nextSatellites = satelliteIds.filter((id) => id !== client.clientId);
    setSatelliteIds(nextSatellites);
    setFieldValues({ clientId: client.clientId });
    onChange(buildSendspinPayload(client.clientId, nextSatellites));
  }

  function toggleSatellite(clientId: string): void {
    const primaryClientId = activeSendspinId || (primary as { clientId?: string } | null)?.clientId || '';
    const next = satelliteIds.includes(clientId)
      ? satelliteIds.filter((id) => id !== clientId)
      : [...satelliteIds, clientId];
    setSatelliteIds(next);
    onChange(buildSendspinPayload(primaryClientId, next));
  }

  function applySendspinCastDevice(device: GoogleCastDevice): void {
    if (!selectedId) {
      setSelectedId('sendspin');
    }
    const host = device.address || device.host || '';
    const payload: ZoneTransportConfig = {
      id: 'googleCast',
      host,
      name: device.name,
      useSendspin: true,
    };
    setFieldValues({
      host,
      name: device.name || '',
    });
    onChange(payload);
  }

  const summary = primary ? describe(primary) : 'No output';

  async function handleSqueezeliteDiscovery(): Promise<void> {
    if (!isSqueezelite || discoveringSqueezelite) return;
    setDiscoveringSqueezelite(true);
    setSqueezeliteError(null);
    try {
      const clients = await discoverSqueezeliteClients();
      setSqueezeliteClients(clients);
      if (!clients.length) {
        setSqueezeliteError('No Squeezelite players connected.');
      }
    } catch (err) {
      setSqueezeliteClients([]);
      setSqueezeliteError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringSqueezelite(false);
    }
  }

  function applySqueezeliteClient(client: SqueezeliteClient): void {
    if (!selectedId) {
      setSelectedId('squeezelite');
    }
    const discoveredHost =
      (typeof client.address === 'string' ? client.address.trim() : '') ||
      (typeof (client as { host?: string | null }).host === 'string'
        ? ((client as { host?: string | null }).host ?? '').trim()
        : '');
    const nextFieldValues = {
      ...fieldValues,
      playerId: client.playerId,
      playerName: client.name || '',
      ...(discoveredHost ? { host: discoveredHost, address: discoveredHost } : {}),
    };
    setFieldValues(nextFieldValues);
    persistSqueezelite(nextFieldValues);
  }

  async function handleSnapcastDiscovery(): Promise<void> {
    if (!isSnapcast || discoveringSnapcast) return;
    setDiscoveringSnapcast(true);
    setSnapcastError(null);
    try {
      const clients = await discoverSnapcastClients();
      setSnapcastClients(clients);
      if (!clients.length) {
        setSnapcastError('No Snapclient connections yet.');
      }
    } catch (err) {
      setSnapcastClients([]);
      setSnapcastError(
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Discovery failed',
      );
    } finally {
      setDiscoveringSnapcast(false);
    }
  }

  function applySnapcastClient(clientId: string): void {
    setSelectedId('snapcast');
    const payload: ZoneTransportConfig = {
      id: 'snapcast',
      clientIds: clientId,
    } as any;
    setFieldValues({ clientIds: clientId });
    onChange(payload);
  }


  function applySnapcastCastDevice(device: GoogleCastDevice): void {
    setSelectedId('snapcast');
    const host = device.address || device.host || '';
    const payload: ZoneTransportConfig = {
      id: 'snapcast-cast',
      host,
      name: device.name,
    };
    setFieldValues({
      host,
      name: device.name || '',
    });
    onChange(payload);
  }

  const hasSinkBridge = maBridges === null
    ? null
    : maBridges.some((b) => b.mode === 'sink' && b.enabled);
  const moduleOptions = definitions
    .filter((definition) => definition.id !== 'snapcast-cast')
    .map((definition) => {
      const active = definition.id === selectedId;
      // Disable MA output if no sink-mode bridge exists yet — keeps the option
      // visible so the user knows it's a thing, but blocks selection with a
      // tooltip pointing them to Content. Leave it enabled while the bridge
      // list is still loading, or when it's already the saved selection.
      const maDisabled =
        definition.id === 'musicassistant' && hasSinkBridge === false && !active;
      return {
        id: definition.id,
        label: definition.label,
        description: definition.description ?? '',
        active,
        disabled: maDisabled,
        disabledReason: maDisabled
          ? 'No Music Assistant bridge in sink mode. Configure one under Content first.'
          : undefined,
      };
    });
  const assetBase = import.meta.env.BASE_URL || '/';
  const providerIcon = (name: string) => `${assetBase}${name.replace(/^\//, '')}`;
  const moduleIcons: Record<string, string> = {
    airplay: providerIcon('providers/airplay.svg'),
    googleCast: providerIcon('providers/cast.svg'),
    sendspin: providerIcon('providers/sendspin.svg'),
    snapcast: providerIcon('providers/snapcast.svg'),
    sonos: providerIcon('providers/sonos.svg'),
    squeezelite: providerIcon('providers/squeezelite.svg'),
  };
	  const airplayLoaded = airplayDevices !== null;
	  const airplayDeviceItems = airplayDevices ?? [];
  const activeAirplayMatch =
    activeAirplayHost &&
    airplayDeviceItems.find((device) => (device.address || device.host) === activeAirplayHost);
  const activeAirplayLabel =
    activeAirplayMatch?.name ||
    fieldValues.name ||
    ((primary as any)?.name as string | undefined) ||
    tailLabel(activeAirplayHost);
  const airplayTiles = airplayLoaded
    ? [
        ...airplayDeviceItems.map((device) => ({
          device,
          host: device.address || device.host,
          active: activeAirplayHost && (device.address || device.host) === activeAirplayHost,
        })),
        ...(!activeAirplayMatch && activeAirplayHost
          ? [{ device: activeAirplayMatch, host: activeAirplayHost, active: true }]
          : []),
      ]
    : activeAirplayHost
      ? [{ device: activeAirplayMatch, host: activeAirplayHost, active: true }]
      : [];
	  const castLoaded = castDevices !== null;
	  const castDeviceItems = castDevices ?? [];
  const activeCastMatch =
    activeCastHost &&
    castDeviceItems.find((device) => (device.address || device.host) === activeCastHost);
  const activeCastLabel =
    activeCastMatch?.name ||
    fieldValues.name ||
    ((primary as any)?.name as string | undefined) ||
    tailLabel(activeCastHost);
  const castTiles = castLoaded
    ? [
        ...castDeviceItems.map((device) => ({
          device,
          host: device.address || device.host,
          active: activeCastHost && (device.address || device.host) === activeCastHost,
        })),
        ...(!activeCastMatch && activeCastHost
          ? [{ device: activeCastMatch, host: activeCastHost, active: true }]
          : []),
      ]
    : activeCastHost
      ? [{ device: activeCastMatch, host: activeCastHost, active: true }]
      : [];
	  const sendspinLoaded = sendspinClients !== null;
	  const sendspinDeviceItems = sendspinClients ?? [];
	  const sonosLoaded = sonosDevices !== null;
	  const sonosDeviceItems = sonosDevices ?? [];
	  const maPlayersLoaded = maPlayers !== null;
	  const maPlayerItems = maPlayers ?? [];
	  const activeMaPlayerId =
	    selectedId === 'musicassistant'
	      ? fieldValues.playerId || ((primary as any)?.playerId as string | undefined) || ''
	      : primary?.id === 'musicassistant'
	        ? ((primary as any)?.playerId as string | undefined) ?? ''
	        : '';
  const activeSonosMatch =
    activeSonosHost && sonosDeviceItems.find((device) => device.host === activeSonosHost);
  const activeSonosLabel =
    activeSonosMatch?.name ||
    fieldValues.deviceName ||
    ((primary as any)?.deviceName as string | undefined) ||
    tailLabel(activeSonosHost);
  const activeSendspinMatch =
    activeSendspinId && sendspinDeviceItems.find((client) => client.clientId === activeSendspinId);
  const activeSendspinLabel =
    activeSendspinMatch?.name || tailLabel(activeSendspinId);
	  const squeezeliteLoaded = squeezeliteClients !== null;
	  const squeezeliteDeviceItems = squeezeliteClients ?? [];
  const activeSqueezeliteMatch = activeSqueezeliteId
    ? squeezeliteDeviceItems.find((client) => client.playerId === activeSqueezeliteId)
    : activeSqueezeliteName
      ? squeezeliteDeviceItems.find(
          (client) => normalizeValue(client.name) === normalizeValue(activeSqueezeliteName),
        )
      : undefined;
  const activeSqueezeliteLabel =
    activeSqueezeliteMatch?.name ||
    fieldValues.playerName ||
    ((primary as any)?.playerName as string | undefined) ||
    tailLabel(activeSqueezeliteId);
	  const snapcastLoaded = snapcastClients !== null;
	  const snapcastDeviceItems = snapcastClients ?? [];

	  const discoveredSummary = (loaded: boolean, discovering: boolean, count: number): string => {
	    if (discovering) return 'Discovering…';
	    if (!loaded) return '';
	    return `${count} discovered`;
	  };
  const activeSnapcastIds = (fieldValues.clientIds ?? '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const sendspinTiles = sendspinLoaded
    ? [
        ...sendspinDeviceItems.map((client) => ({
          device: client,
          host: client.clientId,
          active: activeSendspinId === client.clientId,
        })),
        ...(!activeSendspinMatch && activeSendspinId
          ? [{ device: activeSendspinMatch, host: activeSendspinId, active: true }]
          : []),
      ]
    : activeSendspinId
      ? [{ device: activeSendspinMatch, host: activeSendspinId, active: true }]
      : [];
  const squeezeliteTiles = squeezeliteLoaded
    ? [
        ...squeezeliteDeviceItems.map((client) => ({
          device: client,
          host: client.playerId,
          active: activeSqueezeliteId
            ? client.playerId === activeSqueezeliteId
            : activeSqueezeliteName
              ? normalizeValue(client.name) === normalizeValue(activeSqueezeliteName)
              : false,
        })),
        ...(!activeSqueezeliteMatch && (activeSqueezeliteId || activeSqueezeliteName)
          ? [
              {
                device: activeSqueezeliteMatch,
                host: activeSqueezeliteId || activeSqueezeliteName,
                active: true,
              },
            ]
          : []),
      ]
    : activeSqueezeliteId || activeSqueezeliteName
      ? [
          {
            device: activeSqueezeliteMatch,
            host: activeSqueezeliteId || activeSqueezeliteName,
            active: true,
          },
        ]
      : [];
  const sonosTiles = sonosLoaded
    ? [
        ...sonosDeviceItems.map((device) => ({
          device,
          host: device.host,
          active: device.active ?? (activeSonosHost && device.host === activeSonosHost),
        })),
        ...(!activeSonosMatch && activeSonosHost
          ? [{ device: activeSonosMatch, host: activeSonosHost, active: true }]
          : []),
      ]
    : activeSonosHost
      ? [{ device: activeSonosMatch, host: activeSonosHost, active: true }]
      : [];

  return (
    <div className="zone-output-config">
      <div className="card card--pad-sm zone-output-editor">
        <div className="card__header">
          <div className="zone-output-controller">
            <div>
              <p className="zone-output-controller__title">State controller</p>
              <p className="zone-output-controller__copy">Select where zone playback state is controlled.</p>
            </div>
            <label className="zone-output-controller__field">
              <span className="sr-only">State controller</span>
              <select defaultValue="internal" disabled aria-label="State controller">
                <option value="internal">Internal</option>
              </select>
            </label>
          </div>
        </div>
        <div className="card__header">
          <div>
            <p className="card__title">Output type</p>
            <p className="card__subtitle">Pick where this zone should play.</p>
          </div>
        </div>
        <div className="zone-output-editor__body">
          <div className="zone-output-selector">
            {moduleOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`chip chip--sm${option.active ? ' is-active' : ''}${option.disabled ? ' is-disabled' : ''}`}
                onClick={() => handleModuleSelect(option.id)}
                disabled={saving || option.disabled}
                aria-pressed={option.active}
                title={option.disabledReason}
              >
                {moduleIcons[option.id] ? (
                  <img className="zone-output-chip__icon" src={moduleIcons[option.id]} alt="" aria-hidden="true" />
                ) : null}
                <span>{option.label}</span>
              </button>
            ))}
            {!definitions.length && (
              <p className="zone-detail-text muted">No transports available for this build.</p>
            )}
          </div>
          {definitions.length === 0 && (
            <p className="zone-detail-text muted">No transports are available for this build.</p>
          )}
          {selectedDefinition &&
            !isAirplay &&
            !isGoogleCast &&
            !isSendspin &&
            !isSqueezelite &&
            !isSnapcast &&
            !isMusicAssistant && (
            <div className="zone-output-fields">
              {selectedDefinition.fields.map((field) => (
                <label key={field.id} className="zone-output-field">
                  <span>{field.label}</span>
                  <input
                    type="text"
                    value={fieldValues[field.id] ?? ''}
                    onChange={(event) => handleFieldChange(field.id, event.target.value)}
                    onBlur={handleFieldBlur}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleFieldBlur();
                      }
                    }}
                    placeholder={field.placeholder}
                    disabled={saving}
                  />
                  {field.description && <p className="zone-output-help">{field.description}</p>}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="zone-output-config__devices">
        {isAirplay && (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
	                <div className="zone-output-discovery-panel__title-stack">
	                  <p className="zone-output-discovery-panel__title">Devices</p>
	                  <p className="zone-output-discovery-panel__copy">Select a device to route audio.</p>
	                  <p className="zone-output-discovery-panel__meta">
	                    {discoveredSummary(airplayLoaded, discoveringAirplay, airplayDeviceItems.length)}
	                  </p>
	                  <p className="zone-output-discovery-panel__error" aria-live="polite">
	                    {airplayError || ''}
	                  </p>
	                </div>
                <div className="zone-output-discovery-panel__controls">
                  <label className="zone-output-search">
                    <span className="sr-only">Filter devices</span>
                    <input
                      type="search"
                      placeholder="Filter devices…"
                      value={deviceQuery}
                      onChange={(event) => setDeviceQuery(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => void handleAirplayDiscovery()}
                    disabled={saving || discoveringAirplay}
                  >
                    {discoveringAirplay ? 'Refreshing…' : 'Refresh list'}
                  </button>
                </div>
              </div>
              <div className="zone-device-list list-dividers">
                {airplayTiles.map((item, index) => {
                  const device = item.device;
                  if (!device) {
                    return (
                      <Row
                        key={`airplay-active-${item.host || index}`}
                        className="zone-device-row is-active zone-device-row--static"
                        title={<span className="row__name">{activeAirplayLabel}</span>}
                        subtitle={<span className="row__subtle">AirPlay</span>}
                        actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                      />
                    );
                  }
                  const friendly = parseFriendlyName(device.name);
                  const typeLabel = friendly.secondary || (device.protocol === 'airplay' ? 'AirPlay 2' : 'AirPlay');
                  if (
                    !matchesDeviceQuery(friendly.primary, friendly.secondary, device.name, device.address, device.host, typeLabel)
                  ) {
                    return null;
                  }
                  return (
                    <Row
                      key={device.id}
                      as="button"
                      type="button"
                      className={`zone-device-row${item.active ? ' is-active' : ''}`}
                      onClick={() => applyAirplayDevice(device)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">{typeLabel}</span>}
                      actions={item.active ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {(discoveringAirplay || (!airplayLoaded && airplayDeviceItems.length === 0)) &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <Row
                      key={`airplay-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringAirplay ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">AirPlay device</span>}
                      subtitle={<span className="row__subtle">Discovering…</span>}
                    />
                  ))}
              </div>
            </div>
          </div>
        )}
        {isGoogleCast && (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
	                <div className="zone-output-discovery-panel__title-stack">
	                  <p className="zone-output-discovery-panel__title">Devices</p>
	                  <p className="zone-output-discovery-panel__copy">Select a device to route audio.</p>
	                  <p className="zone-output-discovery-panel__meta">
	                    {discoveredSummary(castLoaded, discoveringCast, castDeviceItems.length)}
	                  </p>
	                  <p className="zone-output-discovery-panel__error" aria-live="polite">
	                    {castError || ''}
	                  </p>
	                </div>
                <div className="zone-output-discovery-panel__controls">
                  <label className="zone-output-search">
                    <span className="sr-only">Filter devices</span>
                    <input
                      type="search"
                      placeholder="Filter devices…"
                      value={deviceQuery}
                      onChange={(event) => setDeviceQuery(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => void handleGoogleCastDiscovery()}
                    disabled={saving || discoveringCast}
                  >
                    {discoveringCast ? 'Refreshing…' : 'Refresh list'}
                  </button>
                </div>
              </div>
              <div className="zone-device-list list-dividers">
                {castTiles.map((item, index) => {
                  const device = item.device;
                  if (!device) {
                    return (
                      <Row
                        key={`cast-active-${item.host || index}`}
                        className="zone-device-row is-active zone-device-row--static"
                        title={<span className="row__name">{activeCastLabel}</span>}
                        subtitle={<span className="row__subtle">Google Cast</span>}
                        actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                      />
                    );
                  }
                  const friendly = parseFriendlyName(device.name);
                  const typeLabel = friendly.secondary || tailLabel(device.manufacturer || device.model || 'Cast');
                  if (
                    !matchesDeviceQuery(friendly.primary, friendly.secondary, device.name, device.address, device.host, typeLabel)
                  ) {
                    return null;
                  }
                  return (
                    <Row
                      key={device.id}
                      as="button"
                      type="button"
                      className={`zone-device-row${item.active ? ' is-active' : ''}`}
                      onClick={() => applyGoogleCastDevice(device)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">{typeLabel}</span>}
                      actions={item.active ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {(discoveringCast || (!castLoaded && castDeviceItems.length === 0)) &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <Row
                      key={`cast-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringCast ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">Cast device</span>}
                      subtitle={<span className="row__subtle">Discovering…</span>}
                    />
                  ))}
              </div>
            </div>
            {(!castDevices || castDevices.length === 0) && !discoveringCast && (
              <>
                <p className="zone-output-status">No Google Cast devices found yet.</p>
                <div className="zone-output-manual">
                  <p className="zone-output-manual__eyebrow">Manual Cast target</p>
                  <p className="zone-output-manual__title">Probe a Cast device by IP</p>
                  <div className="zone-output-manual__row">
                    <label className="zone-output-manual__field">
                      <span>Cast IP</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        pattern="[0-9.]*"
                        placeholder="192.168.1.50"
                        value={fieldValues.host ?? ''}
                        onChange={(event) => handleFieldChange('host', event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void applyGoogleCastManual();
                          }
                        }}
                        disabled={saving}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn--primary btn--compact"
                      onClick={() => void applyGoogleCastManual()}
                      disabled={saving || !fieldValues.host?.trim()}
                    >
                      Discover
                    </button>
                  </div>
                  <p className="zone-output-manual__hint">
                    Uses the Cast setup endpoint on this IP and fills details automatically.
                  </p>
                </div>
              </>
            )}
        </div>
      )}
        {isSonos && (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
	                <div className="zone-output-discovery-panel__title-stack">
	                  <p className="zone-output-discovery-panel__title">Devices</p>
	                  <p className="zone-output-discovery-panel__copy">Select a device to route audio.</p>
	                  <p className="zone-output-discovery-panel__meta">
	                    {discoveredSummary(sonosLoaded, discoveringSonos, sonosDeviceItems.length)}
	                  </p>
	                  <p className="zone-output-discovery-panel__error" aria-live="polite">
	                    {sonosError || ''}
	                  </p>
	                </div>
                <div className="zone-output-discovery-panel__controls">
                  <label className="zone-output-search">
                    <span className="sr-only">Filter devices</span>
                    <input
                      type="search"
                      placeholder="Filter devices…"
                      value={deviceQuery}
                      onChange={(event) => setDeviceQuery(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => void handleSonosDiscovery()}
                    disabled={saving || discoveringSonos}
                  >
                    {discoveringSonos ? 'Refreshing…' : 'Refresh list'}
                  </button>
                </div>
              </div>
              <div className="zone-device-list list-dividers">
                {sonosTiles.map((item, index) => {
                  const device = item.device;
                  if (!device) {
                    return (
                      <Row
                        key={`sonos-active-${item.host || index}`}
                        className="zone-device-row is-active zone-device-row--static"
                        title={<span className="row__name">{activeSonosLabel}</span>}
                        subtitle={<span className="row__subtle">Sonos</span>}
                        actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                      />
                    );
                  }
                  const friendly = parseFriendlyName(device.name || device.roomName || device.host);
                  const typeLabel = friendly.secondary || (device.householdId ? `Sonos ${device.householdId}` : 'Sonos');
                  if (!matchesDeviceQuery(friendly.primary, friendly.secondary, device.name, device.roomName, device.host, typeLabel)) {
                    return null;
                  }
                  return (
                    <Row
                      key={device.id}
                      as="button"
                      type="button"
                      className={`zone-device-row${item.active ? ' is-active' : ''}`}
                      onClick={() => applySonosDevice(device)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">{typeLabel}</span>}
                      actions={item.active ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {(discoveringSonos || (!sonosLoaded && sonosDeviceItems.length === 0)) &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <Row
                      key={`sonos-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringSonos ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">Sonos device</span>}
                      subtitle={<span className="row__subtle">Discovering…</span>}
                    />
                  ))}
              </div>
            </div>
          </div>
        )}
        {isMusicAssistant && (() => {
          const bridgeIsSource =
            maBridges !== null && !!maSelectedBridgeId && maBridgeMode !== 'sink';
          return (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
                <div className="zone-output-discovery-panel__title-stack">
                  <p className="zone-output-discovery-panel__title">Music Assistant players</p>
                  <p className="zone-output-discovery-panel__copy">
                    Pick the MA player that should act as this zone's output. Audio will play directly on that player; this server only proxies commands and mirrors state.
                  </p>
                  {!bridgeIsSource && (
                    <p className="zone-output-discovery-panel__meta">
                      {discoveredSummary(maPlayersLoaded, discoveringMa, maPlayerItems.length)}
                      {(() => {
                        if ((maBridges?.length ?? 0) !== 1) return null;
                        const single = maBridges?.[0];
                        if (!single) return null;
                        return <> · {single.label}</>;
                      })()}
                    </p>
                  )}
                  {!bridgeIsSource && maError && (
                    <p className="zone-output-discovery-panel__error" aria-live="polite">
                      {maError}
                    </p>
                  )}
                </div>
                {!bridgeIsSource && (
                  <div className="zone-output-discovery-panel__controls">
                    <label className="zone-output-search">
                      <span className="sr-only">Filter players</span>
                      <input
                        type="search"
                        placeholder="Filter players…"
                        value={deviceQuery}
                        onChange={(event) => setDeviceQuery(event.target.value)}
                        disabled={saving}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn--secondary btn--compact"
                      onClick={() => void handleMusicAssistantDiscovery()}
                      disabled={saving || discoveringMa || !maSelectedBridgeId}
                    >
                      {discoveringMa ? 'Refreshing…' : 'Refresh list'}
                    </button>
                  </div>
                )}
              </div>
              {(maBridges?.length ?? 0) > 1 && (
                <div className="zone-output-ma-bridge-tabs" role="tablist" aria-label="Music Assistant bridge">
                  {(maBridges ?? []).map((bridge) => {
                    const usable = bridge.mode === 'sink' && bridge.enabled;
                    const isActive = bridge.id === maSelectedBridgeId;
                    return (
                      <button
                        key={bridge.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={`zone-output-ma-bridge-tab${isActive ? ' is-active' : ''}${!usable ? ' is-disabled' : ''}`}
                        disabled={saving || !usable}
                        onClick={() => {
                          setMaSelectedBridgeId(bridge.id);
                          setMaBridgeMode(bridge.mode);
                          setMaPlayers(null);
                        }}
                      >
                        <span className="zone-output-ma-bridge-tab__label">{bridge.label}</span>
                        {bridge.mode !== 'sink' && (
                          <span className="zone-output-ma-bridge-tab__hint">source mode</span>
                        )}
                        {!bridge.enabled && (
                          <span className="zone-output-ma-bridge-tab__hint">disabled</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {bridgeIsSource && (
                <div className="zone-output-ma-source-notice" role="alert">
                  <p className="zone-output-ma-source-notice__title">
                    Bridge is in source mode
                  </p>
                  <p className="zone-output-ma-source-notice__body">
                    Music Assistant players can only be assigned as a zone output when their bridge is in <strong>sink mode</strong>. Open <strong>Content</strong> and switch this bridge to sink mode, or pick a different bridge above.
                  </p>
                </div>
              )}
              {!bridgeIsSource && (
              <div className="zone-device-list zone-device-list--ma list-dividers">
                {maPlayerItems.map((player) => {
                  const label = player.name || player.id;
                  const providerLabel = formatMaProviderLabel(player.provider);
                  const idTail = player.id.length > 8 ? `…${player.id.slice(-6)}` : player.id;
                  if (!matchesDeviceQuery(label, player.provider, player.id)) {
                    return null;
                  }
                  const isActive = activeMaPlayerId === player.id;
                  const unavailable = player.available === false;
                  const disabledRow = saving || maBridgeMode !== 'sink' || unavailable || player.enabled === false;
                  return (
                    <Row
                      key={player.id}
                      as="button"
                      type="button"
                      className={`zone-device-row zone-device-row--ma${isActive ? ' is-active' : ''}${unavailable ? ' is-unavailable' : ''}`}
                      onClick={() => applyMusicAssistantPlayer(player)}
                      disabled={disabledRow}
                      leading={
                        <span
                          className={`zone-device-row__avatar zone-device-row__avatar--ma zone-device-row__avatar--${(player.provider || 'generic').toLowerCase()}`}
                          aria-hidden="true"
                        >
                          {maProviderInitial(player.provider, label)}
                        </span>
                      }
                      title={<span className="row__name">{label}</span>}
                      subtitle={
                        <span className="row__subtle zone-device-row__meta">
                          {providerLabel && <span className="zone-device-row__provider">{providerLabel}</span>}
                          <span className="zone-device-row__id">{idTail}</span>
                          {unavailable && <span className="chip chip--sm chip--warn">Offline</span>}
                          {player.enabled === false && <span className="chip chip--sm chip--muted">Disabled</span>}
                        </span>
                      }
                      actions={
                        isActive ? <span className="chip chip--sm chip--static is-active">Active</span> : null
                      }
                    />
                  );
                })}
                {(discoveringMa || (!maPlayersLoaded && maPlayerItems.length === 0)) &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <Row
                      key={`ma-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringMa ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">Music Assistant player</span>}
                      subtitle={<span className="row__subtle">Discovering…</span>}
                    />
                  ))}
              </div>
              )}
            </div>
          </div>
          );
        })()}
        {isSendspin && (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
	                <div className="zone-output-discovery-panel__title-stack">
	                  <p className="zone-output-discovery-panel__title">Devices</p>
	                  <p className="zone-output-discovery-panel__copy">Tap a client to route audio.</p>
	                  <p className="zone-output-discovery-panel__meta">
	                    {discoveredSummary(
	                      sendspinLoaded || castLoaded,
	                      discoveringSendspin || discoveringCast,
	                      (sendspinLoaded ? sendspinDeviceItems.length : 0) + (castLoaded ? castDeviceItems.length : 0),
	                    )}
	                  </p>
	                  <p className="zone-output-discovery-panel__error" aria-live="polite">
	                    {sendspinError || ''}
	                  </p>
	                </div>
                <div className="zone-output-discovery-panel__controls">
                  <label className="zone-output-search">
                    <span className="sr-only">Filter devices</span>
                    <input
                      type="search"
                      placeholder="Filter devices…"
                      value={deviceQuery}
                      onChange={(event) => setDeviceQuery(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => void handleSendspinDiscovery()}
                    disabled={saving || discoveringSendspin}
                  >
                    {discoveringSendspin ? 'Refreshing…' : 'Refresh list'}
                  </button>
                </div>
              </div>
              <div className="zone-device-list list-dividers">
                {sendspinTiles.map((item, index) => {
                  const client = item.device;
                  if (!client) {
                    return (
                      <Row
                        key={`sendspin-active-${item.host || index}`}
                        className="zone-device-row is-active zone-device-row--static"
                        title={<span className="row__name">{activeSendspinLabel}</span>}
                        subtitle={<span className="row__subtle">Sendspin</span>}
                        actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                      />
                    );
                  }
                  const friendly = parseFriendlyName(client.name || client.clientId);
                  if (!matchesDeviceQuery(friendly.primary, friendly.secondary, client.name, client.clientId, 'Sendspin')) {
                    return null;
                  }
                  return (
                    <Row
                      key={client.id}
                      as="button"
                      type="button"
                      className={`zone-device-row${item.active ? ' is-active' : ''}`}
                      onClick={() => applySendspinClient(client)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">{friendly.secondary || 'Sendspin'}</span>}
                      actions={
                        item.active ? (
                          <span className="chip chip--sm chip--static is-active">Active</span>
                        ) : (
                          <span
                            role="button"
                            tabIndex={0}
                            className={`chip chip--sm zone-satellite-chip${satelliteIds.includes(client.clientId) ? ' is-active' : ''}`}
                            aria-pressed={satelliteIds.includes(client.clientId)}
                            title="Add as a listen-only satellite (e.g. a subwoofer)"
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleSatellite(client.clientId);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                event.stopPropagation();
                                toggleSatellite(client.clientId);
                              }
                            }}
                          >
                            {satelliteIds.includes(client.clientId) ? '✓ Satellite' : '+ Satellite'}
                          </span>
                        )
                      }
                    />
                  );
                })}
                {satelliteIds
                  .filter(
                    (id) =>
                      id !== activeSendspinId &&
                      !(sendspinClients ?? []).some((client) => client.clientId === id),
                  )
                  .map((id) => (
                    <Row
                      key={`sendspin-sat-offline-${id}`}
                      className="zone-device-row is-active zone-device-row--static"
                      title={<span className="row__name">{id}</span>}
                      subtitle={<span className="row__subtle">Satellite · offline</span>}
                      actions={
                        <span
                          role="button"
                          tabIndex={0}
                          className="chip chip--sm zone-satellite-chip is-active"
                          aria-pressed
                          title="Remove satellite"
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleSatellite(id);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleSatellite(id);
                            }
                          }}
                        >
                          ✓ Satellite
                        </span>
                      }
                    />
                  ))}
                {activeSendspinCastHost &&
                  !castDeviceItems.some(
                    (device) => (device.address || device.host) === activeSendspinCastHost,
                  ) && (
                    <Row
                      className="zone-device-row is-active zone-device-row--static"
                      title={<span className="row__name">{activeSendspinCastLabel}</span>}
                      subtitle={<span className="row__subtle">Cast (Sendspin)</span>}
                      actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                    />
                  )}
                {castDeviceItems.map((device) => {
                  const friendly = parseFriendlyName(device.name);
                  const isActive =
                    activeSendspinCastHost &&
                    (device.address || device.host) === activeSendspinCastHost;
                  if (
                    !matchesDeviceQuery(
                      friendly.primary,
                      friendly.secondary,
                      device.name,
                      device.address,
                      device.host,
                      'Cast (Sendspin)',
                    )
                  ) {
                    return null;
                  }
                  return (
                    <Row
                      key={`sendspin-cast-${device.id}`}
                      as="button"
                      type="button"
                      className={`zone-device-row${isActive ? ' is-active' : ''}`}
                      onClick={() => applySendspinCastDevice(device)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">Cast (Sendspin)</span>}
                      actions={isActive ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {(discoveringSendspin ||
                  (!sendspinLoaded &&
                    sendspinDeviceItems.length === 0 &&
                    castDeviceItems.length === 0 &&
                    !activeSendspinCastHost)) &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <Row
                      key={`sendspin-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringSendspin ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">Sendspin client</span>}
                      subtitle={
                        <span className="row__subtle">
                          {discoveringSendspin ? 'Discovering…' : 'No clients found'}
                        </span>
                      }
                    />
                  ))}
              </div>
              <p className="zone-output-discovery-panel__copy zone-satellite-hint">
                Tap a client to make it the main output, or <strong>＋ Satellite</strong> to add it
                as a listen-only satellite (e.g. a subwoofer) — same time-synced audio.
              </p>
            </div>
          </div>
        )}
        {isSqueezelite && (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
	                <div className="zone-output-discovery-panel__title-stack">
	                  <p className="zone-output-discovery-panel__title">Connected Squeezelite players</p>
	                  <p className="zone-output-discovery-panel__copy">Tap a player to route audio.</p>
	                  <p className="zone-output-discovery-panel__meta">
	                    {discoveredSummary(squeezeliteLoaded, discoveringSqueezelite, squeezeliteDeviceItems.length)}
	                  </p>
	                  <p className="zone-output-discovery-panel__error" aria-live="polite">
	                    {squeezeliteError || ''}
	                  </p>
	                </div>
                <div className="zone-output-discovery-panel__controls">
                  <label className="zone-output-search">
                    <span className="sr-only">Filter devices</span>
                    <input
                      type="search"
                      placeholder="Filter devices…"
                      value={deviceQuery}
                      onChange={(event) => setDeviceQuery(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => void handleSqueezeliteDiscovery()}
                    disabled={saving || discoveringSqueezelite}
                  >
                    {discoveringSqueezelite ? 'Refreshing…' : 'Refresh list'}
                  </button>
                </div>
              </div>
              <div className="zone-device-list list-dividers">
                {squeezeliteTiles.map((item, index) => {
                  const client = item.device;
                  if (!client) {
                    return (
                      <Row
                        key={`squeezelite-active-${item.host || index}`}
                        className="zone-device-row is-active zone-device-row--static"
                        title={<span className="row__name">{activeSqueezeliteLabel || 'Squeezelite player'}</span>}
                        subtitle={<span className="row__subtle">Squeezelite</span>}
                        actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                      />
                    );
                  }
                  const friendly = parseFriendlyName(client.name || client.playerId);
                  const meta = friendly.secondary || formatSqueezeliteMeta(client);
                  if (!matchesDeviceQuery(friendly.primary, friendly.secondary, client.name, client.playerId, meta, 'Squeezelite')) {
                    return null;
                  }
                  return (
                    <Row
                      key={client.playerId}
                      as="button"
                      type="button"
                      className={`zone-device-row${item.active ? ' is-active' : ''}`}
                      onClick={() => applySqueezeliteClient(client)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">{meta}</span>}
                      actions={item.active ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {(discoveringSqueezelite ||
                  (!squeezeliteLoaded && squeezeliteDeviceItems.length === 0)) &&
                  Array.from({ length: 3 }).map((_, idx) => (
                    <Row
                      key={`squeezelite-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringSqueezelite ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">Squeezelite player</span>}
                      subtitle={
                        <span className="row__subtle">
                          {discoveringSqueezelite ? 'Discovering…' : 'No players connected'}
                        </span>
                      }
                    />
                  ))}
              </div>
            </div>
          </div>
        )}
        {isSnapcast && (
          <div className="zone-output-discovery">
            <div className="card card--pad-sm zone-output-discovery-panel zone-output-discovery-panel--visible">
              <div className="zone-output-discovery-panel__header">
	                <div className="zone-output-discovery-panel__title-stack">
	                  <p className="zone-output-discovery-panel__title">Connected Snapclients</p>
	                  <p className="zone-output-discovery-panel__copy">Tap a client to map it to this zone.</p>
	                  <p className="zone-output-discovery-panel__meta">
	                    {discoveredSummary(
	                      snapcastLoaded || castLoaded,
	                      discoveringSnapcast || discoveringCast,
	                      (snapcastLoaded ? snapcastDeviceItems.length : 0) + (castLoaded ? castDeviceItems.length : 0),
	                    )}
	                  </p>
	                  <p className="zone-output-discovery-panel__error" aria-live="polite">
	                    {snapcastError || ''}
	                  </p>
	                </div>
                <div className="zone-output-discovery-panel__controls">
                  <label className="zone-output-search">
                    <span className="sr-only">Filter devices</span>
                    <input
                      type="search"
                      placeholder="Filter devices…"
                      value={deviceQuery}
                      onChange={(event) => setDeviceQuery(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => void handleSnapcastDiscovery()}
                    disabled={saving || discoveringSnapcast}
                  >
                    {discoveringSnapcast ? 'Refreshing…' : 'Refresh list'}
                  </button>
                </div>
              </div>
              <div className="zone-device-list list-dividers">
                {snapcastDeviceItems.map((client, index) => {
                  const label = client.clientId || client.id || `client-${index}`;
                  const active = activeSnapcastIds.includes(label);
                  const typeLabel = client.streamId ? `Stream: ${client.streamId}` : 'Snapcast';
                  if (!matchesDeviceQuery(label, client.clientId, client.id, typeLabel, client.streamId, 'Snapcast')) {
                    return null;
                  }
                  return (
                    <Row
                      key={`snapcast-${label}-${index}`}
                      as="button"
                      type="button"
                      className={`zone-device-row${active ? ' is-active' : ''}`}
                      onClick={() => applySnapcastClient(label)}
                      disabled={saving}
                      aria-pressed={active}
                      title={<span className="row__name">{label || 'Unknown client'}</span>}
                      subtitle={<span className="row__subtle">{typeLabel}</span>}
                      actions={active ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {activeSnapcastCastHost &&
                  !castDeviceItems.some(
                    (device) => (device.address || device.host) === activeSnapcastCastHost,
                  ) && (
                    <Row
                      className="zone-device-row is-active zone-device-row--static"
                      title={<span className="row__name">{activeSnapcastCastLabel}</span>}
                      subtitle={<span className="row__subtle">Cast (Snapcast)</span>}
                      actions={<span className="chip chip--sm chip--static is-active">Active</span>}
                    />
                  )}
                {castDeviceItems.map((device) => {
                  const friendly = parseFriendlyName(device.name);
                  const isActive =
                    activeSnapcastCastHost &&
                    (device.address || device.host) === activeSnapcastCastHost;
                  if (
                    !matchesDeviceQuery(
                      friendly.primary,
                      friendly.secondary,
                      device.name,
                      device.address,
                      device.host,
                      'Cast (Snapcast)',
                    )
                  ) {
                    return null;
                  }
                  return (
                    <Row
                      key={`snapcast-cast-${device.id}`}
                      as="button"
                      type="button"
                      className={`zone-device-row${isActive ? ' is-active' : ''}`}
                      onClick={() => applySnapcastCastDevice(device)}
                      disabled={saving}
                      title={<span className="row__name">{friendly.primary}</span>}
                      subtitle={<span className="row__subtle">Cast (Snapcast)</span>}
                      actions={isActive ? <span className="chip chip--sm chip--static is-active">Active</span> : null}
                    />
                  );
                })}
                {(discoveringSnapcast ||
                  (!snapcastLoaded &&
                    snapcastDeviceItems.length === 0 &&
                    castDeviceItems.length === 0 &&
                    !activeSnapcastCastHost)) &&
                  Array.from({ length: 2 }).map((_, idx) => (
                    <Row
                      key={`snapcast-placeholder-${idx}`}
                      className={`zone-device-row zone-device-row--placeholder${discoveringSnapcast ? ' zone-device-row--discovering' : ''}`}
                      title={<span className="row__name">Snapclient</span>}
                      subtitle={
                        <span className="row__subtle">
                          {discoveringSnapcast ? 'Discovering…' : 'No clients connected'}
                        </span>
                      }
                    />
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ZoneSpotifyOffloadSection({
  zone,
  config,
  discovery,
  saving,
  onToggle,
  onDiscover,
  onApply,
}: ZoneSpotifyOffloadProps): JSX.Element {
  const effectiveConfig = config ?? { enabled: true, publishName: zone.name };
  const offloadEnabled = effectiveConfig.offload === true;
  const selectedDeviceId = effectiveConfig.deviceId ?? '';
  const selectedDevice =
    selectedDeviceId && discovery?.devices
      ? discovery.devices.find((device) => device.deviceId === selectedDeviceId)
      : null;

  React.useEffect(() => {
    if (!offloadEnabled || discovery?.loading || (discovery?.devices?.length ?? 0) > 0) return;
    onDiscover();
  }, [offloadEnabled, discovery?.loading, discovery?.devices, onDiscover]);

  return (
    <div className="zone-spotify-offload">
      <div className="zone-spotify-offload__header">
        <div>
          <p className="zone-spotify-offload__title">Hardware player</p>
          <p className="zone-spotify-offload__copy">
            Let a Spotify Connect device handle playback instead of the built-in client.
          </p>
        </div>
        <label className="zone-switch">
          <input
            type="checkbox"
            checked={offloadEnabled}
            disabled={saving}
            onChange={(event) => onToggle(event.target.checked)}
          />
          <span className="zone-switch-slider" />
        </label>
      </div>
      {offloadEnabled && (
        <>
          {discovery?.error && <p className="zone-spotify-error">{discovery.error}</p>}
          {discovery?.devices && discovery.devices.length > 0 && (
            <div className="zone-device-list zone-device-list--spotify">
              {discovery.devices.map((device) => {
                const isSelected = device.deviceId === selectedDeviceId;
                const meta = device.accountLabel
                  ? `${device.accountLabel} · ${device.deviceId ?? device.id ?? 'id'}`
                  : `ID: ${device.deviceId ?? device.id ?? 'n/a'}`;
                return (
                  <Row
                    key={device.deviceId ?? device.id}
                    as="button"
                    type="button"
                    className={`zone-device-row${isSelected ? ' is-active' : ''}`}
                    onClick={() => onApply(device)}
                    disabled={saving}
                    title={<span className="row__name">{device.name ?? device.deviceId ?? 'Device'}</span>}
                    subtitle={<span className="row__subtle">{meta}</span>}
                    actions={isSelected ? <span className="chip chip--sm chip--static is-active">Selected</span> : null}
                  />
                );
              })}
            </div>
          )}
          <div className="zone-spotify-offload__actions">
            <button type="button" className="secondary" onClick={onDiscover} disabled={discovery?.loading || saving}>
              {discovery?.loading ? 'Scanning…' : 'Rescan'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ZonePowerManagerSection({
  zone,
  config,
  powerGroups,
  saving,
  onChange,
  onSavePowerGroups,
  onCancel,
}: ZonePowerManagerProps): JSX.Element {
  const [draft, setDraft] = React.useState<ZonePowerManagerConfig>(() => clonePowerManager(config));
  const [groupDrafts, setGroupDrafts] = React.useState<PowerGroupConfig[]>(() => clonePowerGroups(powerGroups));
  const [editingGroupId, setEditingGroupId] = React.useState<string | null>(null);
  const [method, setMethod] = React.useState<'disabled' | 'gpio' | 'url' | 'udp' | 'crelay'>(() =>
    detectPowerMethod(config),
  );
  const selectedPowerGroup = powerGroups.find((group) => group.id === (draft.powerGroupId ?? '').trim()) ?? null;
  const editingGroup = groupDrafts.find((group) => group.id === editingGroupId) ?? null;

  React.useEffect(() => {
    setDraft(clonePowerManager(config));
    setMethod(detectPowerMethod(config));
  }, [config, zone.id]);

  React.useEffect(() => {
    setGroupDrafts(clonePowerGroups(powerGroups));
  }, [powerGroups]);

  const setBool = (path: string, value: boolean): void => {
    setDraft((prev) => setDraftValue(prev, path, value));
  };
  const setString = (path: string, value: string): void => {
    setDraft((prev) => setDraftValue(prev, path, value));
  };
  const setNumber = (path: string, value: string): void => {
    setDraft((prev) => setDraftValue(prev, path, value));
  };

  const save = async (): Promise<void> => {
    await onChange(normalizePowerManagerForSave(clonePowerManager(draft)));
  };
  const methodDescriptions: Record<'gpio' | 'url' | 'udp' | 'crelay', string> = {
    gpio: 'Toggle a local GPIO line via gpioset using gpiochip + line offset.',
    url: 'Call ON/OFF HTTP endpoints.',
    udp: 'Send ON/OFF payloads to a UDP endpoint.',
    crelay: 'Switch a CRelay channel. Serial is optional when only one board is connected.',
  };
  const setSwitchingMethod = (nextMethod: 'disabled' | 'gpio' | 'url' | 'udp' | 'crelay'): void => {
    setMethod(nextMethod);
    setDraft((prev) => {
      const next = clonePowerManager(prev);
      next.gpio = { ...(next.gpio ?? {}), enabled: false };
      next.url = { ...(next.url ?? {}), enabled: false };
      next.udp = { ...(next.udp ?? {}), enabled: false };
      next.crelay = { ...(next.crelay ?? {}), enabled: false };
      if (nextMethod !== 'disabled') {
        (next as any)[nextMethod] = {
          ...((next as any)[nextMethod] ?? {}),
          enabled: true,
        };
      }
      return next;
    });
  };

  const startNewGroup = (): void => {
    const nextIndex = groupDrafts.length + 1;
    const nextName = `Power group ${nextIndex}`;
    const nextId = buildPowerGroupId(nextName, groupDrafts);
    const nextGroup: PowerGroupConfig = {
      id: nextId,
      name: nextName,
      powerManager: {},
    };
    setGroupDrafts((prev) => [...prev, nextGroup]);
    setDraft((prev) => ({ ...prev, powerGroupId: nextId }));
    setEditingGroupId(nextId);
  };

  const updateEditingGroup = (nextGroup: PowerGroupConfig): void => {
    setGroupDrafts((prev) => prev.map((group) => (group.id === editingGroupId ? nextGroup : group)));
    if ((draft.powerGroupId ?? '').trim() === editingGroupId) {
      setDraft((prev) => ({ ...prev, powerGroupId: nextGroup.id ?? '' }));
      setEditingGroupId(nextGroup.id ?? null);
    }
  };

  const removeEditingGroup = async (): Promise<void> => {
    if (!editingGroupId) return;
    const removedGroupId = editingGroupId;
    const nextGroups = groupDrafts.filter((group) => group.id !== removedGroupId);
    const ok = await onSavePowerGroups(nextGroups);
    if (!ok) {
      return;
    }
    setGroupDrafts(nextGroups);
    if ((draft.powerGroupId ?? '').trim() === removedGroupId) {
      setDraft((prev) => ({ ...prev, powerGroupId: '' }));
    }
    setEditingGroupId(null);
  };

  const saveGroups = async (): Promise<void> => {
    const ok = await onSavePowerGroups(groupDrafts);
    if (ok) {
      const currentGroupId = (draft.powerGroupId ?? '').trim();
      setEditingGroupId(currentGroupId || null);
    }
  };

  return (
    <div className="zone-power-manager">
      <section className="zone-power-panel">
        <div className="zone-power-panel__header">
          <div>
            <p className="zone-power-panel__eyebrow">Shared power</p>
            <p className="zone-power-panel__title">Shared amp / PSU group</p>
            <p className="zone-power-panel__subtitle">Use this only when multiple zones depend on the same power relay or supply.</p>
          </div>
        </div>
        <div className="zone-output-fields zone-power-panel__fields zone-power-panel__fields--shared">
          <label className="zone-output-field">
            <span>Shared power group</span>
            <div className="zone-power-group-row">
              <select
                value={draft.powerGroupId ?? ''}
                onChange={(event) => {
                  setString('powerGroupId', event.target.value);
                  setEditingGroupId(null);
                }}
                disabled={saving}
              >
                <option value="">None</option>
                {powerGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name?.trim() || group.id}
                  </option>
                ))}
              </select>
              <div className="zone-power-group-row__actions">
                <button type="button" className="btn btn--secondary btn--compact" onClick={startNewGroup} disabled={saving}>
                  New
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={() => setEditingGroupId((draft.powerGroupId ?? '').trim() || null)}
                  disabled={saving || !(draft.powerGroupId ?? '').trim()}
                >
                  Edit
                </button>
              </div>
            </div>
          </label>
        </div>
        <p className="zone-power-panel__method-copy">
          Current group: <strong>{selectedPowerGroup?.name?.trim() || selectedPowerGroup?.id || 'None'}</strong>
        </p>
      </section>

      {editingGroup ? (
        <section className="zone-power-panel zone-power-panel--embedded">
          <div className="zone-power-panel__header">
            <div>
              <p className="zone-power-panel__eyebrow">Shared group</p>
              <p className="zone-power-panel__title">Edit shared group</p>
              <p className="zone-power-panel__subtitle">This updates the global group used by linked zones.</p>
            </div>
          </div>
          <PowerGroupEditorCard
            group={editingGroup}
            saving={saving}
            onChange={updateEditingGroup}
            onRemove={() => void removeEditingGroup()}
            onSave={() => void saveGroups()}
          />
        </section>
      ) : null}

      <section className="zone-power-panel zone-power-panel--accent">
        <div className="zone-power-panel__header">
          <div>
            <p className="zone-power-panel__eyebrow">Zone-local power</p>
            <p className="zone-power-panel__title">Local timing & action</p>
            <p className="zone-power-panel__subtitle">Keep zone-specific wake-up timing here, plus any optional local trigger.</p>
          </div>
        </div>
        <div className="zone-output-fields zone-power-panel__fields zone-power-panel__fields--general">
          <label className="zone-output-field">
            <span>Playback pre-delay (ms)</span>
            <input
              type="number"
              min={0}
              value={stringifyNumber(draft.playbackPreDelayMs)}
              onChange={(event) => setNumber('playbackPreDelayMs', event.target.value)}
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>On delay (ms)</span>
            <input
              type="number"
              min={0}
              value={stringifyNumber(draft.onDelayMs)}
              onChange={(event) => setNumber('onDelayMs', event.target.value)}
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Off delay (ms)</span>
            <input
              type="number"
              min={0}
              value={stringifyNumber(draft.offDelayMs)}
              onChange={(event) => setNumber('offDelayMs', event.target.value)}
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Switching method</span>
            <select
              className="zone-power-switching-select"
              value={method}
              onChange={(event) =>
                setSwitchingMethod(
                  event.target.value as 'disabled' | 'gpio' | 'url' | 'udp' | 'crelay',
                )
              }
              disabled={saving}
            >
              <option value="disabled">Disabled</option>
              <option value="gpio">GPIO</option>
              <option value="url">URL</option>
              <option value="udp">UDP</option>
              <option value="crelay">CRelay</option>
            </select>
          </label>
        </div>
        {method !== 'disabled' ? (
          <>
            <p className="zone-power-panel__method-copy">
              {methodDescriptions[method]}
            </p>
            {method === 'gpio' && (
              <div className="zone-output-fields zone-power-panel__fields zone-power-panel__fields--gpio">
                <label className="zone-output-field">
                  <span>Line offset</span>
                  <input
                    type="number"
                    min={0}
                    value={stringifyNumber(draft.gpio?.pin)}
                    onChange={(event) => setNumber('gpio.pin', event.target.value)}
                    disabled={saving}
                    placeholder="22"
                  />
                </label>
                <label className="zone-output-field">
                  <span>Active high</span>
                  <select
                    value={draft.gpio?.activeHigh === false ? 'false' : 'true'}
                    onChange={(event) => setBool('gpio.activeHigh', event.target.value !== 'false')}
                    disabled={saving}
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                </label>
                <label className="zone-output-field">
                  <span>Chip (gpioset)</span>
                  <input
                    type="text"
                    value={draft.gpio?.chip ?? ''}
                    onChange={(event) => setString('gpio.chip', event.target.value)}
                    disabled={saving}
                    placeholder="gpiochip0"
                  />
                </label>
                <p className="zone-power-panel__method-copy">
                  Example on Raspberry Pi 4: GPIO22 usually means chip <code>gpiochip0</code> and line offset{' '}
                  <code>22</code>, not the old sysfs global number.
                </p>
              </div>
            )}

            {method === 'url' && (
              <div className="zone-output-fields zone-power-panel__fields zone-power-panel__fields--url">
                <label className="zone-output-field">
                  <span>On URL</span>
                  <input
                    type="text"
                    value={draft.url?.onUrl ?? ''}
                    onChange={(event) => setString('url.onUrl', event.target.value)}
                    disabled={saving}
                    placeholder="http://device/on"
                  />
                </label>
                <label className="zone-output-field">
                  <span>Off URL</span>
                  <input
                    type="text"
                    value={draft.url?.offUrl ?? ''}
                    onChange={(event) => setString('url.offUrl', event.target.value)}
                    disabled={saving}
                    placeholder="http://device/off"
                  />
                </label>
              </div>
            )}

            {method === 'udp' && (
              <div className="zone-output-fields zone-power-panel__fields zone-power-panel__fields--udp">
                <label className="zone-output-field">
                  <span>Host</span>
                  <input
                    type="text"
                    value={draft.udp?.host ?? ''}
                    onChange={(event) => setString('udp.host', event.target.value)}
                    disabled={saving}
                    placeholder="192.168.1.50"
                  />
                </label>
                <label className="zone-output-field">
                  <span>Port</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={stringifyNumber(draft.udp?.port)}
                    onChange={(event) => setNumber('udp.port', event.target.value)}
                    disabled={saving}
                  />
                </label>
                <label className="zone-output-field">
                  <span>On payload</span>
                  <input
                    type="text"
                    value={draft.udp?.onPayload ?? ''}
                    onChange={(event) => setString('udp.onPayload', event.target.value)}
                    disabled={saving}
                    placeholder="ON"
                  />
                </label>
                <label className="zone-output-field">
                  <span>Off payload</span>
                  <input
                    type="text"
                    value={draft.udp?.offPayload ?? ''}
                    onChange={(event) => setString('udp.offPayload', event.target.value)}
                    disabled={saving}
                    placeholder="OFF"
                  />
                </label>
              </div>
            )}

            {method === 'crelay' && (
              <div className="zone-output-fields zone-power-panel__fields zone-power-panel__fields--crelay">
                <label className="zone-output-field">
                  <span>Serial</span>
                  <input
                    type="text"
                    value={draft.crelay?.serial ?? ''}
                    onChange={(event) => setString('crelay.serial', event.target.value)}
                    disabled={saving}
                    placeholder="optional"
                  />
                </label>
                <label className="zone-output-field">
                  <span>Relay</span>
                  <input
                    type="text"
                    value={draft.crelay?.relay ?? ''}
                    onChange={(event) => setString('crelay.relay', event.target.value)}
                    disabled={saving}
                    placeholder="1"
                  />
                </label>
              </div>
            )}
          </>
        ) : (
          <p className="zone-power-panel__method-copy">
            No local relay configured. This zone can still use a shared power group and playback pre-delay.
          </p>
        )}
        <div className="zone-power-panel__toggle-row">
          <div className="zone-power-panel__toggle-text">
            <p className="zone-power-panel__toggle-title">Reset volume on pause</p>
            <p className="zone-power-panel__toggle-copy">
              Restore the configured default volume immediately when the zone is paused (matches the reference Loxone Audio Server).
            </p>
          </div>
          <label className="zone-switch">
            <input
              type="checkbox"
              checked={draft.resetVolumeOnPause === true}
              onChange={(event) => setBool('resetVolumeOnPause', event.target.checked)}
              disabled={saving}
            />
            <span className="zone-switch-slider" />
          </label>
        </div>
      </section>

      <div className="zone-output-modal__footer">
        <button type="button" className="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={() => void save()} disabled={saving}>
          Save
        </button>
      </div>
    </div>
  );
}

type PowerGroupEditorCardProps = {
  group: PowerGroupConfig;
  saving: boolean;
  onChange: (group: PowerGroupConfig) => void;
  onRemove: () => void;
  onSave: () => void;
};

function PowerGroupEditorCard({
  group,
  saving,
  onChange,
  onRemove,
  onSave,
}: PowerGroupEditorCardProps): JSX.Element {
  const draft = React.useMemo(() => clonePowerGroup(group), [group]);
  const method = detectPowerMethod(group.powerManager ?? null);

  const updateGroup = (patch: Partial<PowerGroupConfig>): void => {
    onChange({
      ...draft,
      ...patch,
    });
  };

  const updatePowerManager = (patch: Partial<ZonePowerManagerConfig>): void => {
    onChange({
      ...draft,
      powerManager: {
        ...(draft.powerManager ?? {}),
        ...patch,
      },
    });
  };

  const setMethod = (nextMethod: 'disabled' | 'gpio' | 'url' | 'udp' | 'crelay'): void => {
    const next = cloneGroupPowerManager(draft.powerManager ?? null);
    next.gpio = { ...(next.gpio ?? {}), enabled: false };
    next.url = { ...(next.url ?? {}), enabled: false };
    next.udp = { ...(next.udp ?? {}), enabled: false };
    next.crelay = { ...(next.crelay ?? {}), enabled: false };
    if (nextMethod !== 'disabled') {
      (next as any)[nextMethod] = {
        ...((next as any)[nextMethod] ?? {}),
        enabled: true,
      };
    }
    updateGroup({ powerManager: next });
  };

  return (
    <div className="zone-power-group-editor">
      <div className="zone-power-group-editor__grid">
        <label className="zone-output-field">
          <span>Name</span>
          <input
            type="text"
            value={draft.name ?? ''}
            onChange={(event) => updateGroup({ name: event.target.value })}
            disabled={saving}
            placeholder="Main PSU"
          />
        </label>
        <label className="zone-output-field">
          <span>Switching method</span>
          <select
            className="zone-power-switching-select"
            value={method}
            onChange={(event) => setMethod(event.target.value as any)}
            disabled={saving}
          >
            <option value="disabled">Disabled</option>
            <option value="gpio">GPIO</option>
            <option value="url">URL</option>
            <option value="udp">UDP</option>
            <option value="crelay">CRelay</option>
          </select>
        </label>
        <label className="zone-output-field">
          <span>Off delay (ms)</span>
          <input
            type="number"
            min={0}
            value={stringifyNumber(draft.powerManager?.offDelayMs)}
            onChange={(event) =>
              updatePowerManager({
                offDelayMs: event.target.value as any,
              })
            }
            disabled={saving}
            placeholder="300000"
          />
        </label>
      </div>

      {method === 'gpio' && (
        <div className="zone-power-group-editor__grid zone-power-group-editor__grid--gpio">
          <label className="zone-output-field">
            <span>Line offset</span>
            <input
              type="number"
              min={0}
              value={stringifyNumber(draft.powerManager?.gpio?.pin)}
              onChange={(event) =>
                updatePowerManager({
                  gpio: {
                    ...(draft.powerManager?.gpio ?? {}),
                    enabled: true,
                    pin: event.target.value as any,
                  },
                })
              }
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Chip</span>
            <input
              type="text"
              value={draft.powerManager?.gpio?.chip ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  gpio: {
                    ...(draft.powerManager?.gpio ?? {}),
                    enabled: true,
                    chip: event.target.value,
                  },
                })
              }
              disabled={saving}
              placeholder="gpiochip0"
            />
          </label>
          <label className="zone-output-field">
            <span>Active high</span>
            <select
              className="zone-power-switching-select"
              value={draft.powerManager?.gpio?.activeHigh === false ? 'false' : 'true'}
              onChange={(event) =>
                updatePowerManager({
                  gpio: {
                    ...(draft.powerManager?.gpio ?? {}),
                    enabled: true,
                    activeHigh: event.target.value !== 'false',
                  },
                })
              }
              disabled={saving}
            >
              <option value="true">true</option>
              <option value="false">false</option>
            </select>
          </label>
        </div>
      )}

      {method === 'url' && (
        <div className="zone-power-group-editor__grid">
          <label className="zone-output-field">
            <span>On URL</span>
            <input
              type="text"
              value={draft.powerManager?.url?.onUrl ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  url: {
                    ...(draft.powerManager?.url ?? {}),
                    enabled: true,
                    onUrl: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Off URL</span>
            <input
              type="text"
              value={draft.powerManager?.url?.offUrl ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  url: {
                    ...(draft.powerManager?.url ?? {}),
                    enabled: true,
                    offUrl: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
        </div>
      )}

      {method === 'udp' && (
        <div className="zone-power-group-editor__grid">
          <label className="zone-output-field">
            <span>Host</span>
            <input
              type="text"
              value={draft.powerManager?.udp?.host ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  udp: {
                    ...(draft.powerManager?.udp ?? {}),
                    enabled: true,
                    host: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Port</span>
            <input
              type="number"
              min={1}
              max={65535}
              value={stringifyNumber(draft.powerManager?.udp?.port)}
              onChange={(event) =>
                updatePowerManager({
                  udp: {
                    ...(draft.powerManager?.udp ?? {}),
                    enabled: true,
                    port: event.target.value as any,
                  },
                })
              }
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>On payload</span>
            <input
              type="text"
              value={draft.powerManager?.udp?.onPayload ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  udp: {
                    ...(draft.powerManager?.udp ?? {}),
                    enabled: true,
                    onPayload: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Off payload</span>
            <input
              type="text"
              value={draft.powerManager?.udp?.offPayload ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  udp: {
                    ...(draft.powerManager?.udp ?? {}),
                    enabled: true,
                    offPayload: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
        </div>
      )}

      {method === 'crelay' && (
        <div className="zone-power-group-editor__grid">
          <label className="zone-output-field">
            <span>Serial</span>
            <input
              type="text"
              value={draft.powerManager?.crelay?.serial ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  crelay: {
                    ...(draft.powerManager?.crelay ?? {}),
                    enabled: true,
                    serial: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
          <label className="zone-output-field">
            <span>Relay</span>
            <input
              type="text"
              value={draft.powerManager?.crelay?.relay ?? ''}
              onChange={(event) =>
                updatePowerManager({
                  crelay: {
                    ...(draft.powerManager?.crelay ?? {}),
                    enabled: true,
                    relay: event.target.value,
                  },
                })
              }
              disabled={saving}
            />
          </label>
        </div>
      )}

      <div className="zone-power-group-editor__actions">
        <button type="button" className="btn btn--danger btn--compact" onClick={onRemove} disabled={saving}>
          Remove group
        </button>
        <button type="button" className="btn btn--primary btn--compact" onClick={onSave} disabled={saving}>
          Save group
        </button>
      </div>
    </div>
  );
}

function clonePowerGroup(group: PowerGroupConfig): PowerGroupConfig {
  return {
    id: group.id ?? '',
    name: group.name ?? '',
    powerManager: cloneGroupPowerManager(group.powerManager ?? null),
  };
}

function clonePowerGroups(groups: PowerGroupConfig[] | null | undefined): PowerGroupConfig[] {
  return Array.isArray(groups) ? groups.map((group) => clonePowerGroup(group)) : [];
}

function cloneGroupPowerManager(config: ZonePowerManagerConfig | null | undefined): ZonePowerManagerConfig {
  return {
    offDelayMs:
      typeof config?.offDelayMs === 'number' && Number.isFinite(config.offDelayMs)
        ? config.offDelayMs
        : typeof config?.offDelayMs === 'string'
          ? config.offDelayMs
          : 300000,
    gpio: { ...(config?.gpio ?? {}) },
    url: { ...(config?.url ?? {}) },
    udp: { ...(config?.udp ?? {}) },
    crelay: { ...(config?.crelay ?? {}) },
  };
}

function normalizePowerGroupsForSave(groups: PowerGroupConfig[]): PowerGroupConfig[] {
  return groups
    .map((group) => {
      const id = typeof group.id === 'string' ? group.id.trim() : '';
      if (!id) return null;
      const normalizedPowerManager = normalizeGroupPowerManagerForSave(group.powerManager ?? null);
      return {
        id,
        name: typeof group.name === 'string' && group.name.trim() ? group.name.trim() : undefined,
        powerManager: normalizedPowerManager,
      } satisfies PowerGroupConfig;
    })
    .filter((group): group is PowerGroupConfig => Boolean(group));
}

function normalizeGroupPowerManagerForSave(
  config: ZonePowerManagerConfig | null | undefined,
): ZonePowerManagerConfig | null {
  if (!config) return null;
  const normalized: ZonePowerManagerConfig = {
    offDelayMs: toOptionalNumber(config.offDelayMs),
  };
  if (config.gpio?.enabled === true) {
    normalized.gpio = {
      enabled: true,
      pin: toOptionalNumber(config.gpio.pin),
      chip: trimOrUndefined(config.gpio.chip),
      activeHigh: config.gpio.activeHigh,
    };
  }
  if (config.url?.enabled === true) {
    normalized.url = {
      enabled: true,
      onUrl: trimOrUndefined(config.url.onUrl),
      offUrl: trimOrUndefined(config.url.offUrl),
    };
  }
  if (config.udp?.enabled === true) {
    normalized.udp = {
      enabled: true,
      host: trimOrUndefined(config.udp.host),
      port: toOptionalNumber(config.udp.port),
      onPayload: trimOrUndefined(config.udp.onPayload),
      offPayload: trimOrUndefined(config.udp.offPayload),
    };
  }
  if (config.crelay?.enabled === true) {
    normalized.crelay = {
      enabled: true,
      serial: trimOrUndefined(config.crelay.serial),
      relay: trimOrUndefined(config.crelay.relay),
    };
  }
  if (!normalized.gpio && !normalized.url && !normalized.udp && !normalized.crelay) {
    return null;
  }
  return normalized;
}

function buildPowerGroupId(name: string, groups: PowerGroupConfig[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'power-group';
  const used = new Set(
    groups
      .map((group) => (typeof group.id === 'string' ? group.id.trim().toLowerCase() : ''))
      .filter(Boolean),
  );
  if (!used.has(base)) {
    return base;
  }
  let suffix = 2;
  while (used.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

function detectPowerMethod(
  config: ZonePowerManagerConfig | null | undefined,
): 'disabled' | 'gpio' | 'url' | 'udp' | 'crelay' {
  if (config?.gpio?.enabled) return 'gpio';
  if (config?.url?.enabled) return 'url';
  if (config?.udp?.enabled) return 'udp';
  if (config?.crelay?.enabled) return 'crelay';
  return 'disabled';
}

function clonePowerManager(config: ZonePowerManagerConfig | null | undefined): ZonePowerManagerConfig {
  const withDefault = (value: unknown, fallback: number): number | string =>
    typeof value === 'number' && Number.isFinite(value)
      ? value
      : typeof value === 'string'
        ? value
        : fallback;
  return {
    powerGroupId: typeof config?.powerGroupId === 'string' ? config.powerGroupId : '',
    playbackPreDelayMs: withDefault(config?.playbackPreDelayMs, 0) as any,
    onDelayMs: withDefault(config?.onDelayMs, 0) as any,
    offDelayMs: withDefault(config?.offDelayMs, 300000) as any,
    resetVolumeOnPause: config?.resetVolumeOnPause === true,
    gpio: { ...(config?.gpio ?? {}) },
    url: { ...(config?.url ?? {}) },
    udp: { ...(config?.udp ?? {}) },
    crelay: { ...(config?.crelay ?? {}) },
  };
}

function setDraftValue(prev: ZonePowerManagerConfig, path: string, raw: string | boolean): ZonePowerManagerConfig {
  const next = clonePowerManager(prev);
  const parts = path.split('.');
  if (parts.length === 1) {
    const key = parts[0] as keyof ZonePowerManagerConfig;
    (next as any)[key] = raw;
    return next;
  }
  const [section, key] = parts;
  const target = { ...((next as any)[section] ?? {}) };
  if (typeof raw === 'string' && (key === 'pin' || key === 'onDelayMs' || key === 'offDelayMs' || key === 'port')) {
    (target as any)[key] = raw;
  } else {
    (target as any)[key] = raw;
  }
  (next as any)[section] = target;
  return next;
}

function stringifyNumber(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'string') {
    return value;
  }
  return '';
}

function normalizePowerManagerForSave(
  config: ZonePowerManagerConfig | null | undefined,
): ZonePowerManagerConfig | null {
  if (!config) {
    return null;
  }
  const normalized: ZonePowerManagerConfig = {
    powerGroupId: trimOrUndefined(config.powerGroupId),
    playbackPreDelayMs: toOptionalNumber(config.playbackPreDelayMs),
    onDelayMs: toOptionalNumber(config.onDelayMs),
    offDelayMs: toOptionalNumber(config.offDelayMs),
    resetVolumeOnPause: config.resetVolumeOnPause === true ? true : undefined,
  };

  const gpio = config.gpio ?? null;
  if (gpio?.enabled === true) {
    normalized.gpio = {
      enabled: true,
      pin: toOptionalNumber(gpio.pin),
      activeHigh: gpio.activeHigh,
      chip: trimOrUndefined(gpio.chip),
    };
  }

  const url = config.url ?? null;
  if (url?.enabled === true) {
    normalized.url = {
      enabled: true,
      onUrl: trimOrUndefined(url.onUrl),
      offUrl: trimOrUndefined(url.offUrl),
      insecure: url.insecure,
      curlPath: trimOrUndefined(url.curlPath),
    };
  }

  const udp = config.udp ?? null;
  if (udp?.enabled === true) {
    normalized.udp = {
      enabled: true,
      host: trimOrUndefined(udp.host),
      port: toOptionalNumber(udp.port),
      onPayload: trimOrUndefined(udp.onPayload),
      offPayload: trimOrUndefined(udp.offPayload),
    };
  }

  const crelay = config.crelay ?? null;
  if (crelay?.enabled === true) {
    normalized.crelay = {
      enabled: true,
      serial: trimOrUndefined(crelay.serial),
      relay: trimOrUndefined(crelay.relay),
      binaryPath: trimOrUndefined(crelay.binaryPath),
    };
  }

  const hasAnyAction = Boolean(normalized.gpio || normalized.url || normalized.udp || normalized.crelay);
  const hasGlobalTiming =
    Boolean(normalized.powerGroupId) ||
    (typeof normalized.playbackPreDelayMs === 'number' && normalized.playbackPreDelayMs > 0) ||
    (typeof normalized.onDelayMs === 'number' && normalized.onDelayMs > 0) ||
    (typeof normalized.offDelayMs === 'number' && normalized.offDelayMs > 0) ||
    normalized.resetVolumeOnPause === true;
  if (!hasAnyAction && !hasGlobalTiming) {
    return null;
  }
  return normalized;
}

function toOptionalNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return undefined;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function trimOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function describePowerManager(
  powerManager: ZonePowerManagerConfig | null | undefined,
  currentPowerState?: 'on' | 'off',
): string {
  const runtimeState = currentPowerState === 'on' ? 'on' : 'off';
  if (!powerManager) {
    return runtimeState;
  }
  const active: string[] = [];
  if (powerManager.gpio?.enabled) active.push('GPIO');
  if (powerManager.url?.enabled) active.push('URL');
  if (powerManager.udp?.enabled) active.push('UDP');
  if (powerManager.crelay?.enabled) active.push('CRelay');
  if (powerManager.powerGroupId?.trim()) active.push(`Group ${powerManager.powerGroupId.trim()}`);
  if (typeof powerManager.playbackPreDelayMs === 'number' && powerManager.playbackPreDelayMs > 0) {
    active.push(`Pre-delay ${Math.round(powerManager.playbackPreDelayMs)}ms`);
  }
  if (active.length < 1) {
    return runtimeState;
  }
  return active.join(' + ');
}


function deriveZoneInputs(zone: Zone): ZoneInputConfig {
  return zone.inputs ? { ...buildDefaultInputs(zone), ...zone.inputs } : buildDefaultInputs(zone);
}

function resolveZoneStateController(zone: Zone): string {
  const raw = typeof zone.state?.controller === 'string' ? zone.state.controller.trim().toLowerCase() : '';
  const normalized = raw.replace(/[\s_-]+/g, '');
  if (normalized === 'beolink') return 'beolink';
  if (normalized === 'sonos') return 'sonos';
  if (normalized === 'musicassistant' || normalized === 'ma') return 'musicassistant';
  return 'internal';
}

function resolveStateControllerBinding(zone: Zone): { selectable: boolean; outputIp: string | null } {
  const primary = getPrimaryTransport(zone);
  // MA state controller binds to the zone's MA output by id, not by IP.
  if ((primary?.id ?? '').toLowerCase() === 'musicassistant') {
    return { selectable: true, outputIp: null };
  }
  const outputIp = extractOutputHostOrIp(primary);
  return {
    selectable: Boolean(outputIp),
    outputIp,
  };
}

function buildNextZoneState(
  previous: ZoneStateConfig | undefined,
  controller: string,
  outputIp: string | null,
): ZoneStateConfig {
  const next: ZoneStateConfig = { ...(previous ?? {}) };
  if (controller === 'musicassistant') {
    next.controller = 'musicassistant';
    delete (next as Record<string, unknown>).ip;
    return next;
  }
  if ((controller === 'beolink' || controller === 'sonos') && outputIp) {
    next.controller = controller;
    delete (next as Record<string, unknown>).ip;
    return next;
  }
  next.controller = 'internal';
  delete (next as Record<string, unknown>).ip;
  return next;
}

function resolveControllerForTransport(
  transport: ZoneTransportConfig | null,
  currentController: string,
  outputIp: string | null,
): string {
  if (!outputIp) return 'internal';
  const id = readStringField(transport as Record<string, unknown>, 'id').toLowerCase();
  if (id === 'sonos') return 'sonos';
  if (currentController === 'sonos') return 'internal';
  return currentController;
}

function extractOutputHostOrIp(transport: ZoneTransportConfig | null): string | null {
  if (!transport) return null;
  const record = transport as Record<string, unknown>;
  const direct =
    pickNonEmptyString(record.host) ??
    pickNonEmptyString(record.ip) ??
    pickNonEmptyString(record.address);
  if (direct) return direct;

  const controlUrl = pickNonEmptyString(record.controlUrl);
  if (!controlUrl) return null;
  try {
    const parsed = new URL(controlUrl);
    return parsed.hostname || null;
  } catch {
    return null;
  }
}

function pickNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildDefaultInputs(zone: Zone): ZoneInputConfig {
  return {
    airplay: {
      enabled: true,
      model: 'generic',
    },
    spotify: {
      enabled: false,
      publishName: zone.name,
      offload: false,
    },
    lineIn: null,
  };
}

function buildInputBadges(
  inputs: ZoneInputConfig,
  spotifyAllowed?: boolean,
  airplayAllowed?: boolean,
): InputBadge[] {
  const badges: InputBadge[] = [
    {
      key: 'airplay',
      label: 'AirPlay',
      enabled: airplayAllowed ? inputs.airplay?.enabled ?? false : false,
      disabled: airplayAllowed === false,
      type: 'airplay',
    },
    {
      key: 'spotify',
      label: 'Spotify Connect',
      enabled: spotifyAllowed ? inputs.spotify?.enabled ?? false : false,
      disabled: spotifyAllowed !== true,
      type: 'spotify',
    },
  ];

  return badges;
}

function getPrimaryTransport(zone: Zone): ZoneTransportConfig | null {
  if (zone.transport) return zone.transport;
  if (Array.isArray(zone.transports) && zone.transports.length > 0) {
    return zone.transports[0] ?? null;
  }
  return null;
}

function zoneHasWebPlayer(zone: Zone): boolean {
  if (!Array.isArray(zone.transports)) return false;
  return zone.transports.some((transport) => {
    const id = (transport?.id || '').toLowerCase();
    const castSendspin = id === 'googlecast' && (transport as any)?.useSendspin;
    const castSnapcast = id === 'googlecast' && (transport as any)?.useSnapcast;
    return (
      id === 'snapcast' ||
      id === 'snapcast-cast' ||
      id === 'sendspin' ||
      id === 'sendspin-cast' ||
      castSendspin ||
      castSnapcast
    );
  });
}

function extractClientIds(config: ZoneTransportConfig | null): string[] {
  if (!config) return [];
  const record = config as Record<string, unknown>;
  const raw = record.clientIds;
  if (typeof raw !== 'string') return [];
  return raw.split(',').map((value) => value.trim()).filter(Boolean);
}

const MA_PROVIDER_LABELS: Record<string, string> = {
  airplay: 'AirPlay',
  sonos: 'Sonos',
  chromecast: 'Chromecast',
  googlecast: 'Chromecast',
  snapcast: 'Snapcast',
  squeezelite: 'Squeezelite',
  slimproto: 'Squeezebox',
  dlna: 'DLNA',
  upnp: 'DLNA',
  bluesound: 'Bluesound',
  heos: 'HEOS',
  builtin_player: 'Built-in player',
  sendspin: 'Sendspin',
  player_group: 'Player group',
};

function formatMaProviderLabel(provider?: string): string {
  if (!provider) return '';
  const key = provider.toLowerCase();
  if (MA_PROVIDER_LABELS[key]) return MA_PROVIDER_LABELS[key];
  return provider
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function maProviderInitial(provider?: string, fallback?: string): string {
  const source = (provider && provider.trim()) || (fallback && fallback.trim()) || '?';
  const cleaned = source.replace(/^[^a-z0-9]+/i, '');
  return (cleaned.charAt(0) || '?').toUpperCase();
}

function describeTransport(config: ZoneTransportConfig | null): string {
  if (!config) return '';
  const record = config as Record<string, unknown>;
  const id = (config.id ?? '').toLowerCase();
  if (id === 'sendspin') {
    const clientId = readStringField(record, 'clientId');
    if (clientId) {
      const base = normalizeOutputName(clientId);
      const sats = extractSatelliteIds(config);
      if (sats.length === 1) return `${base} + ${normalizeOutputName(sats[0]!)}`;
      if (sats.length > 1) return `${base} + ${sats.length} satellites`;
      return base;
    }
  }
  if (id === 'snapcast') {
    const clientIds = readStringField(record, 'clientIds');
    if (clientIds) {
      const first = clientIds.split(',')[0]?.trim();
      if (first) return normalizeOutputName(first);
    }
  }
  if (id === 'squeezelite') {
    const playerName = readStringField(record, 'playerName');
    if (playerName) return normalizeOutputName(playerName);
    const playerId = readStringField(record, 'playerId');
    if (playerId) return normalizeOutputName(playerId);
  }
  if (id === 'dlna') {
    const host = readStringField(record, 'host');
    if (host) return normalizeOutputName(host);
    const controlUrl = readStringField(record, 'controlUrl');
    if (controlUrl) return normalizeOutputName(controlUrl);
  }
  if (id === 'sonos') {
    const host = readStringField(record, 'host');
    if (host) return normalizeOutputName(host);
    const controlUrl = readStringField(record, 'controlUrl');
    if (controlUrl) return normalizeOutputName(controlUrl);
  }
  if (id === 'musicassistant') {
    const playerName = readStringField(record, 'playerName');
    if (playerName) return normalizeOutputName(playerName);
    const playerId = readStringField(record, 'playerId');
    if (playerId) return normalizeOutputName(playerId);
  }
  const name = readStringField(record, 'name');
  if (name) return normalizeOutputName(name);
  const label = readStringField(record, 'label');
  if (label) return normalizeOutputName(label);
  return config.id ?? 'Output';
}

function readStringField(record: Record<string, unknown>, key: string): string | null {
  const raw = record[key];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeOutputName(value: string): string {
  const trimmed = value.trim();
  let normalized = trimmed;
  const prefix = 'sendspin-cli-';
  if (normalized.toLowerCase().startsWith(prefix)) {
    normalized = normalized.slice(prefix.length);
  }
  if (normalized.toLowerCase().endsWith('.localdomain')) {
    normalized = normalized.slice(0, -12);
  }
  return normalized || trimmed;
}

function extractSatelliteIds(config: ZoneTransportConfig | null): string[] {
  if (!config) return [];
  const raw = (config as { satellites?: unknown }).satellites;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === 'string') return entry;
      if (entry && typeof entry === 'object') {
        const id = (entry as { clientId?: unknown }).clientId;
        return typeof id === 'string' ? id : '';
      }
      return '';
    })
    .filter((id): id is string => id.length > 0);
}

function extractTransportFields(config: ZoneTransportConfig | null): Record<string, string> {
  if (!config) return {};
  const record = config as Record<string, unknown>;
  return Object.entries(record).reduce<Record<string, string>>((acc, [key, value]) => {
    if (key === 'id') return acc;
    if (typeof value === 'string') {
      acc[key] = value;
    }
    return acc;
  }, {});
}

function extractDefaultFieldValues(
  transportId: string,
  definitions: Map<string, TransportConfigDefinition>,
): Record<string, string> {
  const definition = definitions.get(transportId);
  if (!definition) return {};
  return definition.fields.reduce<Record<string, string>>((acc, field) => {
    acc[field.id] = '';
    return acc;
  }, {});
}
