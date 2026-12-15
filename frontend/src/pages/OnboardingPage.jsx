import { useEffect, useState } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { Navigate, useNavigate } from 'react-router-dom';
import ThemeToggle from '../components/theme/ThemeToggle';
import { INTERESTS, MIN_INTERESTS } from '../constants/interests';
import { currentUserLoaded, logoutUser } from '../features/auth/authSlice';
import { withFreshToken } from '../features/marketplace/freshToken';
import { authApi } from '../services/api';

function OnboardingPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, refreshToken, user } = useSelector((state) => state.auth);
  const signedIn = Boolean(accessToken);
  const [checking, setChecking] = useState(true);
  const [checkError, setCheckError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // The stored user may be out of date (older session, finished on another device), so ask the server.
  useEffect(() => {
    if (!signedIn) return undefined;
    let cancelled = false;
    setChecking(true);
    setCheckError('');
    withFreshToken((token) => authApi.me(token), { accessToken, refreshToken, dispatch })
      .then((me) => {
        if (!cancelled) dispatch(currentUserLoaded(me));
      })
      .catch((error) => {
        if (cancelled) return;
        setCheckError(
          error?.status === 401
            ? 'Your session has expired. Please log in again.'
            : 'We could not load your account. Check your connection and try again.',
        );
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
    // Refreshing the tokens must not start this check again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, attempt, dispatch]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (user?.onboardingCompleted) return <Navigate to="/app" replace />;

  const missing = Math.max(0, MIN_INTERESTS - selected.length);

  const toggle = (id) => {
    setSaveError('');
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const onContinue = async () => {
    if (saving || missing > 0) return;
    setSaving(true);
    setSaveError('');
    try {
      const data = await withFreshToken(
        (token) => authApi.saveInterests(selected, token),
        { accessToken, refreshToken, dispatch },
      );
      // Completing onboarding on the stored user is what opens the rest of the app.
      dispatch(currentUserLoaded(data.user));
      navigate('/app', { replace: true });
    } catch (error) {
      setSaveError(
        error?.status === 401
          ? 'Your session has expired. Please log in again.'
          : error?.status
            ? error.message
            : 'We could not save your interests. Check your connection and try again.',
      );
      setSaving(false);
    }
  };

  const onLogout = async () => {
    await dispatch(logoutUser());
    navigate('/login');
  };

  return (
    <main className="auth-scene flex min-h-screen items-center justify-center px-4 py-8">
      <div className="auth-scene-bg" aria-hidden="true" />
      <div className="auth-scene-tint" aria-hidden="true" />
      <section className="auth-card relative z-10 w-full max-w-2xl rounded-2xl p-5 shadow-sm ring-1 ring-slate-200 sm:p-8">
        <div className="absolute right-4 top-4">
          <ThemeToggle />
        </div>
        <div className="mb-6 text-center">
          <img
            src="/friendsbook-logo-light.png"
            alt="FriendsBook"
            className="fb-logo fb-logo-light mx-auto h-16 w-auto sm:h-20"
          />
          <img
            src="/friendsbook-logo-dark.png?v=2"
            alt=""
            className="fb-logo fb-logo-dark mx-auto h-16 w-auto sm:h-20"
          />
          <h1 className="mt-3 text-2xl font-bold text-slate-900">What are you interested in?</h1>
          <p className="mt-2 text-sm text-slate-600">
            Choose at least {MIN_INTERESTS}. We use them to pick the posts and reels you see first.
          </p>
        </div>

        {checking ? (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-slate-600">
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading…
          </p>
        ) : checkError ? (
          <div className="py-8 text-center">
            <p role="alert" className="text-sm text-rose-700">{checkError}</p>
            <button
              type="button"
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              onClick={() => setAttempt((current) => current + 1)}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <div
              role="group"
              aria-label="Interests"
              className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            >
              {INTERESTS.map(({ id, label, Icon, tone }) => {
                const active = selected.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    disabled={saving}
                    className={`relative flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-4 text-center text-sm font-medium transition disabled:opacity-60 ${
                      active
                        ? 'border-transparent bg-slate-900 text-white shadow-md'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                    onClick={() => toggle(id)}
                  >
                    {active ? (
                      <span className="absolute right-2 top-2">
                        <Check className="h-4 w-4 text-white" aria-hidden="true" />
                      </span>
                    ) : null}
                    <Icon
                      className={`h-7 w-7 shrink-0 ${active ? 'text-white' : tone}`}
                      aria-hidden="true"
                    />
                    <span className="leading-tight">{label}</span>
                  </button>
                );
              })}
            </div>

            <p className="mt-5 text-center text-sm text-slate-600" aria-live="polite">
              <span className="font-semibold text-slate-900">
                {selected.length} of {INTERESTS.length} selected
              </span>
              {missing > 0 ? ` · choose ${missing} more` : ''}
            </p>
            {saveError ? (
              <p role="alert" className="mt-3 text-center text-sm text-rose-700">{saveError}</p>
            ) : null}
            <button
              type="button"
              disabled={saving || missing > 0}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
              onClick={onContinue}
            >
              {saving ? (
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {saving ? 'Saving…' : saveError ? 'Try again' : 'Continue'}
            </button>
          </>
        )}

        <p className="mt-5 text-center">
          <button
            type="button"
            className="text-sm font-medium text-slate-600 underline"
            onClick={onLogout}
          >
            Logout
          </button>
        </p>
      </section>
    </main>
  );
}

export default OnboardingPage;
