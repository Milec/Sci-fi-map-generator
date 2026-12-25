import React from 'react';
import { startFresh } from '../state/mapStore';

/**
 * Shown in place of a blank page when a screen fails. Work is saved as it is made, so a reload
 * brings it back; a new galaxy is the way out when the saved map itself is what fails.
 */
export const CrashCard: React.FC<{ error: Error }> = ({ error }) => (
  <div className="app-loading">
    <div className="progress-card" role="alert">
      <strong>Something went wrong</strong>
      <p>Your changes are autosaved locally. Reloading usually restores your session.</p>
      <p className="life-dim">{error.message}</p>
      <div className="button-grid">
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
        <button className="btn" onClick={startFresh}>Start a new galaxy</button>
      </div>
      <p className="life-dim">Starting a new galaxy will not delete your saved maps.</p>
    </div>
  </div>
);

export class CrashScreen extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  render() {
    return this.state.error ? <CrashCard error={this.state.error} /> : this.props.children;
  }
}
