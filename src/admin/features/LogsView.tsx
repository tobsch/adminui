import React from 'react';
import { fetchLogs, openLogsStream, updateLogLevel } from '../services/logsApi';
import './LogsView.css';
import InlineState from '../components/InlineState';
import SearchInput from '../components/SearchInput';

type LogLevel = 'none' | 'error' | 'warn' | 'info' | 'debug' | 'spam';

interface LogsState {
  content: string;
  updatedAt: string | null;
  size: number;
  limit: number;
  truncated: boolean;
  missing: boolean;
  loading: boolean;
  error: string | null;
  streamError: string | null;
  streaming: boolean;
  autoScroll: boolean;
  consoleLevel: LogLevel;
}

const LOG_VIEW_LIMIT = 250_000;
const LOG_LEVELS: LogLevel[] = ['none', 'error', 'warn', 'info', 'debug', 'spam'];

function normalizeLogContent(raw: string): string {
  if (!raw) return '';
  return String(raw).replace(/\r\n/g, '\n');
}

function trimLogContent(content: string, limit: number): string {
  if (!limit || content.length <= limit) return content;
  return content.slice(content.length - limit);
}

type LogTone = 'error' | 'warn' | 'info' | 'debug' | 'trace';

function classifyLogLine(line: string): LogTone | null {
  if (!line) return null;
  const value = line.toLowerCase();
  if (/\b(error|fatal|err)\b/.test(value)) return 'error';
  if (/\b(warn|warning)\b/.test(value)) return 'warn';
  if (/\b(info|notice)\b/.test(value)) return 'info';
  if (/\b(debug)\b/.test(value)) return 'debug';
  if (/\b(trace)\b/.test(value)) return 'trace';
  return null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightMatches(text: string, regex: RegExp): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  regex.lastIndex = 0;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    const value = match[0] ?? '';
    if (start > last) nodes.push(text.slice(last, start));
    if (value) nodes.push(<mark key={`${start}-${value}`} className="log-mark">{value}</mark>);
    last = start + value.length;
    if (value.length === 0) {
      // Avoid infinite loops on weird regex edge cases.
      regex.lastIndex += 1;
    }
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export default function LogsView(): JSX.Element {
  const [state, setState] = React.useState<LogsState>({
    content: '',
    updatedAt: null,
    size: 0,
    limit: LOG_VIEW_LIMIT,
    truncated: false,
    missing: false,
    loading: false,
    error: null,
    streamError: null,
    streaming: false,
    autoScroll: true,
    consoleLevel: 'info',
  });
  const [filterText, setFilterText] = React.useState('');
  const [wrapLines, setWrapLines] = React.useState(true);

  const viewerRef = React.useRef<HTMLDivElement | null>(null);
  const streamRef = React.useRef<EventSource | null>(null);

  React.useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const apply = (): void => {
      const hero = document.querySelector('header.hero') as HTMLElement | null;
      const tabs = document.querySelector('.tabs') as HTMLElement | null;
      const offset = (hero?.offsetHeight ?? 0) + (tabs?.offsetHeight ?? 0);
      document.documentElement.style.setProperty('--sticky-offset', `${offset}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, []);

  const loadLogs = React.useCallback(async (signal?: AbortSignal): Promise<void> => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await fetchLogs(signal);
      if (signal?.aborted) return;
      const limit = typeof data.limit === 'number' && data.limit > 0 ? data.limit : LOG_VIEW_LIMIT;
      const missing = Boolean(data.missing);
      let content = '';
      let truncated = false;
      if (!missing && typeof data.log === 'string') {
        const normalized = normalizeLogContent(data.log);
        content = trimLogContent(normalized, limit);
        truncated = content.length < normalized.length || Boolean(data.truncated);
      }
      const normalizedLevel = typeof data.consoleLevel === 'string' ? data.consoleLevel.toLowerCase() : '';
      const nextLevel = LOG_LEVELS.includes(normalizedLevel as LogLevel) ? (normalizedLevel as LogLevel) : null;

      setState((prev) => ({
        ...prev,
        loading: false,
        error: null,
        missing,
        content,
        truncated,
        limit,
        size: typeof data.size === 'number' && Number.isFinite(data.size) ? data.size : prev.size,
        updatedAt: typeof data.updatedAt === 'string' && data.updatedAt ? data.updatedAt : new Date().toISOString(),
        consoleLevel: nextLevel ?? prev.consoleLevel,
      }));
    } catch (err) {
      if (signal?.aborted) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load logs.',
      }));
    }
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadLogs]);

  React.useEffect(() => {
    const source = openLogsStream();
    if (!source) return;
    streamRef.current = source;

    source.addEventListener('open', () => {
      setState((prev) => ({ ...prev, streaming: true, streamError: null }));
    });

    source.addEventListener('message', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data || '{}') as {
          line?: string;
          formatted?: string;
          message?: string;
          timestamp?: string;
        };
        const line = payload.line ?? payload.formatted ?? payload.message ?? '';
        if (!line) return;
        setState((prev) => {
          const limit = prev.limit || LOG_VIEW_LIMIT;
          const normalized = normalizeLogContent(line);
          if (!normalized) return prev;
          const needsSeparator = prev.content && !prev.content.endsWith('\n');
          const combined = needsSeparator
            ? `${prev.content}\n${normalized}`
            : `${prev.content}${normalized}`;
          const trimmed = trimLogContent(combined, limit);
          const truncated = prev.truncated || trimmed.length < combined.length;
          return {
            ...prev,
            content: trimmed,
            truncated,
            missing: false,
            updatedAt:
              typeof payload.timestamp === 'string' && payload.timestamp
                ? payload.timestamp
                : new Date().toISOString(),
            streaming: true,
            streamError: null,
          };
        });
      } catch {
        // ignore malformed events
      }
    });

    source.addEventListener('error', () => {
      setState((prev) => ({
        ...prev,
        streaming: false,
        streamError: 'Live stream disconnected. Retrying…',
      }));
    });

    return () => {
      if (streamRef.current) {
        try {
          streamRef.current.close();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    if (!state.autoScroll) return;
    const node = viewerRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [state.content, state.autoScroll]);

  const handleViewerScroll = (): void => {
    const node = viewerRef.current;
    if (!node) return;
    const threshold = node.scrollHeight - node.clientHeight;
    const nearBottom = threshold <= 0 || threshold - node.scrollTop < 40;
    setState((prev) => (prev.autoScroll === nearBottom ? prev : { ...prev, autoScroll: nearBottom }));
  };

  const setConsoleLevel = React.useCallback(async (level: LogLevel): Promise<void> => {
    setState((prev) => ({ ...prev, consoleLevel: level, error: null }));
    try {
      await updateLogLevel(level);
    } catch (err) {
      setState((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Failed to update log level.',
      }));
    }
  }, []);

  const handleDownload = (): void => {
    if (!state.content) return;
    const blob = new Blob([state.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const timestamp = state.updatedAt
      ? new Date(state.updatedAt).toISOString().replace(/[:.]/g, '-')
      : new Date().toISOString().replace(/[:.]/g, '-');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lox-audioserver-logs-${timestamp}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleCopy = (): void => {
    if (!displayContent) return;
    void navigator.clipboard?.writeText(displayContent).catch(() => {});
  };

  const handleClear = (): void => {
    setState((prev) => ({ ...prev, content: '', truncated: false, size: 0 }));
  };

  const filteredContent = React.useMemo(() => {
    if (!filterText.trim()) return state.content;
    const needle = filterText.toLowerCase();
    return state.content
      .split('\n')
      .filter((line) => line.toLowerCase().includes(needle))
      .join('\n');
  }, [state.content, filterText]);

  const highlightRegex = React.useMemo((): RegExp | null => {
    const needle = filterText.trim();
    if (!needle) return null;
    try {
      return new RegExp(escapeRegExp(needle), 'ig');
    } catch {
      return null;
    }
  }, [filterText]);

  const displayContent = filteredContent;
  const displayLines = React.useMemo(() => {
    if (!displayContent) return [];
    return displayContent.split('\n');
  }, [displayContent]);

  return (
    <div className="logs-layout">
      <div className="logs-shell panel shell-glass">
	        <div className="logs-hero panel">
	          <div>
	            <p className="logs-eyebrow page-hero__eyebrow">System logs</p>
	            <h1 className="page-hero__title">Live output</h1>
	            <p className="logs-subtitle page-hero__subtitle">
	              Inspect runtime output, adjust verbosity, and follow the live stream.
	            </p>
	          </div>
	        </div>

        <div className="logs-header">
          <div className="logs-toolbar toolbar">
            <div className="logs-filter">
              <label className="sr-only" htmlFor="logs-filter">
                Filter
              </label>
              <SearchInput
                id="logs-filter"
                value={filterText}
                onChange={setFilterText}
                placeholder="Filter lines…"
                ariaLabel="Filter log lines"
                reset={{
                  label: 'Reset',
                  onClick: () => setFilterText(''),
                  disabled: !filterText,
                  ariaLabel: 'Reset filter',
                  title: 'Reset filter',
                }}
              />
            </div>
            <div className="logs-level-strip" role="group" aria-label="Console level">
              {LOG_LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  className={`chip chip--sm ${state.consoleLevel === level ? 'is-active' : ''}`}
                  onClick={() => void setConsoleLevel(level)}
                >
                  {level === 'none' ? 'OFF' : level.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="logs-toolbar__actions">
              <button
                type="button"
                className={`chip chip--sm ${state.autoScroll ? 'is-active' : ''}`}
                onClick={() => setState((prev) => ({ ...prev, autoScroll: !prev.autoScroll }))}
              >
                Auto-scroll
              </button>
              <button
                type="button"
                className={`chip chip--sm ${wrapLines ? 'is-active' : ''}`}
                onClick={() => setWrapLines((prev) => !prev)}
              >
                Wrap lines
              </button>
              <button type="button" className="btn btn--secondary btn--compact" onClick={handleCopy} disabled={!displayContent}>
                Copy
              </button>
              <button type="button" className="btn btn--secondary btn--compact" onClick={handleDownload} disabled={!state.content}>
                Download
              </button>
              <button type="button" className="btn btn--ghost btn--compact" onClick={handleClear} disabled={!state.content}>
                Clear
              </button>
            </div>
          </div>
        </div>

        <div className="logs-status-row">
          {state.error ? (
            <InlineState
              kind="error"
              title="Logs unavailable"
              message={state.error}
              action={{ label: 'Retry', onClick: () => void loadLogs() }}
              compact
            />
          ) : state.loading ? (
            <InlineState kind="loading" title="Loading logs" message="Fetching latest output…" compact />
          ) : state.streamError ? (
            <InlineState kind="info" tone="warn" title="Live stream issue" message={state.streamError} compact />
          ) : state.missing ? (
            <InlineState
              kind="empty"
              title="No log entries yet"
              message="Interact with the system to generate activity."
              compact
            />
          ) : null}
          {!state.autoScroll && (
            <button
              type="button"
              className="btn btn--secondary btn--compact"
              onClick={() => setState((prev) => ({ ...prev, autoScroll: true }))}
            >
              Jump to latest
            </button>
          )}
        </div>

        {!state.missing && (
          <div
            className={`logs-output ${wrapLines ? 'is-wrapped' : 'is-unwrapped'}`}
            tabIndex={0}
            ref={viewerRef}
            onScroll={handleViewerScroll}
            aria-label="Log output"
          >
            <pre className="logs-output__content">
              {displayLines.length > 0
                ? displayLines.map((line, index) => {
                    const tone = classifyLogLine(line);
                    const suffix = index < displayLines.length - 1 ? '\n' : '';
                    return (
                      <span
                        key={`${index}-${line.slice(0, 24)}`}
                        className={tone ? `log-line log-line--${tone}` : 'log-line'}
                      >
                        {highlightRegex ? highlightMatches(line, highlightRegex) : line}
                        {suffix}
                      </span>
                    );
                  })
                : state.loading
                  ? ''
                  : 'No log entries yet.'}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
