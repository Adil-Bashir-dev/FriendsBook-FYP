import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AuthLayout from '../components/auth/AuthLayout';
import OtpCountdown from '../components/auth/OtpCountdown';
import { OTP_EXPIRY_SECONDS, OTP_LENGTH } from '../constants/auth';
import {
  clearAuthMessages,
  resendOtp,
  verifyOtp,
} from '../features/auth/authSlice';
import { useOtpCountdown } from '../utils/useOtpCountdown';

function VerifyOtpPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { status, resendStatus, error, info, pendingEmail, otpExpiresAt } = useSelector(
    (state) => state.auth,
  );
  const secondsLeft = useOtpCountdown(otpExpiresAt);
  const [otp, setOtp] = useState('');
  const resending = resendStatus === 'loading';

  // Drop the register success banner so only a real resend response shows here.
  useEffect(() => {
    dispatch(clearAuthMessages());
  }, [dispatch]);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!pendingEmail) return;
    dispatch(clearAuthMessages());
    const result = await dispatch(verifyOtp({ email: pendingEmail, otp }));
    if (verifyOtp.fulfilled.match(result)) {
      navigate('/login');
    }
  };

  const onResend = async (event) => {
    event.preventDefault();
    if (!pendingEmail || resending) return;
    dispatch(clearAuthMessages());
    await dispatch(
      resendOtp({ email: pendingEmail, purpose: 'registration' }),
    );
  };

  return (
    <AuthLayout
      title="Verify email"
      subtitle={
        pendingEmail
          ? `Enter the ${OTP_LENGTH}-digit OTP sent to ${pendingEmail}. OTP expires in ${OTP_EXPIRY_SECONDS} seconds.`
          : 'Start from the registration page to receive an OTP.'
      }
    >
      <Alert type="error" message={error} />
      <Alert type="success" message={info} />

      {!pendingEmail ? (
        <Link
          to="/register"
          className="block w-full rounded-lg bg-slate-900 px-3 py-2 text-center text-sm font-medium text-white"
        >
          Go to registration
        </Link>
      ) : (
        <form className="space-y-3" onSubmit={onSubmit}>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-[0.4em]"
            inputMode="numeric"
            maxLength={OTP_LENGTH}
            value={otp}
            onChange={(e) =>
              setOtp(e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))
            }
            placeholder="••••••"
            required
          />
          <OtpCountdown secondsLeft={secondsLeft} />
          <button
            type="submit"
            disabled={status === 'loading' || otp.length !== OTP_LENGTH || secondsLeft === 0}
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {status === 'loading' ? 'Verifying…' : 'Verify OTP'}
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

export default VerifyOtpPage;
