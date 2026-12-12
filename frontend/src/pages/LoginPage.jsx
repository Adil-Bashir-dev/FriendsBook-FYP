import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AuthLayout from '../components/auth/AuthLayout';
import { clearAuthMessages, loginUser } from '../features/auth/authSlice';
import { getGoogleAuthUrl } from '../services/api';

function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { status, error, info } = useSelector((state) => state.auth);
  const [form, setForm] = useState({ email: '', password: '' });
  const [searchParams] = useSearchParams();
  // Set when a live session was ended by a suspension, or by the Google sign-in redirect.
  const [accountNotice] = useState(() => {
    const stored = sessionStorage.getItem('fb_account_notice');
    if (stored) sessionStorage.removeItem('fb_account_notice');
    if (stored) return stored;
    return searchParams.get('notice') === 'suspended'
      ? 'Your account has been temporarily suspended for violating the FriendsBook Community Guidelines. You cannot log in while the suspension is active. Check your email for details and how to request a review.'
      : '';
  });
  const suspended = Boolean(error && /suspended/i.test(error));

  useEffect(() => {
    if (!info) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearAuthMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [info, dispatch]);

  const onChange = (event) => {
    setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    dispatch(clearAuthMessages());
    const result = await dispatch(loginUser(form));
    if (loginUser.fulfilled.match(result)) {
      navigate('/app');
    }
  };

  return (
    <AuthLayout title="Login" subtitle="Sign in with email/password or Google.">
      <Alert type="warning" message={accountNotice} persistent />
      <Alert type="error" message={error} persistent={suspended} />
      <Alert type="success" message={info} />

      <form className="space-y-3" onSubmit={onSubmit}>
        <input
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          type="email"
          name="email"
          placeholder="Email"
          value={form.email}
          onChange={onChange}
          required
        />
        <input
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          type="password"
          name="password"
          placeholder="Password"
          value={form.password}
          onChange={onChange}
          required
        />
        <div className="text-right">
          <Link className="text-sm text-slate-600 hover:text-slate-900" to="/forgot-password">
            Forgot password?
          </Link>
        </div>
        <button
          type="submit"
          disabled={status === 'loading'}
          className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {status === 'loading' ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <a
        href={getGoogleAuthUrl()}
        className="mt-3 flex w-full items-center justify-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
      >
        Sign in with Google
      </a>

      <p className="mt-4 text-center text-sm text-slate-600">
        New here?{' '}
        <Link className="font-medium text-slate-900" to="/register">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}

export default LoginPage;
