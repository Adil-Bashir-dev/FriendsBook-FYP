import { useState } from 'react';
import { Globe, Lock } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { withFreshToken } from '../../features/marketplace/freshToken';
import { authApi } from '../../services/api';

const OPTIONS = [
  {
    value: 'public',
    label: 'Public',
    Icon: Globe,
    detail: 'Anyone can discover your profile and eligible posts.',
  },
  {
    value: 'private',
    label: 'Private',
    Icon: Lock,
    detail: 'Only your accepted friends and followers can access your profile and posts.',
  },
];

/** The one privacy setting of an account: it covers the profile and everything posted on it. */
function VisibilityControl({ value, onChanged }) {
  const dispatch = useDispatch();
  const { accessToken, refreshToken } = useSelector((state) => state.auth);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const shown = pending || value;

  const choose = async (next) => {
    if (pending || next === value) return;
    setPending(next);
    setError('');
    try {
      const data = await withFreshToken(
        (token) => authApi.setVisibility(next, token),
        { accessToken, refreshToken, dispatch },
      );
      onChanged(data.user);
    } catch (failure) {
      setError(failure?.status ? failure.message : 'Could not change this. Please try again.');
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="relative ml-auto w-52 rounded-2xl bg-white p-2 text-right sm:absolute sm:right-5 sm:top-5 sm:z-10">
      <div
        role="group"
        aria-label="Profile visibility"
        className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1"
      >
        {OPTIONS.map(({ value: option, label, Icon }) => {
          const active = shown === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              disabled={Boolean(pending)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-60 ${
                active ? 'bg-slate-900 text-white' : 'text-slate-700'
              }`}
              onClick={() => choose(option)}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-slate-500" aria-live="polite">
        {OPTIONS.find((option) => option.value === shown)?.detail}
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-rose-700">{error}</p>
      ) : null}
    </div>
  );
}

export default VisibilityControl;
