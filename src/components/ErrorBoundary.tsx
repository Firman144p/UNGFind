import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan yang tidak terduga.',
    };
  }

  render() {
    if (this.state.hasError) {
      let readableMessage = 'Terjadi kendala saat menampilkan halaman. Silakan muat ulang aplikasi.';
      if (this.state.message && !this.state.message.trim().startsWith('{')) {
        const cleaned = this.state.message.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
        if (cleaned) {
          readableMessage = cleaned.length > 220 ? `${cleaned.slice(0, 220)}...` : cleaned;
        }
      }

      return (
        <div className="min-h-screen bg-light-surface flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-sm flex flex-col gap-4">
            <div className="w-11 h-11 rounded-full bg-light-error-container text-light-error flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                error_outline
              </span>
            </div>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Terjadi kesalahan
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant break-words">
              {readableMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="self-start px-5 py-2.5 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
            >
              Muat ulang aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
