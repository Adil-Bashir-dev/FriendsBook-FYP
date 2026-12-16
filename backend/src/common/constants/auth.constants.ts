/** How long a registration or password-reset OTP can be used. */
export const OTP_EXPIRY_SECONDS = 60;
export const OTP_EXPIRY_MS = OTP_EXPIRY_SECONDS * 1000;
/**
 * How long the record is kept after its code has expired. It also holds the pending
 * registration, which "Resend OTP" still needs then; the code itself is never accepted.
 */
export const OTP_RECORD_GRACE_MS = 9 * 60 * 1000;
export const OTP_LENGTH = 6;

/** Milliseconds in one minute (used for lockout countdown display, not OTP). */
export const MS_PER_MINUTE = 60_000;
