import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { Model } from 'mongoose';
import {
  MS_PER_MINUTE,
  OTP_EXPIRY_MS,
  OTP_LENGTH,
  OTP_RECORD_GRACE_MS,
} from '../../common/constants/auth.constants';
import {
  isStrongPassword,
  PASSWORD_RULE_MESSAGE,
} from '../../common/utils/password.util';
import { MailService } from '../mail/mail.service';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { Otp, OtpDocument, OtpPurpose } from './schemas/otp.schema';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly bcryptRounds = 10;

  constructor(
    private readonly usersService: UsersService,
    private readonly mailService: MailService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectModel(Otp.name) private readonly otpModel: Model<OtpDocument>,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();

    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    if (!isStrongPassword(dto.password)) {
      throw new BadRequestException(PASSWORD_RULE_MESSAGE);
    }

    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.bcryptRounds);
    await this.createAndSendOtp({
      email,
      purpose: OtpPurpose.REGISTRATION,
      fullName: dto.fullName.trim(),
      passwordHash,
    });

    return {
      message: 'OTP sent to email. Please verify.',
      email,
      otpExpiresInSeconds: this.getOtpExpirySeconds(),
    };
  }

  async verifyRegistrationOtp(dto: VerifyOtpDto) {
    const email = dto.email.toLowerCase().trim();
    const otpDoc = await this.getValidOtp(email, dto.otp, OtpPurpose.REGISTRATION);

    if (!otpDoc.fullName || !otpDoc.passwordHash) {
      throw new BadRequestException(
        'Registration data missing. Please register again.',
      );
    }

    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      await this.otpModel.deleteMany({ email, purpose: OtpPurpose.REGISTRATION });
      throw new ConflictException('Email already registered');
    }

    const user = await this.usersService.create({
      fullName: otpDoc.fullName,
      email,
      passwordHash: otpDoc.passwordHash,
      role: 'user',
      isActive: true,
      interests: [],
      failedLoginAttempts: 0,
    });

    await this.otpModel.deleteMany({ email, purpose: OtpPurpose.REGISTRATION });
    await this.mailService.sendWelcomeEmail(email, user.fullName);
    this.logger.log(`AUTH_EVENT type=register_success email=${email}`);

    // UC-1 redirects to login after account creation.
    // Tokens are not issued here to match that flow.
    return {
      message: 'Account created successfully. Please log in.',
      email: user.email,
    };
  }

  async resendOtp(dto: ResendOtpDto) {
    const email = dto.email.toLowerCase().trim();
    let message = 'OTP resent successfully.';

    if (dto.purpose === OtpPurpose.REGISTRATION) {
      const pending = await this.otpModel
        .findOne({ email, purpose: OtpPurpose.REGISTRATION })
        .sort({ createdAt: -1 })
        .exec();

      if (!pending?.fullName || !pending.passwordHash) {
        throw new BadRequestException(
          'No pending registration found. Please register again.',
        );
      }

      await this.createAndSendOtp({
        email,
        purpose: OtpPurpose.REGISTRATION,
        fullName: pending.fullName,
        passwordHash: pending.passwordHash,
      });
      this.logger.log(`AUTH_EVENT type=otp_resent purpose=registration email=${email}`);
    } else {
      const user = await this.usersService.findByEmail(email);
      if (!user) {
        throw new BadRequestException('No account found with this email.');
      } else {
        await this.createAndSendOtp({
          email,
          purpose: OtpPurpose.PASSWORD_RESET,
        });
        this.logger.log(
          `AUTH_EVENT type=otp_resent purpose=password_reset email=${email}`,
        );
      }
    }

    return {
      message,
      otpExpiresInSeconds: this.getOtpExpirySeconds(),
    };
  }

  async login(dto: LoginDto, ip?: string) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.usersService.findByEmail(email);

    if (!user) {
      this.logger.warn(
        `AUTH_EVENT type=login_failed reason=unknown_email email=${email} ip=${ip ?? 'n/a'}`,
      );
      throw new UnauthorizedException('Incorrect email or password.');
    }

    this.assertAccountAccessible(user);

    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'This account uses Google sign-in. Please continue with Google.',
      );
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      await this.registerFailedLogin(user, ip);
      throw new UnauthorizedException('Incorrect email or password.');
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    const tokens = await this.issueTokens(user);
    user.refreshTokenHash = await bcrypt.hash(tokens.refreshToken, this.bcryptRounds);
    await user.save();

    this.logger.log(
      `AUTH_EVENT type=login_success userId=${user._id.toString()} ip=${ip ?? 'n/a'}`,
    );

    return {
      message: 'Login successful',
      user: this.usersService.toSelfUser(user),
      ...tokens,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.usersService.findByEmail(email);

    if (!user) {
      throw new BadRequestException('No account found with this email.');
    }

    if (!user.passwordHash) {
      throw new BadRequestException(
        'This account uses Google sign-in and does not have a password to reset.',
      );
    }

    await this.createAndSendOtp({
      email,
      purpose: OtpPurpose.PASSWORD_RESET,
    });
    this.logger.log(`AUTH_EVENT type=password_reset_requested email=${email}`);

    return {
      message:
        'If the email is registered, an OTP has been sent for password reset.',
      otpExpiresInSeconds: this.getOtpExpirySeconds(),
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const email = dto.email.toLowerCase().trim();

    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    if (!isStrongPassword(dto.newPassword)) {
      throw new BadRequestException(PASSWORD_RULE_MESSAGE);
    }

    await this.getValidOtp(email, dto.otp, OtpPurpose.PASSWORD_RESET);

    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new BadRequestException('User not found');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, this.bcryptRounds);
    user.refreshTokenHash = undefined;
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    await user.save();
    await this.otpModel.deleteMany({ email, purpose: OtpPurpose.PASSWORD_RESET });

    this.logger.log(
      `AUTH_EVENT type=password_reset_success userId=${user._id.toString()}`,
    );

    return { message: 'Password updated successfully. Please log in.' };
  }

  async refresh(dto: RefreshTokenDto) {
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret');
    if (!refreshSecret) {
      throw new UnauthorizedException('Authentication is not configured');
    }

    let payload: { sub: string };
    try {
      payload = await this.jwtService.verifyAsync(dto.refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user?.refreshTokenHash) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const matches = await bcrypt.compare(dto.refreshToken, user.refreshTokenHash);
    if (!matches) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    this.assertAccountAccessible(user);
    const tokens = await this.issueTokens(user);
    user.refreshTokenHash = await bcrypt.hash(tokens.refreshToken, this.bcryptRounds);
    await user.save();

    return {
      message: 'Token refreshed',
      ...tokens,
    };
  }

  async logout(userId: string, ip?: string) {
    await this.usersService.updateById(userId, { refreshTokenHash: undefined });
    this.logger.log(`AUTH_EVENT type=logout userId=${userId} ip=${ip ?? 'n/a'}`);
    return { message: 'Logged out successfully' };
  }

  async validateGoogleProfile(profile: {
    googleId: string;
    email: string;
    fullName: string;
    profilePicture?: string;
  }) {
    const email = profile.email.toLowerCase().trim();
    let user = await this.usersService.findByGoogleId(profile.googleId);

    if (!user) {
      user = await this.usersService.findByEmail(email);
      if (user) {
        // Link Google account to existing email account
        user.googleId = profile.googleId;
        if (!user.profilePicture && profile.profilePicture) {
          user.profilePicture = profile.profilePicture;
        }
        await user.save();
      } else {
        user = await this.usersService.create({
          fullName: profile.fullName,
          email,
          googleId: profile.googleId,
          profilePicture: profile.profilePicture,
          role: 'user',
          isActive: true,
          interests: [],
          failedLoginAttempts: 0,
        });
        await this.mailService.sendWelcomeEmail(email, user.fullName);
      }
    }

    this.assertAccountAccessible(user);
    const tokens = await this.issueTokens(user);
    user.refreshTokenHash = await bcrypt.hash(tokens.refreshToken, this.bcryptRounds);
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    await user.save();

    this.logger.log(
      `AUTH_EVENT type=google_login_success userId=${user._id.toString()}`,
    );

    return {
      user: this.usersService.toSelfUser(user),
      ...tokens,
    };
  }

  private async createAndSendOtp(params: {
    email: string;
    purpose: OtpPurpose;
    fullName?: string;
    passwordHash?: string;
  }) {
    // OTP_LENGTH-digit numeric code (currently 6).
    const min = 10 ** (OTP_LENGTH - 1);
    const max = 10 ** OTP_LENGTH;
    const code = randomInt(min, max).toString();

    await this.otpModel.deleteMany({
      email: params.email,
      purpose: params.purpose,
    });

    const otpDoc = await this.otpModel.create({
      email: params.email,
      code,
      purpose: params.purpose,
      expiresAt: this.newOtpRecordExpiry(),
      fullName: params.fullName,
      passwordHash: params.passwordHash,
    });

    await this.mailService.sendOtpEmail(params.email, code, params.purpose);

    // The validity period starts once the code is on its way, not while it is being sent.
    await this.otpModel.updateOne(
      { _id: otpDoc._id },
      { $set: { expiresAt: this.newOtpRecordExpiry() } },
    );
  }

  /** When MongoDB may delete the record: the end of the code's validity plus the grace period. */
  private newOtpRecordExpiry() {
    return new Date(Date.now() + this.getOtpExpiryMs() + OTP_RECORD_GRACE_MS);
  }

  private async getValidOtp(email: string, code: string, purpose: OtpPurpose) {
    const otpDoc = await this.otpModel
      .findOne({ email, purpose })
      .sort({ createdAt: -1 })
      .exec();

    if (!otpDoc) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    // The record stays so that a new code can still be requested for a pending registration.
    if (otpDoc.expiresAt.getTime() - OTP_RECORD_GRACE_MS <= Date.now()) {
      throw new BadRequestException('OTP expired. Please request a new one.');
    }

    if (otpDoc.code !== code) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    return otpDoc;
  }

  private assertAccountAccessible(user: UserDocument) {
    if (user.suspendedAt) {
      throw new ForbiddenException({
        message:
          'Your account has been temporarily suspended for violating the FriendsBook Community Guidelines. You cannot log in while the suspension is active. Check your email for details and how to request a review.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }
    if (!user.isActive) {
      throw new ForbiddenException('This user is unavailable.');
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      const minutesLeft = Math.ceil(
        (user.lockUntil.getTime() - Date.now()) / MS_PER_MINUTE,
      );
      throw new ForbiddenException(
        `Account locked due to failed login attempts. Try again in approximately ${minutesLeft} minute(s).`,
      );
    }
  }

  private async registerFailedLogin(user: UserDocument, ip?: string) {
    const maxAttempts =
      this.configService.get<number>('auth.maxFailedLoginAttempts') ?? 5;
    const lockoutMs =
      this.configService.get<number>('auth.lockoutDurationMs') ?? 15 * 60 * 1000;

    user.failedLoginAttempts += 1;

    if (user.failedLoginAttempts >= maxAttempts) {
      user.lockUntil = new Date(Date.now() + lockoutMs);
      user.failedLoginAttempts = 0;
      await user.save();
      this.logger.warn(
        `AUTH_EVENT type=account_locked userId=${user._id.toString()} ip=${ip ?? 'n/a'}`,
      );
      throw new ForbiddenException(
        'Account locked for 15 minutes after 5 consecutive failed login attempts.',
      );
    }

    await user.save();
    this.logger.warn(
      `AUTH_EVENT type=login_failed userId=${user._id.toString()} attempts=${user.failedLoginAttempts} ip=${ip ?? 'n/a'}`,
    );
  }

  private async issueTokens(user: UserDocument) {
    const accessSecret = this.configService.get<string>('jwt.accessSecret');
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret');
    const accessExpiresIn =
      this.configService.get<string>('jwt.accessExpiresIn') ?? '15m';
    const refreshExpiresIn =
      this.configService.get<string>('jwt.refreshExpiresIn') ?? '7d';

    if (!accessSecret || !refreshSecret) {
      throw new UnauthorizedException(
        'JWT secrets are not configured. Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET in backend/.env.',
      );
    }

    const payload = { sub: user._id.toString(), role: user.role, email: user.email };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: accessSecret,
        expiresIn: accessExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
      }),
      this.jwtService.signAsync(
        { sub: user._id.toString() },
        {
          secret: refreshSecret,
          expiresIn: refreshExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
        },
      ),
    ]);

    return { accessToken, refreshToken };
  }

  private getOtpExpiryMs(): number {
    const configured = this.configService.get<number>('otp.expiresInMs');
    return configured && configured > 0 ? configured : OTP_EXPIRY_MS;
  }

  private getOtpExpirySeconds(): number {
    return Math.floor(this.getOtpExpiryMs() / 1000);
  }
}
