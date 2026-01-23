import React from 'react';

type AudioFilter = 'all' | 'active' | 'issues';
type AudioDensity = 'overview' | 'detailed';

type AudioToolbarProps = {
  query: string;
  onQueryChange: (next: string) => void;
  filter: AudioFilter;
  onFilterChange: (next: AudioFilter) => void;
  density: AudioDensity;
  onDensityChange: (next: AudioDensity) => void;
  totalCount: number;
  filteredCount: number;
  activeCount: number;
  issueCount: number;
};

export default function AudioToolbar({
  query,
  onQueryChange,
  filter,
  onFilterChange,
  density,
  onDensityChange,
  totalCount,
  filteredCount,
  activeCount,
  issueCount,
}: AudioToolbarProps): JSX.Element {
  return (
    <div className="audio-toolbar">
      <div className="audio-toolbar__search">
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search zones, sources, or track info"
          aria-label="Search audio sessions"
        />
      </div>
      <div className="audio-toolbar__filters" role="group" aria-label="Session filters">
        <button
          type="button"
          className={`audio-filter ${filter === 'all' ? 'is-active' : ''}`}
          onClick={() => onFilterChange('all')}
        >
          All
          <span className="audio-filter__count">{totalCount}</span>
        </button>
        <button
          type="button"
          className={`audio-filter ${filter === 'active' ? 'is-active' : ''}`}
          onClick={() => onFilterChange('active')}
        >
          Active
          <span className="audio-filter__count">{activeCount}</span>
        </button>
        <button
          type="button"
          className={`audio-filter ${filter === 'issues' ? 'is-active' : ''}`}
          onClick={() => onFilterChange('issues')}
        >
          Issues
          <span className="audio-filter__count">{issueCount}</span>
        </button>
      </div>
      <div className="audio-toolbar__filters" role="group" aria-label="Detail level">
        <button
          type="button"
          className={`audio-filter ${density === 'overview' ? 'is-active' : ''}`}
          onClick={() => onDensityChange('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          className={`audio-filter ${density === 'detailed' ? 'is-active' : ''}`}
          onClick={() => onDensityChange('detailed')}
        >
          Detailed
        </button>
      </div>
      <div className="audio-toolbar__meta">
        Showing {filteredCount} of {totalCount} sessions
      </div>
    </div>
  );
}
