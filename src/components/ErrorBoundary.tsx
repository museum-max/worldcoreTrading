import React from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  firestorePath?: string | null;
  operationType?: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      firestorePath: null,
      operationType: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        return {
          hasError: true,
          errorMessage: parsed.error,
          firestorePath: parsed.path || null,
          operationType: parsed.operationType || null,
        };
      }
    } catch {
      // Non-JSON runtime error
    }
    return {
      hasError: true,
      errorMessage: raw,
      firestorePath: null,
      operationType: null,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.warn('ErrorBoundary caught UI error:', error.message, info.componentStack);
  }

  handleRecover = () => {
    this.setState({
      hasError: false,
      errorMessage: '',
      firestorePath: null,
      operationType: null,
    });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isFirestorePerm =
      this.state.errorMessage.toLowerCase().includes('permission') ||
      this.state.errorMessage.toLowerCase().includes('insufficient');

    return (
      <div className="min-h-screen bg-[#07090E] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-[#090D15] border border-rose-500/40 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5 font-mono text-xs">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              {isFirestorePerm ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>
            <div>
              <h2 className="font-brand text-lg font-bold text-white">
                {isFirestorePerm ? 'Session Authorization Required' : 'Application Recovery Notice'}
              </h2>
              <p className="text-[11px] text-gray-400">
                WORLCORE TRADE protected session boundary
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1A2234] space-y-2">
            <p className="text-rose-300 leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
            {this.state.firestorePath && (
              <p className="text-[11px] text-gray-400">
                Resource: <span className="text-gray-200">{this.state.firestorePath}</span>
                {this.state.operationType ? ` (${this.state.operationType})` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={this.handleRecover}
              className="px-4 py-2.5 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] text-black font-bold rounded-xl inline-flex items-center gap-2 hover:from-[#E6BE44] hover:to-[#FBBF24] transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
