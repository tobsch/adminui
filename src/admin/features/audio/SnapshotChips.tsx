import React from 'react';

type SnapshotChipsProps = {
  items: string[];
};

export default function SnapshotChips({ items }: SnapshotChipsProps): JSX.Element {
  if (!items.length) {
    return <span className="audio-snapshot__value">—</span>;
  }
  return (
    <div className="audio-snapshot__chips">
      {items.map((item) => (
        <span key={item} className="audio-snapshot__chip">
          {item}
        </span>
      ))}
    </div>
  );
}
