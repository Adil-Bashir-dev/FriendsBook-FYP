import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AuthLayout from '../components/auth/AuthLayout';
import OtpCountdown from '../components/auth/OtpCountdown';
import { OTP_LENGTH } from '../constants/auth';
import {
  clearAuthMessages,
  resendOtp,
  resetPassword,
} from '../features/auth/authSlice';
import { useOtpCountdown } from '../utils/useOtpCountdown';

function ResetPasswordPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { status, resendStatus, error, info, pendingEmail, otpExpiresAt } = useSelector(
    (state) => state.auth,
  );
  const secondsLeft = useOtpCountdown(otpExpiresAt);
  const [form, setForm] = useState({
    otp: '',
    newPassword: '',
    confirmPassword: '',
  });
  const resending = resendStatus === 'loading';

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
    if (!pendingEmail) return;
    dispatch(clearAuthMessages());
    const result = await dispatch(
      resetPassword({
        email: pendingEmail,
        otp: form.otp,
        newPassword: form.newPassword,
        confirmPassword: form.confirmPassword,
      }),
    );
    if (resetPassword.fulfilled.match(result)) {
      navigate('/login');
    }
  };

  const onResend = async (event) => {
    event.preventDefault();
    if (!pendingEmail || resending) return;
    dispatch(clearAuthMessages());
    await dispatch(
      resendOtp({ email: pendingEmail, purpose: 'password_reset' }),
    );
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle={
        pendingEmail
          ? `Enter the OTP sent to ${pendingEmail} and choose a new password.`
          : 'Request a password reset OTP first.'
      }
    >
      <Alert type="error" message={error} />
      <Alert type="success" message={info} />

      {!pendingEmail ? (
        <Link
          to="/forgot-password"
          className="block w-full rounded-lg bg-slate-900 px-3 py-2 text-center text-sm font-medium text-white"
        >
          Request reset OTP
        </Link>
      ) : (
        <form className="space-y-3" onSubmit={onSubmit}>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-[0.4em]"
            name="otp"
            inputMode="numeric"
            maxLength={OTP_LENGTH}
            value={form.otp}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                otp: e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH),
              }))
            }
            placeholder="••••••"
            required
          />
          <OtpCountdown secondsLeft={secondsLeft} />
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            type="password"
            name="newPassword"
            placeholder="New password"
            value={form.newPassword}
            onChange={onChange}
            required
          />
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            type="password"
            name="confirmPassword"
            placeholder="Confirm new password"
            value={form.confirmPassword}
            onChange={onChange}
            required
          />
          <button
            type="submit"
            disabled={status === 'loading' || secondsLeft === 0}
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {status === 'loading' ? 'Updating…' : 'Update password'}
          </button>
        </form>
      )}

      {pendingEmail ? (
        <button
          type="button"
          onClick={onResend}
          disabled={resending}
          className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-60"
        >
          {resending ? 'Sending…' : 'Resend OTP'}
        </button>
      ) : null}
    </AuthLayout>
  );
}

export default ResetPasswordPage;
