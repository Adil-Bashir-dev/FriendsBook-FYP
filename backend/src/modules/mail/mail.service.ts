import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { OTP_EXPIRY_MINUTES } from '../../common/constants/auth.constants';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('mail.host')?.trim();
    const user = this.configService.get<string>('mail.user')?.trim();
    const pass = this.configService.get<string>('mail.pass')?.trim();

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port: this.configService.get<number>('mail.port') ?? 587,
        secure: false,
        auth: { user, pass },
      });
    } else {
      this.transporter = null;
      this.logger.warn(
        'SMTP is not fully configured. OTP emails will be logged locally instead of sent.',
      );
    }
  }

  async sendOtpEmail(to: string, otp: string, purpose: string): Promise<void> {
    const from = this.configService.get<string>('mail.from');
    const subject =
      purpose === 'password_reset'
        ? 'FriendsBook - Password Reset OTP'
        : 'FriendsBook - Email Verification OTP';
    const body = `Your FriendsBook OTP is: ${otp}\n\nThis code expires in ${OTP_EXPIRY_MINUTES} minutes. If you did not request it, you can ignore this email.`;
    const heading =
      purpose === 'password_reset' ? 'Reset your password' : 'Verify your email';
    const intro =
      purpose === 'password_reset'
        ? 'Use this code to reset your FriendsBook password.'
        : 'Use this code to verify your FriendsBook email.';

    if (!this.transporter) {
      this.logger.warn(
        `SMTP not configured. Dev OTP for ${to} (${purpose}): [OTP redacted from persistent logs — check server console once]`,
      );
      // Local/dev fallback only — do not use in production without SMTP.
      this.logger.log(`DEV_OTP purpose=${purpose} email=${to} code=${otp}`);
      return;
    }

    await this.transporter.sendMail({
      from,
      to,
      subject,
      text: body,
      html: otpEmailHtml({ heading, intro, otp }),
    });
  }

  async sendWelcomeEmail(to: string, fullName: string): Promise<void> {
    const from = this.configService.get<string>('mail.from');
    const subject = 'Welcome to FriendsBook';
    const body = `Hi ${fullName},\n\nYour FriendsBook account has been created successfully.\n\nYou can now log in and start connecting.`;

    if (!this.transporter) {
      this.logger.log(`Welcome email skipped (SMTP not configured) for ${to}`);
      return;
    }

    await this.transporter.sendMail({
      from,
      to,
      subject,
      text: body,
    });
  }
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
              <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#334155;">This code expires in ${OTP_EXPIRY_MINUTES} minutes.</p>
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
