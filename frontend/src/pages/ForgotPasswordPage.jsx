import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AuthLayout from '../components/auth/AuthLayout';
import { OTP_EXPIRY_MINUTES, OTP_LENGTH } from '../constants/auth';
import {
  clearAuthMessages,
  forgotPassword,
  setPendingEmail,
} from '../features/auth/authSlice';

function ForgotPasswordPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { status, error, info } = useSelector((state) => state.auth);
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!info) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearAuthMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [info, dispatch]);

  const onSubmit = async (event) => {
    event.preventDefault();
    dispatch(clearAuthMessages());
    const result = await dispatch(forgotPassword({ email }));
    if (forgotPassword.fulfilled.match(result)) {
      dispatch(setPendingEmail({ email, purpose: 'password_reset' }));
      navigate('/reset-password');
    }
  };

  return (
    <AuthLayout
      title="Forgot password"
      subtitle={`We will email a ${OTP_LENGTH}-digit OTP that expires in ${OTP_EXPIRY_MINUTES} minutes.`}
    >
      <Alert type="error" message={error} />
      <Alert type="success" message={info} />

      <form className="space-y-3" onSubmit={onSubmit}>
        <input
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          type="email"
          placeholder="Registered email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <button
          type="submit"
          disabled={status === 'loading'}
          className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {status === 'loading' ? 'Sending…' : 'Send reset OTP'}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-600">
        <Link className="font-medium text-slate-900" to="/login">
          Back to login
        </Link>
      </p>
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
