import React from 'react';
import './ApiBaseModal.css';
import type { StatusResponse } from '../types/api';
import { formatApiBaseForInput } from '../config/apiConfig';
import Modal from './Modal';

type ApiBaseModalProps = {
  open: boolean;
  value: string;
  error: string | null;
  saving: boolean;
  status: StatusResponse | null;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onContinue: () => void;
};

export default function ApiBaseModal({
  open,
  value,
  error,
  saving,
  status,
  onChange,
  onSubmit,
  onContinue,
}: ApiBaseModalProps): JSX.Element | null {
  if (!open) return null;
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const primaryRef = React.useRef<HTMLButtonElement | null>(null);
  const needsConnection = !status;
  const isAwaitingPairing = status?.paired === false;
  const isPaired = status?.paired === true;
  const zonesCount = typeof status?.zones === 'number' ? status.zones : null;
  const zonesLabel = zonesCount === null ? '—' : `${zonesCount}`;
  const serialLabel = status?.serial ?? '—';
  const storedBase = typeof window !== 'undefined' ? window.localStorage.getItem('lox.admin.apiBase') ?? '' : '';
  const hostLabel = value || formatApiBaseForInput(storedBase) || '—';

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!needsConnection) onContinue();
      }}
      backdropClassName="api-modal-backdrop"
      dialogClassName="api-modal"
      ariaLabelledBy="api-modal-title"
      closeOnBackdrop={!needsConnection}
      closeOnEscape={!needsConnection}
      bodyClasses={['modal-open', 'modal-open--wizard']}
      initialFocusRef={needsConnection ? inputRef : primaryRef}
    >
      <div className="api-modal__header">
        <div>
          <p className="api-modal__eyebrow">Setup wizard</p>
          <h3 id="api-modal-title">{needsConnection ? 'AudioServer connection' : 'Awaiting Miniserver config'}</h3>
          <p className="api-modal__hint">
            {needsConnection
              ? 'Enter the AudioServer IP or hostname.'
              : 'Waiting for the Miniserver to push an audio configuration.'}
          </p>
          {needsConnection ? (
            <p className="api-modal__hint api-modal__hint-secondary">
              Use the IP/host: <strong>{hostLabel}</strong>.
            </p>
          ) : null}
        </div>
        {!needsConnection ? (
          <button type="button" className="api-modal__close" onClick={onContinue} aria-label="Close wizard">
            ×
          </button>
        ) : null}
      </div>
      {needsConnection ? (
        <div className="api-modal__connect">
          <div className="api-modal__body">
            <label htmlFor="api-base-input">AudioServer IP/host</label>
            <input
              id="api-base-input"
              ref={inputRef}
              value={value}
              placeholder="192.168.1.209 or audioserver.local"
              onChange={(event) => onChange(event.target.value)}
            />
            {error && <p className="api-modal__error">{error}</p>}
          </div>
          <div className="api-modal__actions">
            <button type="button" className="primary" onClick={onSubmit} disabled={saving}>
              {saving ? 'Checking…' : 'Connect'}
            </button>
          </div>
        </div>
      ) : isAwaitingPairing ? (
        <div className="api-modal__pairing-layout">
          <div className="api-modal__waiting">
            <span className="api-modal__waiting-indicator" aria-hidden="true" />
            <div>
              <p className="api-modal__waiting-title">Awaiting Miniserver config</p>
              <p className="api-modal__waiting-text">
                The AudioServer is online. Pairing will continue as soon as the Miniserver deploys the project.
              </p>
            </div>
          </div>
          <div className="api-modal__steps">
            <p className="api-modal__steps-title">Pairing steps</p>
            <ol className="api-modal__steps-list">
              <li>
                Add AudioServer in Loxone Config.
                <span className="api-modal__steps-meta">
                  Serial: <strong>{serialLabel}</strong> · IP/host: <strong>{hostLabel}</strong>
                </span>
              </li>
              <li>
                Split your stereo outputs to get all 4 outputs. Drag the outputs into your project. This creates a
                corresponding player block and results in 4 audio zones. Add stereo extensions later if you need more.
              </li>
              <li>Deploy changes and reboot the Miniserver to start pairing.</li>
            </ol>
          </div>
        </div>
      ) : isPaired ? (
        <div className={`api-modal__paired${zonesCount === 0 ? ' api-modal__paired--needs-zones' : ''}`}>
          <div className="api-modal__paired-status">
            <span className="api-modal__paired-indicator" aria-hidden="true" />
            <div>
              <p className="api-modal__paired-title">Paired and ready</p>
              <p className="api-modal__paired-text">
                {zonesCount === 0
                  ? 'No audio zones detected yet. Drag the outputs into your project to create zones.'
                  : 'The AudioServer is paired. You can now configure zones and content.'}
              </p>
            </div>
          </div>
          <div className="api-modal__paired-metrics">
            <div className={`api-modal__metric${zonesCount === 0 ? ' api-modal__metric--warn' : ''}`}>
              <span className="api-modal__metric-label">Zones found</span>
              <span className="api-modal__metric-value">{zonesLabel}</span>
              {zonesCount === 0 ? <span className="api-modal__metric-note">Drag outputs to create zones</span> : null}
            </div>
          </div>
          <div className="api-modal__actions api-modal__actions--paired">
            <button ref={primaryRef} type="button" className="primary" onClick={onContinue}>
              Continue
            </button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
