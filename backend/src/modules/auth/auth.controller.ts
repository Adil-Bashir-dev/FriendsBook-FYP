import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { GoogleAuthGuard } from './guards/google-auth.guard';
import { AllowBeforeOnboarding, JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-otp')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyRegistrationOtp(dto);
  }

  @Post('resend-otp')
  resendOtp(@Body() dto: ResendOtpDto) {
    return this.authService.resendOtp(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, req.ip);
  }

  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  @UseGuards(JwtAuthGuard)
  @AllowBeforeOnboarding()
  @Post('logout')
  logout(@Req() req: Request & { user: { userId: string } }) {
    return this.authService.logout(req.user.userId, req.ip);
  }

  @UseGuards(GoogleAuthGuard)
  @Get('google')
  googleAuth() {
    // Guard redirects to Google
    return;
  }

  @UseGuards(GoogleAuthGuard)
  @Get('google/callback')
  async googleCallback(
    @Req()
    req: Request & {
      user: {
        googleId: string;
        email: string;
        fullName: string;
        profilePicture?: string;
      };
    },
    @Res() res: Response,
  ) {
    const frontendUrl = this.configService.get<string>('frontendUrl');
    let result: Awaited<ReturnType<AuthService['validateGoogleProfile']>>;
    try {
      result = await this.authService.validateGoogleProfile(req.user);
    } catch (error) {
      // A suspended account gets no tokens; send it back to the login page with the notice.
      const body = (error as { getResponse?: () => unknown })?.getResponse?.();
      if (
        (body as { code?: string } | undefined)?.code === 'ACCOUNT_SUSPENDED'
      ) {
        const loginUrl = new URL('/login', frontendUrl);
        loginUrl.searchParams.set('notice', 'suspended');
        return res.redirect(loginUrl.toString());
      }
      throw error;
    }
    const redirectUrl = new URL('/auth/google/callback', frontendUrl);
    redirectUrl.searchParams.set('accessToken', result.accessToken);
    redirectUrl.searchParams.set('refreshToken', result.refreshToken);
    return res.redirect(redirectUrl.toString());
  }
}
