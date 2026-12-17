import React from 'react';
import { HERO_CAMPUS_IMAGE } from '../data/seedCatalog';
import { SafeImage } from '../components/SafeImage';
import { isSupabaseConfigured } from '../supabase';
import { APP_VERSION } from '../types';
import ungLogo from '../assets/images/logo-ung.jpg';

interface AuthPageProps {
  mode: 'sign-in' | 'sign-up' | 'unsupported-account';
  attemptedEmail?: string;
  authError?: string | null;
  statusMessage?: string | null;
  busy?: boolean;
  onModeChange: (mode: 'sign-in' | 'sign-up') => void;
  onGoogleSignIn: () => void;
  onChooseAnotherGoogleAccount?: () => void;
}

function isEmbeddedPreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const AuthPage: React.FC<AuthPageProps> = ({
  mode,
  attemptedEmail,
  authError,
  statusMessage,
  busy = false,
  onModeChange,
  onGoogleSignIn,
  onChooseAnotherGoogleAccount,
}) => {
  const isEmbeddedPreview = React.useMemo(() => isEmbeddedPreviewFrame(), []);
  const handleSelectAnotherAccount = onChooseAnotherGoogleAccount ?? onGoogleSignIn;
  if (mode === 'unsupported-account') {
    const initial = (attemptedEmail || 'U').charAt(0).toUpperCase();
    return (
      <div className="min-h-screen flex flex-col justify-between bg-light-surface text-light-on-surface overflow-x-hidden">
        <header className="w-full border-b border-light-outline-variant/50 bg-light-surface-container-lowest">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img src={ungLogo} alt="Universitas Negeri Gorontalo" className="w-9 h-9 object-contain shrink-0" />
              <span className="font-headline text-headline-sm text-light-on-surface whitespace-nowrap">
                UNG Find
              </span>
              <span
                role="status"
                className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant/60 font-mono text-mono-sm whitespace-nowrap"
              >
                {APP_VERSION}
              </span>
            </div>
            <span className="hidden sm:inline-block font-body text-body-sm text-light-on-surface-variant">
              Universitas Negeri Gorontalo
            </span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
          <article className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-[0_12px_36px_-12px_rgba(0,67,105,0.10)] flex flex-col gap-6">
            <div className="flex items-center justify-between gap-4">
              <div
                className="w-12 h-12 rounded-full bg-light-error-container/60 text-light-error flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <span className="material-symbols-outlined text-[24px]">
                  domain_verification_off
                </span>
              </div>
              <span
                role="status"
                className="inline-flex items-center px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container font-body text-label-sm"
              >
                UNG accounts only
              </span>
            </div>

            <header className="flex flex-col gap-2">
              <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
                Access isn’t available yet
              </h1>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                This service is currently limited to UNG Google accounts on @ung.ac.id and official subdomains such as @mahasiswa.ung.ac.id. Please sign in with your UNG Google account.
              </p>
            </header>

            {attemptedEmail && (
              <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant/50 p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-light-secondary text-light-on-secondary flex items-center justify-center font-headline text-label-md shrink-0">
                    {initial}
                  </div>
                  <div className="min-w-0">
                    <div className="font-body text-label-sm text-light-on-surface-variant">
                      Signed-out Google account
                    </div>
                    <div className="font-mono text-mono-sm text-light-on-surface truncate">
                      {attemptedEmail}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <footer className="flex flex-col gap-3 pt-1">
              <button
                type="button"
                onClick={handleSelectAnotherAccount}
                disabled={busy || !isSupabaseConfigured}
                className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg shadow-sm hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  refresh
                </span>
                <span>{busy ? 'Redirecting to Google...' : 'Try another Google account'}</span>
              </button>

              {isEmbeddedPreview && (
                <p
                  role="note"
                  className="font-body text-body-sm text-light-on-surface-variant text-center px-2"
                >
                  Using an embedded preview? If Google sign-in cannot complete here, test login from the deployed site in a normal browser tab.
                </p>
              )}

              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => onModeChange('sign-in')}
                  className="inline-flex items-center gap-1.5 font-body text-label-lg text-light-primary hover:underline rounded-sm py-2 px-3 min-h-[40px]"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    arrow_back
                  </span>
                  <span>Back to sign in</span>
                </button>
              </div>
            </footer>
          </article>
        </main>

        <footer className="w-full py-4 px-4 sm:px-6 border-t border-light-outline-variant/40 bg-light-surface-container-lowest">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-light-on-surface-variant">
            <span className="font-body text-body-sm">
              UNG Find · Version {APP_VERSION}
            </span>
            <span className="font-body text-body-sm">
              Campus domain verification required
            </span>
          </div>
        </footer>
      </div>
    );
  }

  const isSignUp = mode === 'sign-up';

  return (
    <div className="min-h-screen flex flex-col justify-between bg-light-surface text-light-on-surface overflow-x-hidden">
      <header className="w-full border-b border-light-outline-variant/50 bg-light-surface-container-lowest">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src={ungLogo} alt="Universitas Negeri Gorontalo" className="w-9 h-9 object-contain shrink-0" />
            <span className="font-headline text-headline-sm text-light-on-surface whitespace-nowrap">
              UNG Find
            </span>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant/60 font-mono text-mono-sm whitespace-nowrap"
            >
              {APP_VERSION}
            </span>
          </div>
          <span className="hidden sm:inline-block font-body text-body-sm text-light-on-surface-variant">
            Universitas Negeri Gorontalo
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <section className="lg:col-span-6 flex flex-col gap-6">
            <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 p-4 sm:p-6 flex flex-col gap-4">
              <SafeImage
                src={HERO_CAMPUS_IMAGE}
                alt="Minimalist illustration of campus belongings including a backpack, student ID card, and keys"
                className="w-full h-52 sm:h-72 object-cover rounded-lg"
                fallbackIcon="travel_explore"
              />
              <div className="flex flex-col gap-1 px-1">
                <h2 className="font-headline text-headline-sm text-light-on-surface text-balance">
                  {isSignUp
                    ? 'One campus account, no extra passwords'
                    : 'Helping belongings find their way back'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                  {isSignUp
                    ? 'Sign up directly using your verified UNG Google account to report lost or found belongings across campus.'
                    : 'Report found items or search for misplaced essentials across Universitas Negeri Gorontalo campuses.'}
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 flex justify-center lg:justify-end">
            <article className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-[0_12px_36px_-12px_rgba(0,67,105,0.10)] flex flex-col gap-6">
              <nav
                aria-label="Authentication mode"
                className="flex items-center gap-4 border-b border-light-outline-variant/40 pb-2"
              >
                <button
                  type="button"
                  onClick={() => onModeChange('sign-in')}
                  aria-current={!isSignUp ? 'page' : undefined}
                  className={`font-body text-label-lg pb-1 transition-colors min-h-[40px] ${
                    !isSignUp
                      ? 'text-light-primary border-b-2 border-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-primary'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('sign-up')}
                  aria-current={isSignUp ? 'page' : undefined}
                  className={`font-body text-label-lg pb-1 transition-colors min-h-[40px] ${
                    isSignUp
                      ? 'text-light-primary border-b-2 border-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-primary'
                  }`}
                >
                  Sign up
                </button>
              </nav>

              <header className="flex flex-col gap-2">
                <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
                  {isSignUp ? 'Create your UNG Find account' : 'Welcome to UNG Find'}
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {isSignUp
                    ? 'A lost-and-found platform for UNG students, lecturers, and staff. Get started using your UNG Google account.'
                    : 'A lost-and-found platform for UNG students, lecturers, and staff.'}
                </p>
              </header>

              {!isSupabaseConfigured && (
                <div
                  role="alert"
                  className="flex items-start gap-3 p-3.5 rounded-md bg-light-error-container/50 border border-light-error/30 text-light-on-error-container"
                >
                  <span
                    className="material-symbols-outlined text-[20px] text-light-error shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    settings_alert
                  </span>
                  <div className="font-body text-body-sm flex flex-col gap-1">
                    <span className="font-semibold">Supabase setup required</span>
                    <span>
                      Add <span className="font-mono text-mono-sm">VITE_SUPABASE_URL</span> and{' '}
                      <span className="font-mono text-mono-sm">VITE_SUPABASE_ANON_KEY</span> in your environment configuration, enable Google OAuth in Supabase, and run the SQL migrations in{' '}
                      <span className="font-mono text-mono-sm">supabase/migrations/</span>.
                    </span>
                  </div>
                </div>
              )}

              {statusMessage && !authError && (
                <div
                  role="status"
                  className="flex items-start gap-3 p-3.5 rounded-md bg-sky-tint/40 border border-light-primary/30 text-light-on-surface"
                >
                  <span
                    className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    hourglass_top
                  </span>
                  <span className="font-body text-body-sm">{statusMessage}</span>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 p-3.5 rounded-md bg-light-error-container/50 border border-light-error/30 text-light-on-error-container"
                >
                  <span
                    className="material-symbols-outlined text-[20px] text-light-error shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    error_outline
                  </span>
                  <span className="font-body text-body-sm">{authError}</span>
                </div>
              )}

              <div className="flex flex-col gap-4">
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={busy || !isSupabaseConfigured}
                  className="w-full inline-flex items-center justify-center gap-3 px-6 py-3.5 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg shadow-sm hover:bg-light-primary-container active:scale-[0.99] transition-colors disabled:opacity-60"
                >
                  <span
                    className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-light-surface-container-lowest shrink-0"
                    aria-hidden="true"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                  </span>
                  <span>
                    {busy
                      ? 'Redirecting to Google...'
                      : isSignUp
                      ? 'Sign up with Google'
                      : 'Continue with Google'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleSelectAnotherAccount}
                  disabled={busy || !isSupabaseConfigured}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-md text-light-primary hover:bg-sky-tint/40 hover:underline font-body text-label-md transition-colors disabled:opacity-60 disabled:pointer-events-none text-center"
                >
                  <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                    switch_account
                  </span>
                  <span>Using the wrong account? Choose another Google account</span>
                </button>

                <div
                  role="note"
                  className="flex items-start gap-3 p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant/60 text-light-on-surface-variant"
                >
                  <span
                    className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    info
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {isSignUp ? (
                      <>
                        Only Google accounts on{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface">
                          @ung.ac.id
                        </span>{' '}
                        and official subdomains such as{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface">
                          @mahasiswa.ung.ac.id
                        </span>{' '}
                        are permitted. Google passwords are never requested here.
                      </>
                    ) : (
                      <>
                        Access is limited to UNG Google accounts on{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface">
                          @ung.ac.id
                        </span>{' '}
                        and official subdomains such as{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface">
                          @mahasiswa.ung.ac.id
                        </span>
                        . Google passwords are never requested.
                      </>
                    )}
                  </span>
                </div>

                {isEmbeddedPreview && (
                  <div
                    role="note"
                    className="flex items-start gap-3 p-3.5 rounded-md bg-sky-tint/35 border border-light-primary/25 text-light-on-surface-variant"
                  >
                    <span
                      className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      open_in_new
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Google sign-in may be blocked inside the embedded preview frame. If login does not complete here, please test it from the deployed site in a normal browser tab.
                    </span>
                  </div>
                )}
              </div>

              <footer className="pt-2 border-t border-light-outline-variant/40 flex flex-wrap items-center justify-between gap-2">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {isSignUp ? 'Already have an account?' : 'New to UNG Find?'}
                </span>
                <button
                  type="button"
                  onClick={() => onModeChange(isSignUp ? 'sign-in' : 'sign-up')}
                  className="font-body text-label-lg text-light-primary hover:underline rounded-sm py-1 px-2 min-h-[40px]"
                >
                  {isSignUp ? 'Sign in' : 'Sign up'}
                </button>
              </footer>
            </article>
          </section>
        </div>
      </main>

      <footer className="w-full py-4 px-4 sm:px-6 border-t border-light-outline-variant/40 bg-light-surface-container-lowest">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-light-on-surface-variant">
          <span className="font-body text-body-sm">
            UNG Find · Version {APP_VERSION} · Universitas Negeri Gorontalo
          </span>
          <span className="font-body text-body-sm">
            Campus Lost &amp; Found Registry
          </span>
        </div>
      </footer>
    </div>
  );
};

