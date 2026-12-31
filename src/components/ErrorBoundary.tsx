import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Breezy TV] UI boundary caught error:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-5 rounded-2xl border border-outline bg-surface-container p-10 text-center"
        >
          <h2 className="font-headline text-[28px] font-bold text-on-surface">
            Something went wrong on this screen
          </h2>
          <p className="max-w-lg font-body text-lg text-on-surface-variant">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-primary px-7 py-3 font-body text-lg font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}
