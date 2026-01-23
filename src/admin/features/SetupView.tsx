import React from 'react';
import './SetupView.css';
import { fetchStatus, StatusResponse } from '../services/statusApi';
import { clearServerConfig, getConfig, importServerConfig, reinitializeServer, updateAudioServerIp, updateAudioServerMacId } from '../services/setupApi';
import { usePolling } from '../hooks/usePolling';
import type { RootConfig } from '../types/config';
import { formatDuration, formatTimestamp } from '../utils/format';

type SetupConfig = {
  config: RootConfig;
};

export default function SetupView(): JSX.Element {
  const [data, setData] = React.useState<SetupConfig | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<StatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = React.useState(true);
  const [restarting, setRestarting] = React.useState(false);
  const [ipInput, setIpInput] = React.useState('');
  const [ipDirty, setIpDirty] = React.useState(false);
  const [ipSaving, setIpSaving] = React.useState(false);
  const [ipModalOpen, setIpModalOpen] = React.useState(false);
  const [macIdInput, setMacIdInput] = React.useState('');
  const [macDirty, setMacDirty] = React.useState(false);
  const [macSaving, setMacSaving] = React.useState(false);
  const [macModalOpen, setMacModalOpen] = React.useState(false);

  React.useEffect(() => {
    getConfig()
      .then((cfg) => setData(cfg as SetupConfig))
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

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

  if (loading) {
    return (
      <div className="setup-layout">
        <div className="setup-shell setup-shell--placeholder">
          <p className="setup-loading">Loading configuration…</p>
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="setup-layout">
        <div className="setup-shell setup-shell--placeholder">
          <p className="setup-error">{error}</p>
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
  const audioServerSerial = audioserver.macId ?? status?.serial ?? '—';
  const audioServerIp = audioserver.ip ?? '—';
  const lastUpdatedRaw = cfg.updatedAt ?? status?.timestamp ?? null;
  const lastUpdated = formatTimestamp(lastUpdatedRaw);
  const configCrc =
    cfg.crc32 ??
    cfg.rawAudioConfig?.crc32 ??
    null;

  const isPaired = Boolean(status?.paired);
  const zonesCount = typeof status?.zones === 'number'
    ? status.zones
    : Array.isArray(cfg.zones)
      ? cfg.zones.length
      : 0;
  const contentConfig = cfg.content ?? {};
  const inputsConfig = cfg.inputs ?? {};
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
  const macIdValid = macIdTrimmed.length > 0;
  const ipTrimmed = ipInput.trim();
  const ipChanged = ipTrimmed !== configuredIp.trim();
  const ipValid = ipTrimmed.length > 0;

  return (
    <div className="setup-layout">
      <section className="setup-shell">
            <header className="setup-header">
              <div>
                <p className="page-hero__eyebrow">AudioServer setup</p>
                <h1 className="page-hero__title">Setup</h1>
                <p className="page-hero__subtitle">
                  {isPaired
                    ? 'Paired and ready — review the checklist to confirm zones and content are mapped.'
                    : 'Follow these steps to get paired and start using the AudioServer.'}
                </p>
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

        <div className="setup-grid">
          <div className="setup-column">
            <article className="setup-card">
              <header>
                <div>
                  <h3>Last config update</h3>
                  <p>Most recent config payload pushed by the Miniserver.</p>
                </div>
                <div className="setup-pill">
                  <span className="pill-label">Pairing state</span>
                  {statusLoading ? (
                    <span className="pill pill-warn">Loading…</span>
                  ) : (
                    <span className={`pill ${isPaired ? 'pill-success' : 'pill-warn'}`}>
                      {isPaired ? 'Paired' : 'Awaiting pairing'}
                    </span>
                  )}
                </div>
              </header>
              <div className="setup-detail">
                <span className="setup-detail__label">Updated</span>
                <span className="setup-detail__value">{lastUpdated ?? 'Not available'}</span>
              </div>
              <div className="setup-detail">
                <span className="setup-detail__label">Config CRC</span>
                <span className="setup-detail__value">{configCrc ?? 'Not available'}</span>
              </div>
              {/* Additional status is already summarized in the hero */}
            </article>

            <article className="setup-card">
              <header>
                <h3>AudioServer config</h3>
              </header>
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
                    const ok = window.confirm?.(
                      'This will reset the configuration to defaults. Continue?',
                    );
                    if (ok === false) return;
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
            </article>

          </div>

          <article className="setup-card pairing">
            {isPaired ? (
              <div className="paired-tiles">
                <div className="paired-tile">
                  <h3>Paired and ready</h3>
                  <p>Your AudioServer is paired. Use the tabs above to configure zones and content.</p>
                </div>
              </div>
            ) : (
              <>
                <header>
                  <h3>Pairing setup</h3>
                  <p>
                    The Miniserver will initiate pairing automatically after rebooting with your updated project.
                  </p>
                </header>
                <ol className="pairing-steps">
                  <RequiredStep
                    title="Add an Audio Server in Loxone Config"
                    description={
                      <>
                        Use this AudioServer serial: {audioServerSerial}.
                      </>
                    }
                  />
                  <RequiredStep
                    title="Configure audio zones"
                    description="Drop the AudioServer outputs into your project. You start with two stereo outputs but can split them for more zones."
                  />
                  <RequiredStep
                    title="Deploy changes"
                    description="Save changes and let the Miniserver reboot. Pairing starts automatically once it boots with the updated project."
                  />
                </ol>
                <footer className="setup-footer">
                </footer>
              </>
            )}
          </article>
        </div>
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
              <button
                type="button"
                className="setup-modal-close"
                onClick={() => setMacModalOpen(false)}
                aria-label="Close macId override"
              >
                ✕
              </button>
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
              </div>
              <div className="setup-actions">
                <button
                  type="submit"
                  className="primary"
                  disabled={macSaving || !macIdChanged || !macIdValid}
                >
                  {macSaving ? 'Saving…' : 'Save'}
                </button>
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
              <button
                type="button"
                className="setup-modal-close"
                onClick={() => setIpModalOpen(false)}
                aria-label="Close IP override"
              >
                ✕
              </button>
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
              </div>
              <div className="setup-actions">
                <button
                  type="submit"
                  className="primary"
                  disabled={ipSaving || !ipChanged || !ipValid}
                >
                  {ipSaving ? 'Saving…' : 'Save'}
                </button>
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

function RequiredStep({
  title,
  description,
}: {
  title: string;
  description: React.ReactNode;
}): JSX.Element {
  return (
    <li className="pairing-step-required">
      <span className="pairing-step-indicator" aria-hidden="true" />
      <div className="pairing-step-content">
        <div className="pairing-step-heading">
          <strong>{title}</strong>
          <span className="pairing-step-status required">Required</span>
        </div>
        <span className="pairing-step-description">{description}</span>
      </div>
    </li>
  );
}
