import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AuthLayout from '../components/auth/AuthLayout';
import { clearAuthMessages, registerUser } from '../features/auth/authSlice';
import { getGoogleAuthUrl } from '../services/api';

function RegisterPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { status, error, info } = useSelector((state) => state.auth);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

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
    const result = await dispatch(registerUser(form));
    if (registerUser.fulfilled.match(result)) {
      navigate('/verify-otp');
    }
  };

  return (
    <AuthLayout
      title="Create account"
      subtitle="Register with email and verify using OTP."
    >
      <Alert type="error" message={error} />
      <Alert type="success" message={info} />

      <form className="space-y-3" onSubmit={onSubmit}>
        <input
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          name="fullName"
          placeholder="Full name"
          value={form.fullName}
          onChange={onChange}
          required
        />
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
        <input
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          type="password"
          name="confirmPassword"
          placeholder="Confirm password"
          value={form.confirmPassword}
          onChange={onChange}
          required
        />
        <button
          type="submit"
          disabled={status === 'loading'}
          className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {status === 'loading' ? 'Creating…' : 'Create account'}
        </button>
      </form>

      <a
        href={getGoogleAuthUrl()}
        className="mt-3 flex w-full items-center justify-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
      >
        Sign up with Google
      </a>

      <p className="mt-4 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link className="font-medium text-slate-900" to="/login">
          Login
        </Link>
      </p>
    </AuthLayout>
  );
}

export default RegisterPage;
