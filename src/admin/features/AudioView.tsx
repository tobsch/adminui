import React from 'react';
import './AudioView.css';
import { fetchZoneStates, type ZonePlaybackState, type ZoneStatesResponse } from '../services/zonesApi';
import { fetchGroups, type GroupRecord } from '../services/groupsApi';
import { usePolling } from '../hooks/usePolling';
import { formatAgeMs, formatSeconds } from '../utils/format';
import AudioHero from './audio/AudioHero';
import AudioToolbar from './audio/AudioToolbar';
import { compactIoLabel, formatBackend, formatTech } from './audio/formatters';
import AudioSnapshot from './audio/AudioSnapshot';
import TechSummary from './audio/TechSummary';
import InlineState from '../components/InlineState';

type ViewState = {
  loading: boolean;
  error: string | null;
  states: ZonePlaybackState[];
  system?: ZoneStatesResponse['system'];
};

export default function AudioView(): JSX.Element {
  const [audioQuery, setAudioQuery] = React.useState('');
  const [audioFilter, setAudioFilter] = React.useState<'all' | 'active' | 'issues'>('all');
  const [audioDensity, setAudioDensity] = React.useState<'overview' | 'detailed'>('overview');
  const [view, setView] = React.useState<ViewState>({
    loading: true,
    error: null,
    states: [],
  });
  const [groups, setGroups] = React.useState<GroupRecord[]>([]);
  const [groupsError, setGroupsError] = React.useState<string | null>(null);

  const pollStates = React.useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const { map, system } = await fetchZoneStates();
      if (signal?.aborted) return;
      const list = Object.values(map);
      setView((prev) => ({ ...prev, states: list, system, loading: false, error: null }));
    } catch (err) {
      if (signal?.aborted) return;
      setView((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load audio state',
      }));
    }
  }, []);

  usePolling(pollStates, { delay: 5000 });

  const pollGroups = React.useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const list = await fetchGroups();
      if (signal?.aborted) return;
      setGroups(list);
      setGroupsError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setGroupsError(err instanceof Error ? err.message : 'Failed to load groups');
    }
  }, []);

  usePolling(pollGroups, { delay: 7000 });

  const activeCount = view.states.filter((s) => {
    const state = (s.state ?? '').toString().trim().toLowerCase();
    return state === 'playing' || state === 'play' || state === 'paused' || state === 'pause';
  }).length;
  const loadAvg = view.system?.loadavg?.[0];
  const clockOffset = Number.isFinite(view.system?.clockOffsetMs ?? NaN) ? view.system?.clockOffsetMs ?? null : null;
  const cores = view.system?.cores ?? 1;
  const loadPerCore = loadAvg != null && cores > 0 ? loadAvg / cores : null;
  const streamTotals = React.useMemo(() => {
    let streams = 0;
    let subscribers = 0;
    let bufferedBytes = 0;
    let maxBufferedBytes = 0;
    let throughputBps = 0;
    let backpressureDrops = 0;
    let backpressureRecent = 0;
    const profileCounts = new Map<string, number>();
    const inputProviders = new Set<string>();
    const outputTargets = new Set<string>();
    const protocols = new Set<string>();
    let resampledZones = 0;
    let downmixZones = 0;
    let upmixZones = 0;
    let losslessInputs = 0;
    let lossyInputs = 0;
    let losslessPaths = 0;
    let lossyOutputs = 0;
    let httpOutputs = 0;
    const activeProfileCounts = new Map<string, number>();
    let prebufferBytes = 0;
    let sendspinBufferedBytes = 0;
    let sendspinBufferCapacity = 0;
    let sendspinLeadDriftSum = 0;
    let sendspinLeadCount = 0;
    let oldestSessionMs: number | null = null;
    let staleSessions = 0;
    let engineRestarts = 0;
    let subscriberDrops = 0;
    const now = Date.now();
    view.states.forEach((s) => {
      const stats = s.tech?.streamStats ?? [];
      streams += stats.length;
      subscribers += stats.reduce((sum, stat) => {
        const subCount = typeof stat.subscribers === 'number' ? stat.subscribers : 1;
        return sum + subCount;
      }, 0);
      stats.forEach((stat) => {
        if (Number.isFinite(stat.bufferedBytes ?? NaN)) {
          bufferedBytes += stat.bufferedBytes;
          maxBufferedBytes = Math.max(maxBufferedBytes, stat.bufferedBytes);
        }
        if (Number.isFinite(stat.bps ?? NaN)) throughputBps += stat.bps ?? 0;
        if (typeof stat.restarts === 'number') engineRestarts += stat.restarts;
        if (typeof stat.subscriberDrops === 'number') subscriberDrops += stat.subscriberDrops;
        if (typeof stat.profile === 'string' && stat.profile) {
          const key = stat.profile.toUpperCase();
          profileCounts.set(key, (profileCounts.get(key) ?? 0) + 1);
        }
      });
      if (s.tech?.inputProvider) inputProviders.add(s.tech.inputProvider);
      if (s.tech?.outputTarget) outputTargets.add(s.tech.outputTarget);
      if (s.tech?.sendspin?.protocol) protocols.add(s.tech.sendspin.protocol);
      const statsProfiles = stats.map((stat) => stat.profile.toUpperCase());
      statsProfiles.forEach((profile) => {
        activeProfileCounts.set(profile, (activeProfileCounts.get(profile) ?? 0) + 1);
      });
      if (statsProfiles.some((profile) => profile === 'MP3')) {
        httpOutputs += 1;
      }
      if (Number.isFinite(s.tech?.output?.prebufferBytes ?? NaN)) {
        prebufferBytes += s.tech?.output?.prebufferBytes ?? 0;
      }
      if (s.tech?.input?.format) {
        const fmt = s.tech.input.format.toLowerCase();
        const isLossless = /(flac|pcm|s\d{2}le|wav|alac)/.test(fmt);
        const isLossy = /(mp3|aac|m4a|ogg|opus)/.test(fmt);
        if (isLossless) losslessInputs += 1;
        if (isLossy) lossyInputs += 1;
        const outputProfile = (s.tech?.output?.profiles?.[0] ?? '').toLowerCase();
        const outputLossless = outputProfile === 'pcm' || outputProfile === 'flac';
        const outputLossy =
          outputProfile === '' ||
          outputProfile === 'mp3' ||
          outputProfile === 'aac' ||
          outputProfile === 'ogg' ||
          outputProfile === 'opus';
        const hasResample =
          s.tech?.input?.sampleRate &&
          s.tech?.output?.sampleRate &&
          s.tech.input.sampleRate !== s.tech.output.sampleRate;
        if (isLossless && outputLossless && !hasResample) {
          losslessPaths += 1;
        }
        if (isLossless && outputLossy) {
          lossyOutputs += 1;
        }
      }
      if (
        s.tech?.input?.sampleRate &&
        s.tech?.output?.sampleRate &&
        s.tech.input.sampleRate !== s.tech.output.sampleRate
      ) {
        resampledZones += 1;
      }
      if (
        s.tech?.input?.channels &&
        s.tech?.output?.channels &&
        s.tech.input.channels !== s.tech.output.channels
      ) {
        if (s.tech.output.channels < s.tech.input.channels) {
          downmixZones += 1;
        } else {
          upmixZones += 1;
        }
      }
      if (s.tech?.backpressure?.drops) {
        backpressureDrops += s.tech.backpressure.drops;
      }
      if (s.tech?.backpressure?.recentDrops) {
        backpressureRecent += s.tech.backpressure.recentDrops;
      }
      if (s.tech?.sendspin?.bufferedBytes) {
        sendspinBufferedBytes += s.tech.sendspin.bufferedBytes;
      }
      if (s.tech?.sendspin?.bufferCapacity) {
        sendspinBufferCapacity += s.tech.sendspin.bufferCapacity;
      }
      if (s.tech?.sendspin?.leadUs != null && s.tech?.sendspin?.targetLeadUs != null) {
        sendspinLeadDriftSum += (s.tech.sendspin.leadUs - s.tech.sendspin.targetLeadUs) / 1000;
        sendspinLeadCount += 1;
      }
      if (s.tech?.session?.startedAt) {
        const age = Math.max(0, now - s.tech.session.startedAt);
        if (oldestSessionMs === null || age > oldestSessionMs) {
          oldestSessionMs = age;
        }
      }
      if (s.tech?.session?.updatedAt) {
        const updated = s.tech.session.updatedAt;
        const ts = updated < 1_000_000_000_000 ? updated * 1000 : updated;
        if (now - ts > 30_000) staleSessions += 1;
      }
    });
    return {
      streams,
      subscribers,
      bufferedBytes,
      maxBufferedBytes,
      throughputBps,
      backpressureDrops,
      backpressureRecent,
      profileCounts,
      inputProviders,
      outputTargets,
      protocols,
      resampledZones,
      downmixZones,
      upmixZones,
      losslessInputs,
      lossyInputs,
      losslessPaths,
      lossyOutputs,
      httpOutputs,
      prebufferBytes,
      sendspinBufferedBytes,
      sendspinBufferCapacity,
      sendspinLeadDriftSum,
      sendspinLeadCount,
      oldestSessionMs,
      staleSessions,
      engineRestarts,
      subscriberDrops,
      activeProfileCounts,
    };
  }, [view.states]);
  const stateMap = React.useMemo(() => {
    const map = new Map<number, ZonePlaybackState>();
    view.states.forEach((s) => {
      if (typeof s.id === 'number') map.set(s.id, s);
    });
    return map;
  }, [view.states]);

  const isActiveState = (s?: ZonePlaybackState | null): boolean => {
    const state = (s?.state ?? '').toString().trim().toLowerCase();
    return state === 'playing' || state === 'play' || state === 'paused' || state === 'pause';
  };

  const isStaleState = (s?: ZonePlaybackState | null): boolean => {
    const updated = s?.tech?.session?.updatedAt;
    if (!Number.isFinite(updated ?? NaN)) return false;
    const ts = (updated ?? 0) < 1_000_000_000_000 ? (updated ?? 0) * 1000 : (updated ?? 0);
    return Date.now() - ts > 30_000;
  };

  const hasIssues = (s?: ZonePlaybackState | null): boolean => {
    if (!s?.tech) return false;
    const backpressure = s.tech.backpressure;
    const backpressureIssue = (backpressure?.drops ?? 0) > 0 || (backpressure?.recentDrops ?? 0) > 0;
    const streamIssue =
      s.tech.streamStats?.some(
        (stat) => (stat.subscriberDrops ?? 0) > 0 || (stat.restarts ?? 0) > 0 || stat.lastError || stat.lastStderr,
      ) ?? false;
    return backpressureIssue || streamIssue || isStaleState(s);
  };

  const issueCount = view.states.filter((s) => hasIssues(s)).length;

  const matchesQuery = (s: ZonePlaybackState): boolean => {
    const query = audioQuery.trim().toLowerCase();
    if (!query) return true;
    const fields = [
      s.name,
      s.title,
      s.artist,
      s.album,
      s.station,
      s.sourceName,
      s.id != null ? String(s.id) : '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return fields.includes(query);
  };

  const groupedZoneIds = React.useMemo(() => {
    const set = new Set<number>();
    groups.forEach((g) => g.members.forEach((m) => set.add(m)));
    return set;
  }, [groups]);

  const groupCards = React.useMemo(() => {
    return groups
      .map((group) => {
        const members = group.members.map((id, idx) => {
          const fallbackName = group.memberNames[idx] ?? `Zone ${id}`;
          return (
            stateMap.get(id) ?? {
              id,
              name: fallbackName,
              state: '',
              title: '',
              coverUrl: '',
              coverurl: '',
              tech: undefined,
            }
          );
        });
        const leaderState = stateMap.get(group.leader) ?? members.find((m) => m.id === group.leader);
        const anyActive = members.some(isActiveState);
        const protocol =
          leaderState?.tech?.sendspin?.protocol ||
          members
            .map((m) => m.tech?.sendspin?.protocol || m.tech?.outputTarget || m.tech?.inputProvider)
            .find(Boolean) ||
            null;
        return { group, members, anyActive, leaderState, protocol };
      })
      .filter(Boolean) as Array<{
        group: GroupRecord;
        members: ZonePlaybackState[];
        anyActive: boolean;
        leaderState?: ZonePlaybackState;
        protocol?: string | null;
      }>;
  }, [groups, stateMap]);

  const filteredStates = React.useMemo(() => {
    return view.states.filter((s) => {
      if (!matchesQuery(s)) return false;
      if (audioFilter === 'active') return isActiveState(s);
      if (audioFilter === 'issues') return hasIssues(s);
      return true;
    });
  }, [view.states, audioQuery, audioFilter]);

  const filteredGroupCards = React.useMemo(() => {
    return groupCards.filter((card) => {
      const matchesAnyMember = card.members.some((member) => matchesQuery(member));
      if (!matchesAnyMember && audioQuery.trim().length) return false;
      if (audioFilter === 'active') return card.anyActive;
      if (audioFilter === 'issues') return card.members.some((member) => hasIssues(member));
      return true;
    });
  }, [groupCards, audioFilter, audioQuery]);

  const activeGroups = filteredGroupCards.filter((g) => g.anyActive).length;
  const groupAccentPalette = ['#2563eb', '#0ea5e9', '#14b8a6', '#22c55e', '#f97316', '#f59e0b', '#ef4444'];
  const groupAccentByLeader = React.useMemo(() => {
    const map = new Map<number, string>();
    filteredGroupCards.forEach((card, index) => {
      const accent = groupAccentPalette[index % groupAccentPalette.length];
      map.set(card.group.leader, accent);
    });
    return map;
  }, [filteredGroupCards]);
  const memberToLeader = React.useMemo(() => {
    const map = new Map<number, number>();
    filteredGroupCards.forEach((card) => {
      card.members.forEach((member) => {
        if (member.id != null) map.set(member.id, card.group.leader);
      });
    });
    return map;
  }, [filteredGroupCards]);
  const groupCardByLeader = React.useMemo(() => {
    const map = new Map<number, (typeof filteredGroupCards)[number]>();
    filteredGroupCards.forEach((card) => {
      map.set(card.group.leader, card);
    });
    return map;
  }, [filteredGroupCards]);
  const renderEntries = React.useMemo(() => {
    const entries: Array<
      | { type: 'group'; leaderId: number; card: (typeof filteredGroupCards)[number] }
      | { type: 'zone'; state: ZonePlaybackState }
    > = [];
    const seenGroups = new Set<number>();
    filteredStates.forEach((state) => {
      const id = state.id ?? -1;
      const leaderId = memberToLeader.get(id);
      if (leaderId && !seenGroups.has(leaderId)) {
        const card = groupCardByLeader.get(leaderId);
        if (card) {
          entries.push({ type: 'group', leaderId, card });
          seenGroups.add(leaderId);
          return;
        }
      }
      if (leaderId) {
        return;
      }
      entries.push({ type: 'zone', state });
    });
    return entries;
  }, [filteredStates, memberToLeader, groupCardByLeader]);

  return (
    <div className="audio-layout">
      <div className="audio-shell panel shell-glass">
        <AudioHero
          stats={[
            {
              label: 'System load',
              value: typeof loadAvg === 'number' ? loadAvg.toFixed(2) : '–',
              sub: typeof loadPerCore === 'number' ? `${loadPerCore.toFixed(2)} /core` : '',
              tone: 'muted',
            },
            {
              label: 'Sync groups',
              value: groupCards.length,
              sub: `${activeGroups} active`,
            },
            {
              label: 'Streams',
              value: streamTotals.streams,
              sub: `${streamTotals.subscribers} listener${streamTotals.subscribers === 1 ? '' : 's'}`,
            },
            {
              label: 'NTP offset',
              value: clockOffset !== null ? `${clockOffset} ms` : 'Clock ok',
            },
          ]}
        />
        <AudioToolbar
          query={audioQuery}
          onQueryChange={setAudioQuery}
          filter={audioFilter}
          onFilterChange={setAudioFilter}
          density={audioDensity}
          onDensityChange={setAudioDensity}
          totalCount={view.states.length}
          filteredCount={filteredStates.length}
          activeCount={activeCount}
          issueCount={issueCount}
        />

        {view.loading && (
          <InlineState
            kind="loading"
            title="Loading audio state"
            message="Fetching live sessions and system metrics…"
            compact
          />
        )}
        {view.error && (
          <InlineState
            kind="error"
            title="Audio state unavailable"
            message={view.error}
            action={{ label: 'Retry', onClick: () => void pollStates(), variant: 'secondary' }}
            compact
          />
        )}
        {!view.loading && !view.error && filteredStates.length === 0 && (
          <InlineState
            kind="empty"
            title="No sessions match this filter"
            message="Clear your search or switch the filter to see all sessions."
            action={{
              label: 'Clear filters',
              onClick: () => {
                setAudioQuery('');
                setAudioFilter('all');
              },
              variant: 'secondary',
            }}
            compact
          />
        )}

        <section className="audio-section">
          <div className="zones-host-card zones-host-card--full">
            <div className="zones-host-card__top">
              <div>
                <p className="audio-section__eyebrow">Zones</p>
                <p className="audio-section__title">Sessions</p>
                {audioDensity === 'detailed' && (
                  <>
                    <p className="audio-section__hint">Monitor grouped and standalone rooms, plus their streams.</p>
                    <div className="audio-pipeline">
                      <span className="audio-pipeline__item">Source</span>
                      <span className="audio-pipeline__arrow">→</span>
                      <span className="audio-pipeline__item">Resolver</span>
                      <span className="audio-pipeline__arrow">→</span>
                      <span className="audio-pipeline__item">Manager</span>
                      <span className="audio-pipeline__arrow">→</span>
                      <span className="audio-pipeline__item">Engine</span>
                      <span className="audio-pipeline__arrow">→</span>
                      <span className="audio-pipeline__item">Profiles</span>
                      <span className="audio-pipeline__arrow">→</span>
                      <span className="audio-pipeline__item">Subscribers</span>
                      <span className="audio-pipeline__arrow">→</span>
                      <span className="audio-pipeline__item">Outputs</span>
                    </div>
                    <p className="audio-pipeline__detail">
                      Resolve source → create session → spawn ffmpeg → buffer → publish streams · prefer lossless paths whenever possible.
                    </p>
                  </>
                )}
              </div>
              <div className="zone-count zone-count--compact">
                <span className="zone-count__value">{renderEntries.length}</span>
                <span className="zone-count__label">sessions</span>
              </div>
            </div>
            {audioDensity === 'detailed' && (
              <AudioSnapshot activeCount={activeCount} streamTotals={streamTotals} />
            )}
            <div className="audio-grid audio-grid--inset">
              {renderEntries.map((entry) => {
                if (entry.type === 'group') {
                  const { card, leaderId } = entry;
                  const leader =
                    card.leaderState ?? {
                      id: card.group.leader,
                      name: card.group.leaderName,
                      state: '',
                      title: '',
                      artist: '',
                      album: '',
                      station: '',
                      coverUrl: '',
                      coverurl: '',
                      tech: undefined,
                    };
                  const playbackStateRaw = (leader.state ?? '').toString().trim().toLowerCase();
                  const playbackState = playbackStateRaw || 'idle';
                  const title = leader.title?.trim() || leader.station?.trim() || 'Idle';
                  const subtitle = leader.artist?.trim() || leader.album?.trim() || leader.sourceName?.trim() || '';
                  const cover =
                    leader.coverUrl || leader.coverurl || 'https://dummyimage.com/160x160/0f0f0f/ffffff&text=Audio';
                  const techParts = formatTech(leader.tech);
                  const protocol = leader.tech?.sendspin?.protocol ?? null;
                  const sessionAge =
                    leader.tech?.session?.startedAt != null
                      ? formatSeconds((Date.now() - leader.tech.session.startedAt) / 1000)
                      : null;
                  const lastUpdate =
                    leader.tech?.session?.updatedAt != null ? formatAgeMs(leader.tech.session.updatedAt) : null;
                  const isStale =
                    leader.tech?.session?.updatedAt != null
                      ? Date.now() - (leader.tech.session.updatedAt < 1_000_000_000_000
                          ? leader.tech.session.updatedAt * 1000
                          : leader.tech.session.updatedAt) > 30_000
                      : false;
                  const inputKind = leader.tech?.input?.kind ?? null;
                  const outputProfiles = leader.tech?.output?.profiles?.length
                    ? leader.tech.output.profiles.map((p) => p.toUpperCase()).join(', ')
                    : null;
                  const leadMs =
                    leader.tech?.sendspin?.leadUs != null
                      ? Math.round((leader.tech.sendspin.leadUs / 1000) * 10) / 10
                      : null;
                  const targetMs =
                    leader.tech?.sendspin?.targetLeadUs != null
                      ? Math.round((leader.tech.sendspin.targetLeadUs / 1000) * 10) / 10
                      : null;
                  const leadDrift =
                    leadMs != null && targetMs != null ? Math.round((leadMs - targetMs) * 10) / 10 : null;
                  const isActive =
                    playbackState === 'playing' ||
                    playbackState === 'play' ||
                    playbackState === 'paused' ||
                    playbackState === 'pause';
                  const accent = groupAccentByLeader.get(leaderId) ?? groupAccentPalette[0];
                  const groupSpan = Math.max(1, Math.min(card.members.length || 1, 4));
                  const groupIdLabel = card.group.externalId ? `#${card.group.externalId}` : 'Group';
                  return (
                    <article
                      key={`group-${leaderId}`}
                      className={`audio-card audio-card--group ${audioDensity === 'overview' ? 'is-compact' : ''}`}
                      style={{ '--group-accent': accent, gridColumn: `span ${groupSpan}` } as React.CSSProperties}
                    >
                      <div className="audio-card__main audio-media">
                        <div className="audio-card__cover">
                          <img src={cover} alt="" />
                          <span className={`audio-state audio-state--${playbackState}`}>{playbackState}</span>
                        </div>
                        <div className="audio-card__body">
                          <div className="audio-card__head">
                            <div className="audio-card__zone">
                              {card.members.length > 1 ? 'Group session' : leader.name || `Zone ${leader.id}`}
                            </div>
                            <div className="audio-card__id">
                              <span className="audio-card__id-plain">{groupIdLabel}</span>
                            </div>
                          </div>
                          <p className="audio-card__title">{title}</p>
                          <p className="audio-card__subtitle">{subtitle || 'No metadata yet'}</p>
                          {audioDensity === 'detailed' &&
                            (sessionAge ||
                              lastUpdate ||
                              inputKind ||
                              outputProfiles ||
                              leadMs != null ||
                              leadDrift != null) && (
                              <div className={`audio-card__meta${isStale ? ' is-stale' : ''}`}>
                                {sessionAge && <span>Session {sessionAge}</span>}
                                {lastUpdate && <span>Updated {lastUpdate} ago</span>}
                                {inputKind && <span>Input {inputKind}</span>}
                                {outputProfiles && <span>Profiles {outputProfiles}</span>}
                                {leadMs != null && (
                                  <span>
                                    Lead {leadMs} ms
                                    {leadDrift != null ? ` (${leadDrift >= 0 ? '+' : ''}${leadDrift} ms)` : ''}
                                  </span>
                                )}
                              </div>
                            )}
                          {audioDensity === 'detailed' && <TechSummary techParts={techParts} protocol={protocol} />}
                          <div className="audio-group-tile__members">
                            {card.members.map((member) => (
                              <span key={member.id} className="audio-group-tile__member">
                                {member.name ?? `Zone ${member.id}`}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                }
                const state = entry.state;
                const playbackStateRaw = (state.state ?? '').toString().trim().toLowerCase();
                const playbackState = playbackStateRaw || 'idle';
                const title = state.title?.trim() || state.station?.trim() || 'Idle';
                const subtitle = state.artist?.trim() || state.album?.trim() || state.sourceName?.trim() || '';
                const cover =
                  state.coverUrl || state.coverurl || 'https://dummyimage.com/160x160/0f0f0f/ffffff&text=Audio';
                const techParts = formatTech(state.tech);
                const protocol = state.tech?.sendspin?.protocol ?? null;
                const sessionAge =
                  state.tech?.session?.startedAt != null
                    ? formatSeconds((Date.now() - state.tech.session.startedAt) / 1000)
                    : null;
                const lastUpdate =
                  state.tech?.session?.updatedAt != null ? formatAgeMs(state.tech.session.updatedAt) : null;
                const isStale =
                  state.tech?.session?.updatedAt != null
                    ? Date.now() - (state.tech.session.updatedAt < 1_000_000_000_000
                        ? state.tech.session.updatedAt * 1000
                        : state.tech.session.updatedAt) > 30_000
                    : false;
                const inputKind = state.tech?.input?.kind ?? null;
                const outputProfiles = state.tech?.output?.profiles?.length
                  ? state.tech.output.profiles.map((p) => p.toUpperCase()).join(', ')
                  : null;
                const leadMs =
                  state.tech?.sendspin?.leadUs != null
                    ? Math.round((state.tech.sendspin.leadUs / 1000) * 10) / 10
                    : null;
                const targetMs =
                  state.tech?.sendspin?.targetLeadUs != null
                    ? Math.round((state.tech.sendspin.targetLeadUs / 1000) * 10) / 10
                    : null;
                const leadDrift =
                  leadMs != null && targetMs != null ? Math.round((leadMs - targetMs) * 10) / 10 : null;
                const isActive =
                  playbackState === 'playing' ||
                  playbackState === 'play' ||
                  playbackState === 'paused' ||
                  playbackState === 'pause';
                return (
                  <article
                    key={state.id}
                    className={`audio-card ${isActive ? 'is-active' : ''} ${audioDensity === 'overview' ? 'is-compact' : ''}`}
                  >
                    <div className="audio-card__main audio-media">
                      <div className="audio-card__cover">
                        <img src={cover} alt="" />
                        <span className={`audio-state audio-state--${playbackState}`}>{playbackState}</span>
                      </div>
                      <div className="audio-card__body">
                        <div className="audio-card__head">
                          <div className="audio-card__zone">{state.name || `Zone ${state.id}`}</div>
                          <div className="audio-card__id">
                            <span className="audio-card__id-plain">#{state.id}</span>
                          </div>
                        </div>
                        <p className="audio-card__title">{title}</p>
                        <p className="audio-card__subtitle">{subtitle || 'No metadata yet'}</p>
                        {audioDensity === 'detailed' &&
                          (sessionAge || lastUpdate || inputKind || outputProfiles || leadMs != null || leadDrift != null) && (
                            <div className={`audio-card__meta${isStale ? ' is-stale' : ''}`}>
                              {sessionAge && <span>Session {sessionAge}</span>}
                              {lastUpdate && <span>Updated {lastUpdate} ago</span>}
                              {inputKind && <span>Input {inputKind}</span>}
                              {outputProfiles && <span>Profiles {outputProfiles}</span>}
                              {leadMs != null && (
                                <span>
                                  Lead {leadMs} ms
                                  {leadDrift != null ? ` (${leadDrift >= 0 ? '+' : ''}${leadDrift} ms)` : ''}
                                </span>
                              )}
                            </div>
                          )}
                        {audioDensity === 'detailed' && <TechSummary techParts={techParts} protocol={protocol} />}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
