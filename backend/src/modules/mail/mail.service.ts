import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OTP_EXPIRY_SECONDS } from '../../common/constants/auth.constants';

const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_EVENTS_URL = 'https://api.brevo.com/v3/smtp/statistics/events';
const REQUEST_TIMEOUT_MS = 20000;

/** Brevo did not accept an email. `retryable` only when it is safe and useful to send it again. */
export class MailDeliveryError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export type MailDeliveryState = 'delivered' | 'failed' | 'unconfirmed';

type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey =
      this.configService.get<string>('mail.brevoApiKey')?.trim() ?? '';
    if (!this.apiKey) {
      this.logger.warn(
        'BREVO_API_KEY is not set. OTP emails will be logged locally instead of sent.',
      );
    }
  }

  /**
   * The only place an email leaves the app. Throws when Brevo does not accept it.
   * Returns Brevo's message id: accepted for sending, not yet delivered.
   */
  private async deliver(email: OutgoingEmail): Promise<string | undefined> {
    const from = parseAddress(this.configService.get<string>('mail.from'));
    let response: Response;
    try {
      response = await fetch(BREVO_SEND_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'api-key': this.apiKey,
        },
        body: JSON.stringify({
          sender: from,
          // Brevo may replace a free-mail sender address; replies must still reach ours.
          replyTo: from,
          to: [{ email: email.to }],
          subject: email.subject,
          textContent: email.text,
          // Brevo requires HTML, so a text-only email is also sent as the same words in HTML.
          htmlContent: email.html ?? textAsHtml(email.text),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new MailDeliveryError(
        `Brevo could not be reached: ${error instanceof Error ? error.message : String(error)}`,
        // After a timeout Brevo may already have the email, so a retry could send it twice.
        (error as Error)?.name !== 'TimeoutError',
      );
    }
    const data = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
      messageId?: string;
    };
    if (!response.ok) {
      throw new MailDeliveryError(
        `Brevo rejected the email: HTTP ${response.status} ${data.code ?? ''} ${data.message ?? ''}`.trim(),
        response.status === 429 || response.status >= 500,
      );
    }
    return data.messageId;
  }

  /** Asks Brevo what happened to an accepted email. "delivered" can still mean the spam folder. */
  async getDeliveryState(
    messageId: string,
  ): Promise<{ state: MailDeliveryState; detail: string }> {
    const response = await fetch(
      `${BREVO_EVENTS_URL}?limit=20&messageId=${encodeURIComponent(messageId)}`,
      {
        headers: { Accept: 'application/json', 'api-key': this.apiKey },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      throw new Error(`Brevo delivery lookup: HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      events?: { event: string; reason?: string }[];
    };
    const events = data.events ?? [];
    if (events.some((e) => ['delivered', 'opened', 'clicks'].includes(e.event)))
      return { state: 'delivered', detail: 'delivered' };
    const failure = events.find((e) =>
      [
        'bounces',
        'hardBounces',
        'softBounces',
        'blocked',
        'invalid',
        'spam',
        'error',
      ].includes(e.event),
    );
    return failure
      ? {
          state: 'failed',
          detail: `${failure.event} ${failure.reason ?? ''}`.trim(),
        }
      : { state: 'unconfirmed', detail: events[0]?.event ?? 'no events yet' };
  }

  async sendOtpEmail(to: string, otp: string, purpose: string): Promise<void> {
    const subject =
      purpose === 'password_reset'
        ? 'FriendsBook - Password Reset OTP'
        : 'FriendsBook - Email Verification OTP';
    const body = `Your FriendsBook OTP is: ${otp}\n\nThis code expires in ${OTP_EXPIRY_SECONDS} seconds. If you did not request it, you can ignore this email.`;
    const heading =
      purpose === 'password_reset'
        ? 'Reset your password'
        : 'Verify your email';
    const intro =
      purpose === 'password_reset'
        ? 'Use this code to reset your FriendsBook password.'
        : 'Use this code to verify your FriendsBook email.';

    if (!this.apiKey) {
      this.logger.warn(
        `Brevo not configured. Dev OTP for ${to} (${purpose}): [OTP redacted from persistent logs — check server console once]`,
      );
      // Local/dev fallback only — do not use in production without BREVO_API_KEY.
      this.logger.log(`DEV_OTP purpose=${purpose} email=${to} code=${otp}`);
      return;
    }

    await this.deliver({
      to,
      subject,
      text: body,
      html: otpEmailHtml({ heading, intro, otp }),
    });
  }

  async sendWelcomeEmail(to: string, fullName: string): Promise<void> {
    const subject = 'Welcome to FriendsBook';
    const body = `Hi ${fullName},\n\nYour FriendsBook account has been created successfully.\n\nYou can now log in and start connecting.`;

    if (!this.apiKey) {
      this.logger.log(`Welcome email skipped (Brevo not configured) for ${to}`);
      return;
    }

    await this.deliver({
      to,
      subject,
      text: body,
    });
  }

  /**
   * Community Guidelines notice after a moderation enforcement action.
   * accepted is false when Brevo is not configured (nothing was sent); throws if sending fails.
   */
  async sendModerationNoticeEmail(
    to: string,
    notice: ModerationNotice,
  ): Promise<{ accepted: boolean; messageId?: string }> {
    if (!this.apiKey) {
      this.logger.warn('Moderation notice not sent: Brevo is not configured.');
      return { accepted: false };
    }
    const messageId = await this.deliver({
      to,
      // Same plain style as the other subjects: urgent wording looks like phishing to spam filters.
      subject: notice.accountSuspended
        ? 'FriendsBook - Your account has been suspended'
        : 'FriendsBook - Community Guidelines notice',
      text: moderationNoticeText(notice),
      html: moderationNoticeHtml(notice),
    });
    return { accepted: true, messageId };
  }
}

export type ModerationNotice = {
  fullName: string;
  /** e.g. "post", "story", "reel" */
  contentLabel: string;
  categoryLabel: string;
  explanation: string;
  contentRemoved: boolean;
  accountSuspended: boolean;
};

/** Splits MAIL_FROM ("Name <address>" or just an address) into the parts Brevo expects. */
function parseAddress(value = '') {
  const match = /^(.*)<([^<>]+)>\s*$/.exec(value.trim());
  const name = match?.[1].trim().replace(/^"(.*)"$/, '$1');
  const email = (match?.[2] ?? value).trim();
  return name ? { name, email } : { email };
}

function textAsHtml(text: string) {
  return `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function moderationNoticeText(n: ModerationNotice) {
  const lines = [
    `Hello ${n.fullName},`,
    '',
    `Your recent ${n.contentLabel} on FriendsBook did not meet our Community Guidelines.`,
    '',
    `Violation category: ${n.categoryLabel}`,
    `What we detected: ${n.explanation}`,
    '',
    n.contentRemoved
      ? `Action taken: the ${n.contentLabel} has been removed and is no longer visible to anyone.`
      : '',
    n.accountSuspended
      ? 'Your account has been temporarily suspended because of this Community Guidelines violation. While the suspension is active you cannot log in or use FriendsBook. Your friends, followers, messages and other account data have not been deleted.'
      : 'Your account remains active. Repeated or serious violations may lead to a suspension.',
    '',
    'If you believe this decision is a mistake, reply to this email to request a review. Our team will look at it and let you know the outcome.',
    '',
    'Thank you for helping keep FriendsBook a safe and respectful community.',
    'FriendsBook Moderation Team',
  ];
  return lines
    .filter((line, i, all) => !(line === '' && all[i - 1] === ''))
    .join('\n');
}

function moderationNoticeHtml(n: ModerationNotice) {
  const name = escapeHtml(n.fullName);
  const content = escapeHtml(n.contentLabel);
  const row = (label: string, value: string) => `
                <tr>
                  <td style="padding:10px 0;border-top:1px solid #e2e8f0;font-size:13px;color:#64748b;width:42%;vertical-align:top;">${label}</td>
                  <td style="padding:10px 0;border-top:1px solid #e2e8f0;font-size:14px;color:#0f172a;font-weight:600;vertical-align:top;">${value}</td>
                </tr>`;
  const status = n.accountSuspended
    ? `<div style="margin:20px 0 0;padding:14px 16px;border-radius:12px;background:#fff1f2;border:1px solid #fecdd3;">
                <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#9f1239;">Your account is temporarily suspended</p>
                <p style="margin:0;font-size:14px;line-height:1.55;color:#881337;">This is because of the Community Guidelines violation described above. While this restriction is active you cannot log in or use FriendsBook. Your friends, followers, messages and other account data have <strong>not</strong> been deleted.</p>
              </div>`
    : `<div style="margin:20px 0 0;padding:14px 16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <p style="margin:0;font-size:14px;line-height:1.55;color:#334155;">Your account remains active. Repeated or serious violations may lead to a suspension.</p>
              </div>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FriendsBook Account Notice</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#7c3aed,#4f46e5);background-color:#6d28d9;padding:22px 24px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0;font-size:13px;letter-spacing:0.16em;text-transform:uppercase;color:#ede9fe;font-weight:700;">FriendsBook</p>
              <p style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">Community Guidelines notice</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 24px 8px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#0f172a;">Hello ${name},</p>
              <p style="margin:0;font-size:15px;line-height:1.55;color:#334155;">We reviewed your recent ${content} and found that it did not meet the FriendsBook Community Guidelines.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;font-family:Arial,Helvetica,sans-serif;">${row('Violation category', escapeHtml(n.categoryLabel))}${row('What we detected', escapeHtml(n.explanation))}${row('Content', n.contentRemoved ? `Removed. The ${content} is no longer visible to anyone.` : 'Not published')}${row('Account', n.accountSuspended ? 'Temporarily suspended' : 'Active')}
              </table>
              ${status}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px 8px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 6px;font-size:15px;font-weight:700;color:#0f172a;">Think this is a mistake?</p>
              <p style="margin:0;font-size:14px;line-height:1.55;color:#475569;">You can ask us to review this decision: reply to this email with a short explanation. Our team will look at it and let you know the outcome.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px 28px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 4px;font-size:14px;line-height:1.55;color:#334155;">Thank you for helping keep FriendsBook a safe and respectful community.</p>
              <p style="margin:0;font-size:14px;font-weight:700;color:#0f172a;">FriendsBook Moderation Team</p>
            </td>
          </tr>
        </table>
        <p style="margin:14px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;">You received this email because of activity on your FriendsBook account.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function otpEmailHtml(params: { heading: string; intro: string; otp: string }) {
  const code = params.otp.replace(/[^\d]/g, '');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${params.heading}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;">
          <tr>
            <td style="padding:28px 24px 8px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0;font-size:13px;letter-spacing:0.16em;text-transform:uppercase;color:#64748b;font-weight:700;">FriendsBook</p>
              <h1 style="margin:12px 0 8px;font-size:22px;line-height:1.3;color:#0f172a;font-weight:700;">${params.heading}</h1>
              <p style="margin:0;font-size:15px;line-height:1.5;color:#475569;">${params.intro}</p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 24px 8px;">
              <table role="presentation" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                <tr>
                  <td style="padding:16px 28px;font-family:Arial,Helvetica,sans-serif;font-size:32px;line-height:1;letter-spacing:0.28em;font-weight:700;color:#0f172a;">${code}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px 28px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#334155;">This code expires in ${OTP_EXPIRY_SECONDS} seconds.</p>
              <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">If you did not request this code, you can ignore this email. Do not share it with anyone.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
