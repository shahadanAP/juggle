import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from './ui';

interface State {
  error: Error | null;
}

/** Last-resort catch so a render error never leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[juggle] render error', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-xl px-4 py-10">
          <ErrorState
            title="This screen hit a problem"
            message="Your saved data is safe. Reload the page to continue."
            onRetry={() => window.location.reload()}
            retryLabel="Reload"
          />
        </div>
      );
    }
    return this.props.children;
  }
}
