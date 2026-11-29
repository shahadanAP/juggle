import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ButtonLink, ErrorState } from '../ui';

/** Keeps a problem in the Today area from taking the whole home screen down. */
export class TodayBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[juggle] Today card', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mb-6 space-y-3">
        <ErrorState
          title="Today didn't load"
          message="Your plan is safe, and the Crunch Radar still works."
          onRetry={() => this.setState({ failed: false })}
        />
        <ButtonLink to="/radar" variant="secondary">Open the Crunch Radar</ButtonLink>
      </div>
    );
  }
}
