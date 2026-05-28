import React from 'react';

type InterfaceChooserViewProps = {
  onChooseAdmin: () => void;
};

export default function InterfaceChooserView({ onChooseAdmin }: InterfaceChooserViewProps): JSX.Element {
  return (
    <div className="chooser-root" aria-labelledby="interface-chooser-title">
      <section className="chooser-card card" role="region" aria-label="Choose interface">
        <h1 id="interface-chooser-title">lox-audioserver</h1>
        <p>Choose an interface to continue.</p>
        <div className="chooser-actions">
          <a className="btn btn--primary" href="/player/">
            Player
          </a>
          <button type="button" className="btn btn--primary" onClick={onChooseAdmin}>
            Admin
          </button>
        </div>
      </section>
    </div>
  );
}
