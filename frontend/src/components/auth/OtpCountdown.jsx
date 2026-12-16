/** Time left to use the OTP. Screen readers hear only the expiry, not every second. */
function OtpCountdown({ secondsLeft }) {
  if (secondsLeft === null) return null;
  return (
    <div className="text-center text-sm">
      {secondsLeft > 0 ? (
        <p role="timer" aria-live="off" className="text-slate-600">
          OTP expires in{' '}
          <span className="font-semibold tabular-nums text-slate-900">{secondsLeft}</span>{' '}
          {secondsLeft === 1 ? 'second' : 'seconds'}
        </p>
      ) : (
        <p role="alert" className="font-medium text-rose-700">
          OTP expired. Please request a new one.
        </p>
      )}
    </div>
  );
}

export default OtpCountdown;
