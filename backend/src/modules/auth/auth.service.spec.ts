import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { MailService } from '../mail/mail.service';
import { UsersService } from '../users/users.service';
import { OTP_EXPIRY_MS } from '../../common/constants/auth.constants';
import { AuthService } from './auth.service';
import { Otp, OtpPurpose } from './schemas/otp.schema';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<Partial<UsersService>>;
  let mailService: jest.Mocked<Partial<MailService>>;
  let otpModel: {
    deleteMany: jest.Mock;
    create: jest.Mock;
    findOne: jest.Mock;
    deleteOne: jest.Mock;
  };

  const configMap: Record<string, string | number> = {
    'otp.expiresInMs': OTP_EXPIRY_MS,
    'auth.maxFailedLoginAttempts': 5,
    'auth.lockoutDurationMs': 15 * 60 * 1000,
    'jwt.accessSecret': 'test-access-secret',
    'jwt.refreshSecret': 'test-refresh-secret',
    'jwt.accessExpiresIn': '15m',
    'jwt.refreshExpiresIn': '7d',
  };

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn(),
      create: jest.fn(),
      findById: jest.fn(),
      updateById: jest.fn(),
      toPublicUser: jest.fn().mockImplementation((user) => ({
        id: user._id.toString(),
        email: user.email,
        fullName: user.fullName,
      })),
    };

    mailService = {
      sendOtpEmail: jest.fn(),
      sendWelcomeEmail: jest.fn(),
    };

    const findOneChain = {
      sort: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    otpModel = {
      deleteMany: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      findOne: jest.fn().mockReturnValue(findOneChain),
      deleteOne: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: MailService, useValue: mailService },
        {
          provide: JwtService,
          useValue: {
            signAsync: jest.fn().mockResolvedValue('signed-token'),
            verifyAsync: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => configMap[key]),
          },
        },
        { provide: getModelToken(Otp.name), useValue: otpModel },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('rejects weak passwords on register', async () => {
    await expect(
      service.register({
        fullName: 'Test User',
        email: 'test@example.com',
        password: 'weak',
        confirmPassword: 'weak',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates OTP with 10-minute expiry on register', async () => {
    usersService.findByEmail = jest.fn().mockResolvedValue(null);

    const before = Date.now();
    await service.register({
      fullName: 'Test User',
      email: 'test@example.com',
      password: 'Strong1!',
      confirmPassword: 'Strong1!',
    });

    expect(otpModel.create).toHaveBeenCalled();
    const created = otpModel.create.mock.calls[0][0];
    expect(created.purpose).toBe(OtpPurpose.REGISTRATION);
    expect(created.expiresAt.getTime() - before).toBeGreaterThanOrEqual(
      OTP_EXPIRY_MS - 1_000,
    );
    expect(created.expiresAt.getTime() - before).toBeLessThanOrEqual(
      OTP_EXPIRY_MS + 1_000,
    );
    expect(mailService.sendOtpEmail).toHaveBeenCalled();
  });

  it('rejects expired OTP', async () => {
    const findOneChain = otpModel.findOne();
    findOneChain.exec.mockResolvedValue({
      _id: 'otp1',
      email: 'test@example.com',
      code: '123456',
      purpose: OtpPurpose.REGISTRATION,
      expiresAt: new Date(Date.now() - 1000),
      fullName: 'Test User',
      passwordHash: 'hash',
    });

    await expect(
      service.verifyRegistrationOtp({
        email: 'test@example.com',
        otp: '123456',
      }),
    ).rejects.toThrow('OTP expired');
  });

  it('locks account after 5 failed login attempts for 15 minutes', async () => {
    const passwordHash = await bcrypt.hash('Strong1!', 10);
    const user = {
      _id: { toString: () => 'user1' },
      email: 'test@example.com',
      passwordHash,
      isActive: true,
      failedLoginAttempts: 4,
      lockUntil: undefined as Date | undefined,
      refreshTokenHash: undefined,
      save: jest.fn().mockResolvedValue(undefined),
    };

    usersService.findByEmail = jest.fn().mockResolvedValue(user);

    await expect(
      service.login({ email: 'test@example.com', password: 'Wrong1!' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(user.lockUntil).toBeInstanceOf(Date);
    expect(user.lockUntil!.getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000);
  });

  it('sends a reset OTP only when the email is registered', async () => {
    usersService.findByEmail = jest.fn().mockResolvedValue({
      email: 'test@example.com',
      passwordHash: 'hash',
    });

    const result = await service.forgotPassword({ email: 'test@example.com' });

    expect(otpModel.create).toHaveBeenCalled();
    expect(mailService.sendOtpEmail).toHaveBeenCalledWith(
      'test@example.com',
      expect.any(String),
      OtpPurpose.PASSWORD_RESET,
    );
    expect(result.message).toMatch(/OTP/i);
  });

  it('does not send a reset OTP when the email is not registered', async () => {
    usersService.findByEmail = jest.fn().mockResolvedValue(null);

    await expect(
      service.forgotPassword({ email: 'missing@example.com' }),
    ).rejects.toThrow('No account found with this email.');

    expect(otpModel.create).not.toHaveBeenCalled();
    expect(mailService.sendOtpEmail).not.toHaveBeenCalled();
  });
});
