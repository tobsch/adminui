import React from 'react';
import './SetupView.css';
import { fetchStatus, StatusResponse } from '../services/statusApi';
import {
  clearServerConfig,
  getConfig,
  importServerConfig,
  reinitializeServer,
  updateAdminUi,
  updateAudioServerIp,
  updateAudioServerMacId,
  updateAuthEnabled,
  updateComponentPackage,
  updateCrossfadeSec,
  updateGroupsConfig,
} from '../services/setupApi';
import { updateContentConfig, updateInputsConfig } from '../services/contentApi';
import { uploadEventSound } from '../services/eventSoundsApi';
import { usePolling } from '../hooks/usePolling';
import { useGlobalAlert } from '../components/GlobalAlert';
import { useConfirm } from '../components/ConfirmDialog';
import InlineState from '../components/InlineState';
import type { RootConfig } from '../types/config';
import { formatDuration, formatTimestamp } from '../utils/format';
import AlertsManager from './alerts/AlertsManager';

type SetupConfig = {
  config: RootConfig;
};

type SetupTabKey = 'config' | 'system' | 'updates';

type TtsDraft = {
  type: 'internal' | 'loxberry-tts';
  host: string;
  mqttPort: string;
  protocol: 'mqtt' | 'mqtts';
  username: string;
  password: string;
  fallbackToInternal: boolean;
};

const COMPONENT_PACKAGES = [
  { name: '@lox-audioserver/node-airplay-sender' },
  { name: '@lox-audioserver/node-libraop' },
  { name: '@lox-audioserver/node-librespot' },
  { name: '@lox-audioserver/node-sendspin' },
  { name: '@lox-audioserver/node-slimproto' },
  { name: '@lox-audioserver/node-snapcast' },
  { name: '@lox-audioserver/node-sonos' },
] as const;

const SETUP_TABS: Array<{ key: SetupTabKey; label: string }> = [
  { key: 'config', label: 'Config' },
  { key: 'system', label: 'Alert engine' },
  { key: 'updates', label: 'Updates' },
];

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buffer);
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return window.btoa(binary);
}

function buildTtsDraft(config: RootConfig | undefined): TtsDraft {
  const tts = config?.content?.tts;
  const provider = tts?.provider;
  if (provider?.type === 'loxberry-tts') {
    return {
      type: 'loxberry-tts',
      host: provider.host ?? '',
      mqttPort: provider.mqttPort ? String(provider.mqttPort) : '1883',
      protocol: provider.protocol === 'mqtts' ? 'mqtts' : 'mqtt',
      username: provider.username ?? '',
      password: provider.password ?? '',
      fallbackToInternal: tts.fallbackToInternal !== false,
    };
  }
  return {
    type: 'internal',
    host: '',
    mqttPort: '1883',
    protocol: 'mqtt',
    username: '',
    password: '',
    fallbackToInternal: true,
  };
}

