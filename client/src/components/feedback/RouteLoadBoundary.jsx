import React from 'react';

export class RouteLoadBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-screen place-items-center bg-canvas p-6">
        <section className="ops-panel w-full max-w-md p-7">
          <h1 className="text-2xl font-semibold text-ink">This page couldn’t load</h1>
          <p className="mt-2 text-sm text-muted">Check your connection and reload DIKSHA to try again.</p>
          <button className="ops-link focus-ring mt-5" type="button" onClick={() => window.location.reload()}>Reload page</button>
        </section>
      </main>
    );
  }
}
