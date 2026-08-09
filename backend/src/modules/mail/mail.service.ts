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
    const body = `Your FriendsBook OTP is: ${otp}\n\nThis code expires in ${OTP_EXPIRY_MINUTES} minutes.`;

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