export default function SetupView(): JSX.Element {
  const [data, setData] = React.useState<SetupConfig | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<StatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = React.useState(true);
  const wizardOpenedRef = React.useRef(false);
  const [restarting, setRestarting] = React.useState(false);
  const [inputsSaving, setInputsSaving] = React.useState(false);
  const [ipInput, setIpInput] = React.useState('');
  const [ipDirty, setIpDirty] = React.useState(false);
  const [ipSaving, setIpSaving] = React.useState(false);
  const [ipModalOpen, setIpModalOpen] = React.useState(false);
  const [macIdInput, setMacIdInput] = React.useState('');
  const [macDirty, setMacDirty] = React.useState(false);
  const [macSaving, setMacSaving] = React.useState(false);
  const [macModalOpen, setMacModalOpen] = React.useState(false);
  const [mixedGroupEnabled, setMixedGroupEnabled] = React.useState(true);
  const [groupsSaving, setGroupsSaving] = React.useState(false);
  const [authSaving, setAuthSaving] = React.useState(false);
  const [latestCoreRelease, setLatestCoreRelease] = React.useState<string | null>(null);
  const [latestCorePrerelease, setLatestCorePrerelease] = React.useState<string | null>(null);
  const [latestUiRelease, setLatestUiRelease] = React.useState<string | null>(null);
  const [componentLatest, setComponentLatest] = React.useState<Record<string, string>>({});
  const [componentDescriptions, setComponentDescriptions] = React.useState<Record<string, string>>({});
  const [updatesChecking, setUpdatesChecking] = React.useState(false);
  const [updatesCheckedAt, setUpdatesCheckedAt] = React.useState<string | null>(null);
  const [adminUiUpdating, setAdminUiUpdating] = React.useState(false);
  const [crossfadeDraft, setCrossfadeDraft] = React.useState('');
  const [crossfadeSaving, setCrossfadeSaving] = React.useState(false);
  const [adminUiUpdatedAt, setAdminUiUpdatedAt] = React.useState<string | null>(null);
  const [adminUiUpdateRelease, setAdminUiUpdateRelease] = React.useState<string | null>(null);
  const [componentUpdatingByName, setComponentUpdatingByName] = React.useState<Record<string, boolean>>({});
  const [setupTab, setSetupTab] = React.useState<SetupTabKey>('config');
  const [eventSoundUploading, setEventSoundUploading] = React.useState(false);
  const [eventSoundFilename, setEventSoundFilename] = React.useState('');
  const [ttsDraft, setTtsDraft] = React.useState<TtsDraft>(() => buildTtsDraft(undefined));
  const [ttsDirty, setTtsDirty] = React.useState(false);
  const [ttsSaving, setTtsSaving] = React.useState(false);
  const eventSoundInputRef = React.useRef<HTMLInputElement | null>(null);
  const { push: pushAlert } = useGlobalAlert();
  const { confirm } = useConfirm();

  const refreshConfig = React.useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const cfg = (await getConfig()) as SetupConfig;
      setData(cfg);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  function normalizeTag(tag: string | null | undefined): string {
    return (tag ?? '').trim().replace(/^v/i, '');
  }

  async function fetchLatestTag(repo: string, signal?: AbortSignal): Promise<string | null> {
    const fetchJson = async (url: string): Promise<unknown> => {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        signal,
      });
      if (!res.ok) {
        throw new Error(`GitHub request failed (${res.status})`);
      }
      return res.json();
    };
    const tryLatestRelease = async (): Promise<string | null> => {
      try {
        const payload = (await fetchJson(
          `https://api.github.com/repos/${repo}/releases/latest`,
        )) as { tag_name?: string };
        return payload.tag_name ?? null;
      } catch (err) {
        return null;
      }
    };
    const tryRecentRelease = async (): Promise<string | null> => {
      try {
        const list = (await fetchJson(
          `https://api.github.com/repos/${repo}/releases?per_page=1`,
        )) as Array<{ tag_name?: string }>;
        return list[0]?.tag_name ?? null;
      } catch (err) {
        return null;
      }
    };
    const tryLatestTag = async (): Promise<string | null> => {
      try {
        const tags = (await fetchJson(
          `https://api.github.com/repos/${repo}/tags?per_page=1`,
        )) as Array<{ name?: string }>;
        return tags[0]?.name ?? null;
      } catch (err) {
        return null;
      }
    };
    return (await tryLatestRelease()) ?? (await tryRecentRelease()) ?? (await tryLatestTag());
  }

  async function fetchLatestPrereleaseTag(repo: string, signal?: AbortSignal): Promise<string | null> {
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return null;
      const releases = (await res.json()) as Array<{ tag_name?: string; prerelease?: boolean; draft?: boolean }>;
      const latestPrerelease = releases.find((release) => release.prerelease && !release.draft);
      return latestPrerelease?.tag_name ?? null;
    } catch {
      return null;
    }
  }

  function normalizeVersion(input: string): { parts: number[]; prerelease: string | null } | null {
    const trimmed = input.trim().replace(/^v/i, '');
    if (!trimmed) return null;
    const [withoutBuild] = trimmed.split('+', 1);
    const [core, pre] = withoutBuild.split('-', 2);
    const parts = (core ?? '').split('.').map((part) => Number.parseInt(part.replace(/\D+.*$/, ''), 10));
    if (parts.some((part) => Number.isNaN(part))) return null;
    while (parts.length < 3) parts.push(0);
    return { parts, prerelease: pre ? pre.trim() : null };
  }

  function comparePrerelease(a: string | null, b: string | null): -1 | 0 | 1 {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;

    const aIds = a.split('.');
    const bIds = b.split('.');
    const max = Math.max(aIds.length, bIds.length);

    for (let i = 0; i < max; i += 1) {
      const ai = aIds[i];
      const bi = bIds[i];
      if (ai === undefined) return -1;
      if (bi === undefined) return 1;
      if (ai === bi) continue;

      const aiIsNum = /^\d+$/.test(ai);
      const biIsNum = /^\d+$/.test(bi);
      if (aiIsNum && biIsNum) {
        const aNum = Number(ai);
        const bNum = Number(bi);
        if (aNum < bNum) return -1;
        if (aNum > bNum) return 1;
        continue;
      }
      if (aiIsNum && !biIsNum) return -1;
      if (!aiIsNum && biIsNum) return 1;
      return ai < bi ? -1 : 1;
    }

    return 0;
  }

  function compareSemver(current: string, latest: string): -1 | 0 | 1 {
    const currentNorm = normalizeVersion(current);
    const latestNorm = normalizeVersion(latest);
    if (!currentNorm || !latestNorm) return 0;
    const length = Math.max(currentNorm.parts.length, latestNorm.parts.length);
    for (let i = 0; i < length; i += 1) {
      const a = currentNorm.parts[i] ?? 0;
      const b = latestNorm.parts[i] ?? 0;
      if (a < b) return -1;
      if (a > b) return 1;
    }
    return comparePrerelease(currentNorm.prerelease, latestNorm.prerelease);
  }


  const checkForUpdates = React.useCallback(async (): Promise<void> => {
    if (updatesChecking) return;
    setUpdatesChecking(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const [coreTag, corePrereleaseTag, uiTag] = await Promise.all([
        fetchLatestTag('lox-audioserver/lox-audioserver', controller.signal),
        fetchLatestPrereleaseTag('lox-audioserver/lox-audioserver', controller.signal),
        fetchLatestTag('lox-audioserver/adminui', controller.signal),
      ]);
      const core = normalizeTag(coreTag);
      const corePrerelease = normalizeTag(corePrereleaseTag);
      const ui = normalizeTag(uiTag);
      setLatestCoreRelease(core || null);
      setLatestCorePrerelease(corePrerelease || null);
      setLatestUiRelease(ui || null);

      await Promise.all(
        COMPONENT_PACKAGES.map(async (pkg) => {
          try {
            const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkg.name)}`, {
              signal: controller.signal,
              cache: 'no-store',
            });
            if (!res.ok) return;
            const data = (await res.json()) as { 'dist-tags'?: { latest?: string }; description?: string };
            const latest = data['dist-tags']?.latest;
            if (latest) {
              setComponentLatest((prev) => ({ ...prev, [pkg.name]: latest }));
            }
            if (data.description) {
              setComponentDescriptions((prev) => ({ ...prev, [pkg.name]: data.description ?? '' }));
            }
          } catch {
            // ignore
          }
        }),
      );

      setUpdatesCheckedAt(new Date().toISOString());
    } catch {
      pushAlert({
        tone: 'warn',
        title: 'Update check skipped',
        message: 'Unable to reach update sources (offline or blocked).',
      });
    } finally {
      window.clearTimeout(timer);
      setUpdatesChecking(false);
    }
  }, [pushAlert, updatesChecking]);

  const pollStatus = React.useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const info = await fetchStatus(signal);
      if (signal?.aborted) return;
      setStatus(info);
    } catch {
      // ignore; setup tab can still show config data
    } finally {
      if (!signal?.aborted) {
        setStatusLoading(false);
      }
    }
  }, []);

  usePolling(pollStatus, { delay: 5000 });

  // Keep polling pairing state until paired (mirrors legacy behaviour).
  const pairingEnabled = Boolean(data) && !data?.config?.system?.audioserver?.paired;
  const pollPairing = React.useCallback(async (signal?: AbortSignal): Promise<number | void> => {
    try {
      const cfg = (await getConfig()) as SetupConfig;
      if (signal?.aborted) return undefined;
      setData(cfg);
      const nowPaired = Boolean(cfg.config?.system?.audioserver?.paired);
      if (!nowPaired) return 5000;
      return undefined;
    } catch {
      return 10000;
    }
  }, []);

  usePolling(pollPairing, { delay: 5000, enabled: pairingEnabled, immediate: false });

  // Sync config when pairing state changes (from status endpoint)
  React.useEffect(() => {
    if (!status) return;
    const statusPaired = Boolean(status.paired);
    const configPaired = Boolean(data?.config?.system?.audioserver?.paired);
    if (statusPaired === configPaired) return;

    let cancelled = false;
    const refresh = async () => {
      try {
        const fresh = (await getConfig()) as SetupConfig;
        if (!cancelled) setData(fresh);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void refresh();
    return () => {
      cancelled = true;
    };
  }, [status, data]);

  const configuredMacId = data?.config?.system?.audioserver?.macId ?? '';
  const configuredIp = data?.config?.system?.audioserver?.ip ?? '';
  const mixedGroupConfigured = data?.config?.groups?.mixedGroupEnabled;

  React.useEffect(() => {
    if (!macDirty) {
      setMacIdInput(configuredMacId);
    }
  }, [configuredMacId, macDirty]);

  React.useEffect(() => {
    if (!ipDirty) {
      setIpInput(configuredIp);
    }
  }, [configuredIp, ipDirty]);

  React.useEffect(() => {
    if (typeof mixedGroupConfigured === 'boolean') {
      setMixedGroupEnabled(mixedGroupConfigured);
    }
  }, [mixedGroupConfigured]);

  React.useEffect(() => {
    if (!ttsDirty) {
      setTtsDraft(buildTtsDraft(data?.config));
    }
  }, [data?.config, ttsDirty]);

  const isPaired = Boolean(status?.paired);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (statusLoading) return;
    if (!isPaired && !wizardOpenedRef.current) {
      wizardOpenedRef.current = true;
      window.dispatchEvent(new Event('lox:open-api-wizard'));
    }
  }, [isPaired, statusLoading]);

  const globalCrossfadeSec = data?.config?.system?.audioserver?.crossfadeSec;

  React.useEffect(() => {
    setCrossfadeDraft(
      globalCrossfadeSec != null && globalCrossfadeSec > 0 ? String(globalCrossfadeSec) : '',
    );
  }, [globalCrossfadeSec]);

  if (loading) {
    return (
      <div className="setup-layout">
        <div className="setup-shell panel setup-shell--placeholder">
          <InlineState kind="loading" title="Loading configuration" message="Fetching current AudioServer configuration…" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="setup-layout">
        <div className="setup-shell panel setup-shell--placeholder">
          <InlineState
            kind="error"
            title="Configuration unavailable"
            message={error}
            action={{ label: 'Connection wizard', onClick: () => window.dispatchEvent(new Event('lox:open-api-wizard')) }}
            secondaryAction={{ label: 'Retry', onClick: () => void refreshConfig() }}
          />
        </div>
      </div>
    );
  }

  const cfg: RootConfig = data?.config ?? {};
  const system = cfg.system ?? {};
  const miniserver = system.miniserver ?? {};
  const audioserver = system.audioserver ?? {};
  const miniserverIp = miniserver.ip ?? '—';
  const miniserverSerial = miniserver.serial ?? '—';
  const audioServerIp = audioserver.ip ?? '—';
  const lastUpdatedRaw =
    typeof cfg.updatedAt === 'string'
      ? cfg.updatedAt
      : typeof status?.timestamp === 'string'
        ? status.timestamp
        : null;
  const lastUpdated = formatTimestamp(lastUpdatedRaw);
  const configCrc =
    cfg.crc32 ??
    cfg.rawAudioConfig?.crc32 ??
    null;

  const zonesCount = typeof status?.zones === 'number'
    ? status.zones
    : Array.isArray(cfg.zones)
      ? cfg.zones.length
      : 0;
  const contentConfig = cfg.content ?? {};
  const inputsConfig = cfg.inputs ?? {};
  const authEnabled = audioserver.authEnabled !== false;
  const airplayEnabled = Boolean(inputsConfig.airplay?.enabled ?? false);
  const spotifyEnabled = Boolean(inputsConfig.spotify?.enabled ?? false);
  const bluetoothEnabled = Boolean(inputsConfig.bluetooth?.enabled ?? false);
  const lineInCount = Array.isArray(inputsConfig.lineIn?.inputs) ? inputsConfig.lineIn.inputs.length : 0;
  const spotifyAccountsCount = Array.isArray(contentConfig.spotify?.accounts) ? contentConfig.spotify.accounts.length : 0;
  const spotifyBridgesCount = Array.isArray(contentConfig.spotify?.bridges) ? contentConfig.spotify.bridges.length : 0;
  const radioConfigured = contentConfig.radio?.tuneInUsername ? 1 : 0;
  const libraryEnabled = contentConfig.library?.enabled ? 1 : 0;
  const contentCount = lineInCount + spotifyAccountsCount + spotifyBridgesCount + radioConfigured + libraryEnabled;
  const versionLabel = status?.version ?? status?.apiVersion ?? '—';
  const uptimeLabel = formatDuration(status?.uptime);
  const macIdTrimmed = macIdInput.trim();
  const macIdChanged = macIdTrimmed !== configuredMacId.trim();
  const macIdValid = macIdTrimmed.length > 0 && /^[0-9a-fA-F]{12}$/.test(macIdTrimmed);
  const ipTrimmed = ipInput.trim();
  const ipChanged = ipTrimmed !== configuredIp.trim();
  const ipValid = ipTrimmed.length > 0 && !/\s/.test(ipTrimmed);
  const isContainerized = status?.containerized !== false;
  const runtimeLabel = isContainerized ? 'Docker' : 'Standalone (git)';
  const coreUpdateHint = isContainerized
    ? 'Upgrade by pulling the latest Docker image.'
    : 'Upgrade by pulling latest code (git) and restarting the service.';
  const componentUpdateHint = isContainerized
    ? 'Component updates ship with the Docker image.'
    : 'Component updates come from your local install; update code and restart.';
  const coreComparison =
    latestCoreRelease && versionLabel !== '—' ? compareSemver(versionLabel, latestCoreRelease) : null;
  const coreIsPrerelease = typeof versionLabel === 'string' && versionLabel.includes('-');
  const corePrereleaseComparison =
    coreIsPrerelease && latestCorePrerelease && versionLabel !== '—'
      ? compareSemver(versionLabel, latestCorePrerelease)
      : null;
  const coreOutdated = coreComparison === -1 || corePrereleaseComparison === -1;
  const uiOutdated =
    latestUiRelease && compareSemver(__APP_VERSION__, latestUiRelease) === -1;
  const componentOutdated = COMPONENT_PACKAGES.some((pkg) => {
    const current = status?.packages?.[pkg.name]?.installed;
    const latest = componentLatest[pkg.name];
    return current && latest ? compareSemver(current, latest) === -1 : false;
  });
  const hasUpdates = Boolean(coreOutdated || uiOutdated || componentOutdated);
  const updatesCheckedLabel = updatesCheckedAt ? formatTimestamp(updatesCheckedAt) ?? updatesCheckedAt : 'Not checked yet';
  const adminUiUpdatedLabel = adminUiUpdatedAt ? formatTimestamp(adminUiUpdatedAt) ?? adminUiUpdatedAt : null;
  const updatesSummaryTone = !updatesCheckedAt ? 'neutral' : hasUpdates ? 'warn' : 'ok';
  const updatesSummaryLabel = !updatesCheckedAt ? 'Not checked' : hasUpdates ? 'Updates available' : 'Up to date';
  const ttsMqttPort = Number(ttsDraft.mqttPort);
  const ttsLoxBerryValid =
    ttsDraft.type === 'internal' ||
    (ttsDraft.host.trim().length > 0 &&
      Number.isInteger(ttsMqttPort) &&
      ttsMqttPort > 0 &&
      ttsMqttPort <= 65535);
  const ttsCurrentProvider = contentConfig.tts?.provider?.type === 'loxberry-tts' ? 'LoxBerry TTS' : 'Internal';
  const showTtsValidation = ttsDirty && !ttsLoxBerryValid;

  const componentRows = COMPONENT_PACKAGES.map((pkg) => {
    const latest = componentLatest[pkg.name] ?? null;
    const pkgInfo = status?.packages?.[pkg.name];
    const installed = pkgInfo?.installed ?? null;
    const declared = pkgInfo?.declared ?? null;
    const isOutdated = installed && latest ? compareSemver(installed, latest) === -1 : false;
    return { name: pkg.name, latest, installed, declared, isOutdated };
  })
    .sort((a, b) => {
      if (a.isOutdated === b.isOutdated) return a.name.localeCompare(b.name);
      return a.isOutdated ? -1 : 1;
    });
  const componentsOutdatedCount = componentRows.filter((row) => row.isOutdated).length;
  const componentsInstalledCount = componentRows.filter((row) => row.installed).length;

  const coreCurrentTag = versionLabel !== '—' ? normalizeTag(versionLabel) : '';
  const coreLatestPrereleaseTag = latestCorePrerelease ? normalizeTag(latestCorePrerelease) : '';
  const coreMatchesLatestPrerelease = Boolean(
    coreIsPrerelease &&
    coreCurrentTag &&
    coreLatestPrereleaseTag &&
    coreCurrentTag === coreLatestPrereleaseTag,
  );
  const coreTone =
    !latestCoreRelease
      ? 'neutral'
      : coreOutdated
        ? 'warn'
        : coreMatchesLatestPrerelease
        ? 'ok'
        : coreComparison === 1
          ? 'neutral'
          : 'ok';
  const coreLabel =
    !latestCoreRelease
      ? 'Unknown'
      : coreOutdated
        ? 'Outdated'
        : coreMatchesLatestPrerelease
        ? 'Up to date'
        : coreComparison === 1
          ? coreIsPrerelease
            ? 'Pre-release'
            : 'Ahead'
          : 'Up to date';
  const uiTone = !latestUiRelease ? 'neutral' : uiOutdated ? 'warn' : 'ok';
  const uiLabel = !latestUiRelease ? 'Unknown' : uiOutdated ? 'Outdated' : 'Up to date';
  const componentsTone =
    componentsInstalledCount === 0 ? 'neutral' : componentsOutdatedCount > 0 ? 'warn' : 'ok';
  const componentsLabel =
    componentsInstalledCount === 0 ? 'Unknown' : componentsOutdatedCount > 0 ? 'Outdated' : 'Up to date';

  const coreBadgeTitle =
    coreComparison === 1 && coreIsPrerelease
      ? 'You are running a pre-release build. "Latest" refers to the latest stable GitHub release.'
      : undefined;

  async function handleAdminUiUpdate(): Promise<void> {
    if (adminUiUpdating) return;

    const releaseTag = latestUiRelease ? `v${latestUiRelease}` : undefined;
    const ok = await confirm({
      title: 'Update Admin UI?',
      message:
        `This downloads and replaces the Admin UI files on the AudioServer${releaseTag ? ` (${releaseTag})` : ''}. ` +
        'You will need to reload this page afterwards.',
      confirmLabel: adminUiUpdatedAt ? 'Update again' : 'Update',
      cancelLabel: 'Cancel',
    });
    if (!ok) return;

    setAdminUiUpdating(true);
    setAdminUiUpdatedAt(null);
    setAdminUiUpdateRelease(null);
    try {
      const result = await updateAdminUi(releaseTag);
      setAdminUiUpdatedAt(result.updatedAt ?? new Date().toISOString());
      setAdminUiUpdateRelease(result.release ?? releaseTag ?? 'latest');
      pushAlert({
        tone: 'success',
        title: 'Admin UI updated',
        message: 'Reload the page to load the new version.',
      });
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Failed to update Admin UI',
      });
    } finally {
      setAdminUiUpdating(false);
    }
  }

  function handleAdminUiReload(): void {
    const url = new URL(window.location.href);
    url.searchParams.set('r', String(Date.now()));
    window.location.href = url.toString();
  }

  async function handleComponentUpdate(name: string, latest: string | null): Promise<void> {
    if (!latest || componentUpdatingByName[name]) return;

    const ok = await confirm({
      title: 'Update component?',
      message: `Update ${name} to v${latest}? This runs npm install on the AudioServer.`,
      confirmLabel: 'Update',
      cancelLabel: 'Cancel',
    });
    if (!ok) return;

    setComponentUpdatingByName((prev) => ({ ...prev, [name]: true }));
    try {
      const result = await updateComponentPackage(name, latest);
      await pollStatus();
      setComponentLatest((prev) => ({ ...prev, [name]: result.installed ?? latest }));
      pushAlert({
        tone: 'success',
        title: 'Component updated',
        message: `${name} is now ${result.installed ? `v${result.installed}` : 'updated'}. Restart services if needed.`,
      });
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Component update failed',
        message: err instanceof Error ? err.message : `Failed to update ${name}`,
      });
    } finally {
      setComponentUpdatingByName((prev) => ({ ...prev, [name]: false }));
    }
  }

  async function handleEventSoundFileUpload(file: File | null): Promise<void> {
    if (!file || eventSoundUploading) {
      return;
    }
    setEventSoundFilename(file.name);
    setEventSoundUploading(true);
    try {
      const base64 = await fileToBase64(file);
      await uploadEventSound(file.name, base64);
      setEventSoundFilename('');
      pushAlert({
        tone: 'success',
        title: 'Upload complete',
        message: `Event sound uploaded to Event_Sounds/${file.name}.`,
      });
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'Upload failed',
        message: err instanceof Error ? err.message : 'Failed to upload event sound',
      });
    } finally {
      setEventSoundUploading(false);
    }
  }

  async function handleTtsSave(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (ttsSaving || !ttsLoxBerryValid) {
      return;
    }
    setTtsSaving(true);
    try {
      await updateContentConfig({
        tts:
          ttsDraft.type === 'internal'
            ? {
                provider: { type: 'internal' },
                fallbackToInternal: true,
              }
            : {
                provider: {
                  type: 'loxberry-tts',
                  enabled: true,
                  host: ttsDraft.host.trim(),
                  mqttPort: ttsMqttPort,
                  protocol: ttsDraft.protocol,
                  username: ttsDraft.username.trim() || undefined,
                  password: ttsDraft.password || undefined,
                },
                fallbackToInternal: ttsDraft.fallbackToInternal,
              },
      });
      const fresh = (await getConfig()) as SetupConfig;
      setData(fresh);
      setTtsDirty(false);
      pushAlert({
        tone: 'success',
        title: 'TTS settings saved',
        message: 'Alert engine configuration updated.',
      });
    } catch (err) {
      pushAlert({
        tone: 'error',
        title: 'TTS settings failed',
        message: err instanceof Error ? err.message : 'Failed to save TTS settings',
      });
    } finally {
      setTtsSaving(false);
    }
  }

  const updatesCard = (
    <article className="setup-card card card--hover">
      <header>
        <div>
          <h3>Updates</h3>
          <p>Installed vs latest versions for core services. External checks are opt-in.</p>
        </div>
        <div className="setup-update-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => void checkForUpdates()}
            disabled={updatesChecking}
            title="Checks GitHub and npm for latest versions (optional)."
          >
            {updatesChecking ? 'Checking…' : 'Check for updates'}
          </button>
        </div>
      </header>
      <div className="setup-update-summary">
        <span className={`setup-badge setup-badge--${updatesSummaryTone}`}>{updatesSummaryLabel}</span>
        <span className="setup-update-checked">Last check: {updatesCheckedLabel}</span>
      </div>

      <div className="setup-updates-grid">
        <article className="setup-update-card card card--pad-sm card--hover">
          <header className="setup-update-card__header">
            <div>
              <h4>Server core</h4>
              <p>Base AudioServer version.</p>
            </div>
            <span className={`setup-badge setup-badge--${coreTone}`} title={coreBadgeTitle}>
              {coreLabel}
            </span>
          </header>
          <div className="setup-update-kv">
            <div className="setup-update-kvrow">
              <span className="setup-update-kvlabel">Current</span>
              <span className="setup-update-kvvalue">{versionLabel !== '—' ? `v${versionLabel}` : '—'}</span>
            </div>
            <div className="setup-update-kvrow">
              <span className="setup-update-kvlabel">Latest stable</span>
              <span className="setup-update-kvvalue">
                {latestCoreRelease ? (
                  <a
                    className="setup-update-link"
                    href={`https://github.com/lox-audioserver/lox-audioserver/releases/tag/v${latestCoreRelease}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    v{latestCoreRelease}
                  </a>
                ) : (
                  <a
                    className="setup-update-link setup-update-link--muted"
                    href="https://github.com/lox-audioserver/lox-audioserver/releases"
                    target="_blank"
                    rel="noreferrer"
                    title="Check for updates to fetch the latest version tag."
                  >
                    View releases
                  </a>
                )}
              </span>
            </div>
            {versionLabel === '—' || coreIsPrerelease || coreCurrentTag !== coreLatestPrereleaseTag ? (
              <div className="setup-update-kvrow">
                <span className="setup-update-kvlabel">Latest pre-release</span>
                <span className="setup-update-kvvalue">
                  {latestCorePrerelease ? (
                    <a
                      className="setup-update-link"
                      href={`https://github.com/lox-audioserver/lox-audioserver/releases/tag/v${latestCorePrerelease}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      v{latestCorePrerelease}
                    </a>
                  ) : (
                    <a
                      className="setup-update-link setup-update-link--muted"
                      href="https://github.com/lox-audioserver/lox-audioserver/releases"
                      target="_blank"
                      rel="noreferrer"
                      title="Check for updates to fetch the latest pre-release tag."
                    >
                      View releases
                    </a>
                  )}
                </span>
              </div>
            ) : null}
          </div>
          <div className="setup-update-card__footer">
            {coreOutdated ? (
              <p className="setup-update-note">{coreUpdateHint}</p>
            ) : coreMatchesLatestPrerelease ? (
              <p className="setup-update-note">Running the latest pre-release build.</p>
            ) : coreComparison === 1 ? (
              <p className="setup-update-note">
                Newer than the latest stable release{coreIsPrerelease ? ' (pre-release).' : '.'}
              </p>
            ) : null}
          </div>
        </article>

        <article className="setup-update-card card card--pad-sm card--hover">
          <header className="setup-update-card__header">
            <div>
              <h4>Admin UI</h4>
              <p>Web interface served from the AudioServer.</p>
            </div>
            <span className={`setup-badge setup-badge--${uiTone}`}>{uiLabel}</span>
          </header>
          <div className="setup-update-kv">
            <div className="setup-update-kvrow">
              <span className="setup-update-kvlabel">Current</span>
              <span className="setup-update-kvvalue">v{__APP_VERSION__}</span>
            </div>
            <div className="setup-update-kvrow">
              <span className="setup-update-kvlabel">Latest</span>
              <span className="setup-update-kvvalue">
                {latestUiRelease ? (
                  <a
                    className="setup-update-link"
                    href={`https://github.com/lox-audioserver/adminui/releases/tag/v${latestUiRelease}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    v{latestUiRelease}
                  </a>
                ) : (
                  <a
                    className="setup-update-link setup-update-link--muted"
                    href="https://github.com/lox-audioserver/adminui/releases"
                    target="_blank"
                    rel="noreferrer"
                    title="Check for updates to fetch the latest version tag."
                  >
                    View releases
                  </a>
                )}
              </span>
            </div>
          </div>
          <div className="setup-update-card__footer">
            {adminUiUpdatedAt ? (
              <div className="setup-update-actionstack">
                <button type="button" className="setup-update-button" onClick={handleAdminUiReload}>
                  Reload
                </button>
                <span className="setup-update-note">
                  Updated {adminUiUpdatedLabel}
                  {adminUiUpdateRelease ? ` (${adminUiUpdateRelease})` : null}
                </span>
              </div>
            ) : uiOutdated ? (
              <button
                type="button"
                className="setup-update-button"
                disabled={adminUiUpdating}
                onClick={() => void handleAdminUiUpdate()}
                title="Downloads and replaces the Admin UI files on the AudioServer."
              >
                {adminUiUpdating ? 'Updating…' : 'Update'}
              </button>
            ) : null}
          </div>
        </article>

        <article className="setup-update-card card card--pad-sm card--hover">
          <header className="setup-update-card__header">
            <div>
              <h4>Components</h4>
              <p>Native node add-ons shipped with the AudioServer.</p>
            </div>
            <span className={`setup-badge setup-badge--${componentsTone}`}>{componentsLabel}</span>
          </header>
          <div className="setup-update-kv">
            <div className="setup-update-kvrow">
              <span className="setup-update-kvlabel">Installed</span>
              <span className="setup-update-kvvalue">
                {componentsInstalledCount > 0 ? `${componentsInstalledCount}/${componentRows.length}` : '—'}
              </span>
            </div>
            <div className="setup-update-kvrow">
              <span className="setup-update-kvlabel">Outdated</span>
              <span className="setup-update-kvvalue">{componentsOutdatedCount}</span>
            </div>
          </div>

          <details className="setup-update-details" open={componentsOutdatedCount > 0}>
            <summary className="setup-update-details__summary">
              {componentsInstalledCount === 0 ? 'Show details (server did not report installed versions)' : 'Show details'}
            </summary>
            <div className="setup-update-table setup-update-table--compact" role="table" aria-label="Component updates">
              <div className="setup-update-row setup-update-row--header" role="row">
                <span role="columnheader">Component</span>
                <span role="columnheader">Installed</span>
                <span role="columnheader">Latest</span>
                <span role="columnheader">Update</span>
              </div>
              {componentRows.map((row) => (
                <div className="setup-update-row" role="row" key={row.name}>
                  <span role="cell" className="setup-update-cell">
                    <span className="setup-update-name">{row.name}</span>
                    {componentDescriptions[row.name] ? (
                      <span className="setup-update-desc">{componentDescriptions[row.name]}</span>
                    ) : null}
                  </span>
                  <span role="cell">
                    <span className="setup-update-value">{row.installed ? `v${row.installed}` : '—'}</span>
                    {row.declared ? <span className="setup-update-sub">declared {row.declared}</span> : null}
                  </span>
                  <span role="cell">
                    {row.latest ? (
                      <a
                        className={`setup-update-link${row.isOutdated ? ' is-outdated' : ''}`}
                        href={`https://www.npmjs.com/package/${encodeURIComponent(row.name)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        v{row.latest}
                        {row.isOutdated ? <span className="setup-update-flag">Outdated</span> : null}
                      </a>
                    ) : (
                      '—'
                    )}
                  </span>
                  <span role="cell">
                    {row.isOutdated ? (
                      <button
                        type="button"
                        className="setup-update-button"
                        disabled={Boolean(componentUpdatingByName[row.name])}
                        onClick={() => void handleComponentUpdate(row.name, row.latest)}
                        title={
                          row.latest
                            ? `Update ${row.name} to v${row.latest}`
                            : 'Run check for updates to fetch latest package version.'
                        }
                      >
                        {componentUpdatingByName[row.name] ? 'Updating…' : 'Update'}
                      </button>
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
              ))}
            </div>
          </details>

          <div className="setup-update-card__footer">
            <p className="setup-update-note">{componentUpdateHint}</p>
          </div>
        </article>
      </div>

    </article>
  );

  return (
    <div className="setup-layout">
      <section className="setup-shell panel">
            <header className="setup-header">
              <div>
                <p className="page-hero__eyebrow">AudioServer setup</p>
                <h1 className="page-hero__title">Setup</h1>
                <p className="page-hero__subtitle">
                  {isPaired
                    ? 'Paired and ready — manage zones, inputs, and content from the tabs above.'
                    : 'Follow these steps to get paired and start using the AudioServer.'}
                </p>
                <div className="setup-meta-row">
                  <div className="setup-meta-item">
                    <span className="setup-meta-label">Runtime</span>
                    <span className="setup-meta-value">{runtimeLabel}</span>
                  </div>
                  <div className="setup-meta-item">
                    <span className="setup-meta-label">Last config update</span>
                    <span className="setup-meta-value">{lastUpdated ?? 'Not available'}</span>
                  </div>
                  <div className="setup-meta-item">
                    <span className="setup-meta-label">Config CRC</span>
                    <span className="setup-meta-value">{configCrc ?? 'Not available'}</span>
                  </div>
                </div>
              </div>
          <div className="setup-metrics setup-metrics--hero">
            <div className="setup-metric">
              <p className="setup-metric__label">AudioServer IP</p>
              <button
                type="button"
                className="setup-metric__value setup-metric__link"
                onClick={() => {
                  setIpModalOpen(true);
                  setIpInput(configuredIp);
                  setIpDirty(false);
                }}
              >
                {audioServerIp}
              </button>
              <p className="setup-metric__hint">Reported by Miniserver</p>
            </div>
            <div className="setup-metric">
              <p className="setup-metric__label">AudioServer serial</p>
              <button
                type="button"
                className="setup-metric__value setup-metric__link"
                onClick={() => {
                  setMacModalOpen(true);
                  setMacIdInput(configuredMacId);
                  setMacDirty(false);
                }}
              >
                {configuredMacId || '—'}
              </button>
              <p className="setup-metric__hint">Click to override</p>
            </div>
            <div className="setup-metric">
              <p className="setup-metric__label">Miniserver IP</p>
              <p className="setup-metric__value">{miniserverIp}</p>
              <p className="setup-metric__hint">Detected during pairing</p>
            </div>
            <div className="setup-metric">
              <p className="setup-metric__label">Miniserver serial</p>
              <p className="setup-metric__value">{miniserverSerial}</p>
              <p className="setup-metric__hint">Synced from project</p>
            </div>
          </div>
        </header>

        <div className="setup-filter-bar">
          <div className="setup-filter-actions" role="tablist" aria-label="Setup sections">
            {SETUP_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`chip chip--filter${setupTab === tab.key ? ' is-active' : ''}`}
                onClick={() => setSetupTab(tab.key)}
                role="tab"
                aria-selected={setupTab === tab.key}
              >
                {tab.label}
                {tab.key === 'updates' && hasUpdates ? (
                  <span className="setup-filter-badge" aria-hidden="true" />
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {setupTab === 'config' ? (
          <div className="setup-grid">
            <div className="setup-column">
              <article className="setup-card card card--hover">
                <header>
                  <h3>AudioServer config</h3>
                </header>
                <div className="setup-config-grid">
                  <div className="setup-subsection">
                    <div className="setup-subsection__header">
                      <h4>Crossfade</h4>
                      <p>Fade between songs for all zones. Leave empty or 0 to disable.</p>
                    </div>
                    <div className="setup-crossfade-row">
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={1}
                        placeholder="0"
                        value={crossfadeDraft}
                        disabled={crossfadeSaving}
                        onChange={(e) => setCrossfadeDraft(e.target.value)}
                        onBlur={async () => {
                          const parsed = crossfadeDraft === '' ? 0 : Number(crossfadeDraft);
                          const next =
                            Number.isFinite(parsed) && parsed > 0
                              ? Math.min(30, Math.round(parsed))
                              : undefined;
                          const current = globalCrossfadeSec ?? 0;
                          if ((next ?? 0) === current) return;
                          setCrossfadeSaving(true);
                          try {
                            await updateCrossfadeSec(next);
                            const fresh = (await getConfig()) as SetupConfig;
                            setData(fresh);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : String(err));
                          } finally {
                            setCrossfadeSaving(false);
                          }
                        }}
                      />
                      <span className="setup-crossfade-unit">s</span>
                    </div>
                  </div>
                  <div className="setup-subsection">
                    <div className="setup-subsection__header">
                      <h4>Authentication</h4>
                      <p>Require login to access the admin interface. Only applies when the AudioServer is paired.</p>
                    </div>
                    <div className="setup-toggle-list">
                      <label className="setup-toggle">
                        <span className="setup-toggle__label">Require password</span>
                        <input
                          type="checkbox"
                          checked={authEnabled}
                          disabled={authSaving}
                          onChange={async () => {
                            setAuthSaving(true);
                            try {
                              await updateAuthEnabled(!authEnabled);
                              const fresh = (await getConfig()) as SetupConfig;
                              setData(fresh);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setAuthSaving(false);
                            }
                          }}
                        />
                        <span className="setup-toggle__control" aria-hidden="true" />
                      </label>
                    </div>
                  </div>
                  <div className="setup-subsection">
                    <div className="setup-subsection__header">
                      <h4>Global input config</h4>
                      <p>Enable or disable built-in inputs for all zones.</p>
                    </div>
                    <div className="setup-toggle-list">
                      <label className="setup-toggle">
                        <span className="setup-toggle__label">AirPlay</span>
                        <input
                          type="checkbox"
                          checked={airplayEnabled}
                          disabled={inputsSaving}
                          onChange={async () => {
                            setInputsSaving(true);
                            try {
                              await updateInputsConfig({ airplay: { enabled: !airplayEnabled } });
                              const fresh = (await getConfig()) as SetupConfig;
                              setData(fresh);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setInputsSaving(false);
                            }
                          }}
                        />
                        <span className="setup-toggle__control" aria-hidden="true" />
                      </label>
                      <label className="setup-toggle">
                        <span className="setup-toggle__label">Spotify Connect</span>
                        <input
                          type="checkbox"
                          checked={spotifyEnabled}
                          disabled={inputsSaving}
                          onChange={async () => {
                            setInputsSaving(true);
                            try {
                              await updateInputsConfig({ spotify: { enabled: !spotifyEnabled } });
                              const fresh = (await getConfig()) as SetupConfig;
                              setData(fresh);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setInputsSaving(false);
                            }
                          }}
                        />
                        <span className="setup-toggle__control" aria-hidden="true" />
                      </label>
                      <label className="setup-toggle setup-toggle--disabled">
                        <span className="setup-toggle__label">Bluetooth</span>
                        <input type="checkbox" checked={false} disabled />
                        <span className="setup-toggle__control" aria-hidden="true" />
                      </label>
                    </div>
                  </div>
                  <div className="setup-subsection">
                    <div className="setup-subsection__header">
                      <h4>Groups</h4>
                      <p>
                        By default, members that do not match the master output protocol are dropped to keep sync.
                        Mixed Groups allows different protocols, but zones then play independently (no synced playback).
                        Even with Mixed Groups enabled, groups still prefer protocol-based sync where possible.
                      </p>
                    </div>
                    <div className="setup-toggle-list">
                      <label className="setup-toggle">
                        <span className="setup-toggle__label">Allow Mixed Groups</span>
                        <input
                          type="checkbox"
                          checked={mixedGroupEnabled}
                          disabled={groupsSaving}
                          onChange={async (event) => {
                            const next = event.target.checked;
                            setMixedGroupEnabled(next);
                            setGroupsSaving(true);
                            try {
                              await updateGroupsConfig({ mixedGroupEnabled: next });
                              const fresh = (await getConfig()) as SetupConfig;
                              setData(fresh);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setGroupsSaving(false);
                            }
                          }}
                        />
                        <span className="setup-toggle__control" aria-hidden="true" />
                      </label>
                    </div>
                  </div>
                </div>
                <div className="setup-subsection setup-subsection--full">
                  <div className="setup-subsection__header">
                    <h4>Config tools</h4>
                    <p>Export, import, or reset the AudioServer configuration.</p>
                  </div>
                  <div className="setup-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={async () => {
                        try {
                          const fresh = (await getConfig()) as SetupConfig;
                          const payload = fresh.config ?? {};
                          const json = JSON.stringify(payload, null, 2);
                          const blob = new Blob([json], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const link = document.createElement('a');
                          link.href = url;
                          link.download = 'lox-audioserver-config.json';
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                          URL.revokeObjectURL(url);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Clear configuration?',
                          message: 'This will reset the configuration to defaults. Continue?',
                          confirmLabel: 'Clear',
                          cancelLabel: 'Cancel',
                          tone: 'danger',
                        });
                        if (!ok) return;
                        try {
                          await clearServerConfig();
                          const fresh = (await getConfig()) as SetupConfig;
                          setData(fresh);
                        } catch (err) {
                          setError(String(err));
                        }
                      }}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={async () => {
                        try {
                          const input = document.createElement('input');
                          input.type = 'file';
                          input.accept = 'application/json,.json';
                          input.onchange = async () => {
                            const file = input.files && input.files[0];
                            if (!file) return;
                            try {
                              const text = await file.text();
                              const json = JSON.parse(text);
                              await importServerConfig(json);
                              const fresh = (await getConfig()) as SetupConfig;
                              setData(fresh);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : String(err));
                            }
                          };
                          input.click();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      Import
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={restarting}
                      onClick={async () => {
                        setRestarting(true);
                        try {
                          await reinitializeServer();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : String(err));
                        } finally {
                          setRestarting(false);
                        }
                      }}
                    >
                      {restarting ? 'Reinitializing…' : 'Reinitialize services'}
                    </button>
                  </div>
                </div>
              </article>
            </div>
          </div>
        ) : setupTab === 'system' ? (
          <div className="setup-grid">
            <div className="setup-column">
              <article className="setup-card card card--hover">
                <header>
                  <div>
                    <h3>Alert engine</h3>
                    <p>Text-to-speech and the built-in alert sound files used by the AudioServer.</p>
                  </div>
                </header>
                <div className="setup-system-grid">
                  <div className="setup-system-panel setup-system-panel--compact setup-system-panel--tts card card--pad-sm">
                    <div className="setup-system-header setup-tts-header">
                      <div>
                        <h4>Text-to-speech</h4>
                        <p>Provider for spoken alerts and announcements.</p>
                      </div>
                      <span className="setup-tts-current">{ttsCurrentProvider}</span>
                    </div>
                    <form className="setup-form setup-tts-form" onSubmit={(event) => void handleTtsSave(event)}>
                      <div className="setup-tts-provider-grid" role="radiogroup" aria-label="TTS provider">
                        <button
                          type="button"
                          className={`setup-tts-provider${ttsDraft.type === 'internal' ? ' is-active' : ''}`}
                          aria-pressed={ttsDraft.type === 'internal'}
                          disabled={ttsSaving}
                          onClick={() => {
                            setTtsDraft((prev) => ({ ...prev, type: 'internal' }));
                            setTtsDirty(true);
                          }}
                        >
                          <span className="setup-tts-provider__title">Internal</span>
                          <span className="setup-tts-provider__meta">Built-in Google TTS</span>
                        </button>
                        <button
                          type="button"
                          className={`setup-tts-provider${ttsDraft.type === 'loxberry-tts' ? ' is-active' : ''}`}
                          aria-pressed={ttsDraft.type === 'loxberry-tts'}
                          disabled={ttsSaving}
                          onClick={() => {
                            setTtsDraft((prev) => ({ ...prev, type: 'loxberry-tts' }));
                            setTtsDirty(true);
                          }}
                        >
                          <span className="setup-tts-provider__title">LoxBerry TTS</span>
                          <span className="setup-tts-provider__meta">External MQTT service</span>
                        </button>
                      </div>
                      {ttsDraft.type === 'loxberry-tts' ? (
                        <div className="setup-tts-connection">
                          <div className="setup-tts-section-title">
                            <span>Connection</span>
                          </div>
                          <div className="setup-tts-grid">
                            <div className="form-control setup-tts-field setup-tts-field--wide">
                              <label htmlFor="setup-tts-host">LoxBerry host</label>
                              <input
                                id="setup-tts-host"
                                value={ttsDraft.host}
                                placeholder="loxberry.local"
                                disabled={ttsSaving}
                                onChange={(event) => {
                                  setTtsDraft((prev) => ({ ...prev, host: event.target.value }));
                                  setTtsDirty(true);
                                }}
                              />
                            </div>
                            <div className="form-control setup-tts-field">
                              <label htmlFor="setup-tts-mqtt-port">MQTT port</label>
                              <input
                                id="setup-tts-mqtt-port"
                                type="number"
                                min={1}
                                max={65535}
                                value={ttsDraft.mqttPort}
                                disabled={ttsSaving}
                                onChange={(event) => {
                                  setTtsDraft((prev) => ({ ...prev, mqttPort: event.target.value }));
                                  setTtsDirty(true);
                                }}
                              />
                            </div>
                            <div className="form-control setup-tts-field">
                              <label htmlFor="setup-tts-protocol">MQTT protocol</label>
                              <select
                                id="setup-tts-protocol"
                                className="setup-input-select"
                                value={ttsDraft.protocol}
                                disabled={ttsSaving}
                                onChange={(event) => {
                                  const protocol = event.target.value === 'mqtts' ? 'mqtts' : 'mqtt';
                                  setTtsDraft((prev) => ({ ...prev, protocol }));
                                  setTtsDirty(true);
                                }}
                              >
                                <option value="mqtt">MQTT</option>
                                <option value="mqtts">MQTTS</option>
                              </select>
                            </div>
                          </div>
                          <details className="setup-tts-advanced">
                            <summary>MQTT credentials</summary>
                            <div className="setup-tts-grid setup-tts-grid--credentials">
                              <div className="form-control setup-tts-field">
                                <label htmlFor="setup-tts-username">Username</label>
                                <input
                                  id="setup-tts-username"
                                  value={ttsDraft.username}
                                  placeholder="Optional"
                                  disabled={ttsSaving}
                                  onChange={(event) => {
                                    setTtsDraft((prev) => ({ ...prev, username: event.target.value }));
                                    setTtsDirty(true);
                                  }}
                                />
                              </div>
                              <div className="form-control setup-tts-field">
                                <label htmlFor="setup-tts-password">Password</label>
                                <input
                                  id="setup-tts-password"
                                  type="password"
                                  value={ttsDraft.password}
                                  placeholder="Optional"
                                  disabled={ttsSaving}
                                  onChange={(event) => {
                                    setTtsDraft((prev) => ({ ...prev, password: event.target.value }));
                                    setTtsDirty(true);
                                  }}
                                />
                              </div>
                            </div>
                          </details>
                          <label className="setup-tts-fallback">
                            <span>
                              <strong>Fallback to internal</strong>
                              <small>Use internal TTS when LoxBerry is unavailable.</small>
                            </span>
                            <input
                              type="checkbox"
                              checked={ttsDraft.fallbackToInternal}
                              disabled={ttsSaving}
                              onChange={(event) => {
                                setTtsDraft((prev) => ({ ...prev, fallbackToInternal: event.target.checked }));
                                setTtsDirty(true);
                              }}
                            />
                            <span className="setup-toggle__control" aria-hidden="true" />
                          </label>
                        </div>
                      ) : null}
                      {showTtsValidation ? <p className="setup-tts-error">Enter a host and a valid MQTT port.</p> : null}
                      <div className="setup-actions setup-tts-actions">
                        <button type="submit" className="primary" disabled={ttsSaving || !ttsDirty || !ttsLoxBerryValid}>
                          {ttsSaving ? 'Saving…' : 'Save TTS'}
                        </button>
                        <span className={`form-status ${ttsDirty ? 'is-dirty' : 'is-saved'}`}>
                          {ttsSaving ? 'Saving' : ttsDirty ? 'Unsaved changes' : 'Saved'}
                        </span>
                        <button
                          type="button"
                          className="secondary"
                          disabled={ttsSaving || !ttsDirty}
                          onClick={() => {
                            setTtsDraft(buildTtsDraft(data?.config));
                            setTtsDirty(false);
                          }}
                        >
                          Reset
                        </button>
                      </div>
                    </form>
                  </div>
                  <div className="setup-system-panel setup-system-panel--event-sounds card card--pad-sm">
                    <div className="setup-system-header">
                      <h4>Event_Sounds upload</h4>
                      <p>Upload custom audio files used by the playeventfile command.</p>
                    </div>
                    <div className="setup-form">
                      <div className="form-control">
                        <label htmlFor="setup-event-sound-upload">Audio file</label>
                        <input
                          id="setup-event-sound-upload"
                          ref={eventSoundInputRef}
                          type="file"
                          accept=".mp3,.wav,.ogg,.m4a,.aac,.flac,audio/*"
                          disabled={eventSoundUploading}
                          className="setup-event-upload__input"
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            void handleEventSoundFileUpload(file);
                            event.target.value = '';
                          }}
                        />
                        <div className="setup-event-upload">
                          <button
                            type="button"
                            className="secondary"
                            disabled={eventSoundUploading}
                            onClick={() => eventSoundInputRef.current?.click()}
                          >
                            {eventSoundUploading ? 'Uploading…' : 'Choose file'}
                          </button>
                          <span className="setup-event-upload__filename">
                            {eventSoundFilename || 'No file selected'}
                          </span>
                        </div>
                        <p className="setup-card__hint">
                          Stored in <code>public/alerts/Event_Sounds</code> and playable via
                          <code> audio/grouped/playeventfile/&lt;zone~vol&gt;/Event_Sounds/&lt;file&gt; </code>.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="setup-system-panel setup-system-panel--wide card card--pad-sm">
                    <AlertsManager />
                  </div>
                </div>
              </article>
            </div>
          </div>
        ) : (
          <div className="setup-grid">
            <div className="setup-column">{updatesCard}</div>
          </div>
        )}
      </section>
      {macModalOpen && (
        <div
          className="setup-modal-backdrop"
          onClick={() => setMacModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="macid-modal-title"
        >
          <div
            className="setup-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="setup-modal-header">
              <div>
                <p className="page-hero__eyebrow">AudioServer</p>
                <h3 id="macid-modal-title">Override macId</h3>
                <p className="setup-card__hint">Provide a 12-character MAC (hex, no separators).</p>
                <p className="setup-modal-warning">
                  Only change this if you know what you are doing. Under normal circumstances these values
                  do not need to be adjusted.
                </p>
              </div>
            </div>
            <form
              className="setup-form"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!macIdTrimmed) {
                  setMacIdInput(configuredMacId);
                  setMacDirty(false);
                  setMacModalOpen(false);
                  return;
                }
                setMacSaving(true);
                try {
                  await updateAudioServerMacId(macIdTrimmed);
                  const fresh = (await getConfig()) as SetupConfig;
                  setData(fresh);
                  setMacDirty(false);
                  setMacModalOpen(false);
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setMacSaving(false);
                }
              }}
            >
              <div className="form-control">
                <label htmlFor="macid-input">Serial / macId</label>
                <input
                  id="macid-input"
                  value={macIdInput}
                  placeholder="Auto-detected"
                  onChange={(event) => {
                    setMacIdInput(event.target.value);
                    setMacDirty(true);
                  }}
                />
                {macIdTrimmed.length === 0 ? (
                  <p className="form-help">Leave empty to keep the auto-detected value.</p>
                ) : macIdValid ? (
                  <p className="form-help">Looks good.</p>
                ) : (
                  <p className="form-error">Enter exactly 12 hex characters (0-9, A-F) with no separators.</p>
                )}
              </div>
              <div className="setup-actions">
                <button
                  type="submit"
                  className="primary"
                  disabled={macSaving || !macIdChanged || !macIdValid}
                >
                  {macSaving ? 'Saving…' : 'Save'}
                </button>
                <span className={`form-status ${macIdChanged ? 'is-dirty' : 'is-saved'}`}>
                  {macSaving ? 'Saving' : macIdChanged ? 'Unsaved changes' : 'Saved'}
                </span>
                <button
                  type="button"
                  className="secondary"
                  disabled={macSaving}
                  onClick={() => {
                    setMacIdInput(configuredMacId);
                    setMacDirty(false);
                    setMacModalOpen(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {ipModalOpen && (
        <div
          className="setup-modal-backdrop"
          onClick={() => setIpModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="ip-modal-title"
        >
          <div
            className="setup-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="setup-modal-header">
              <div>
                <p className="page-hero__eyebrow">AudioServer</p>
                <h3 id="ip-modal-title">Override IP</h3>
                <p className="setup-card__hint">Provide the IP used for pairing and status.</p>
                <p className="setup-modal-warning">
                  Only change this if you know what you are doing. Under normal circumstances these values
                  do not need to be adjusted.
                </p>
              </div>
            </div>
            <form
              className="setup-form"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!ipTrimmed) {
                  setIpInput(configuredIp);
                  setIpDirty(false);
                  setIpModalOpen(false);
                  return;
                }
                setIpSaving(true);
                try {
                  await updateAudioServerIp(ipTrimmed);
                  const fresh = (await getConfig()) as SetupConfig;
                  setData(fresh);
                  setIpDirty(false);
                  setIpModalOpen(false);
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setIpSaving(false);
                }
              }}
            >
              <div className="form-control">
                <label htmlFor="ip-input">AudioServer IP</label>
                <input
                  id="ip-input"
                  value={ipInput}
                  placeholder="Auto-detected"
                  onChange={(event) => {
                    setIpInput(event.target.value);
                    setIpDirty(true);
                  }}
                />
                {ipTrimmed.length === 0 ? (
                  <p className="form-help">Leave empty to keep the auto-detected value.</p>
                ) : ipValid ? (
                  <p className="form-help">Looks good.</p>
                ) : (
                  <p className="form-error">Enter a valid value without spaces.</p>
                )}
              </div>
              <div className="setup-actions">
                <button
                  type="submit"
                  className="primary"
                  disabled={ipSaving || !ipChanged || !ipValid}
                >
                  {ipSaving ? 'Saving…' : 'Save'}
                </button>
                <span className={`form-status ${ipChanged ? 'is-dirty' : 'is-saved'}`}>
                  {ipSaving ? 'Saving' : ipChanged ? 'Unsaved changes' : 'Saved'}
                </span>
                <button
                  type="button"
                  className="secondary"
                  disabled={ipSaving}
                  onClick={() => {
                    setIpInput(configuredIp);
                    setIpDirty(false);
                    setIpModalOpen(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
