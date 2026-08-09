import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile, VerifyCallback } from 'passport-google-oauth20';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    const clientID = configService.get<string>('google.clientId') ?? '';
    const clientSecret = configService.get<string>('google.clientSecret') ?? '';
    const callbackURL =
      configService.get<string>('google.callbackUrl') ??
      'http://localhost:3000/api/auth/google/callback';

    super({
      clientID: clientID || 'unimplemented-google-client-id',
      clientSecret: clientSecret || 'unimplemented-google-client-secret',
      callbackURL,
      scope: ['email', 'profile'],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): void {
    const email = profile.emails?.[0]?.value;
    if (!email) {
      done(new Error('Google account email is required'), undefined);
      return;
    }

    done(null, {
      googleId: profile.id,
      email,
      fullName: profile.displayName || email.split('@')[0],
      profilePicture: profile.photos?.[0]?.value,
    });
  }
}
