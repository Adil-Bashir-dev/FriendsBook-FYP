import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';

const ALLOW_BEFORE_ONBOARDING = 'allowBeforeOnboarding';

/** Routes a signed-in user needs before choosing their interests. */
export const AllowBeforeOnboarding = () =>
  SetMetadata(ALLOW_BEFORE_ONBOARDING, true);

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!(await super.canActivate(context))) return false;

    const allowed = this.reflector.getAllAndOverride<boolean>(
      ALLOW_BEFORE_ONBOARDING,
      [context.getHandler(), context.getClass()],
    );
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { onboardingCompleted?: boolean } }>();
    if (!allowed && !user?.onboardingCompleted) {
      throw new ForbiddenException({
        message: 'Choose your interests to continue.',
        code: 'ONBOARDING_REQUIRED',
      });
    }
    return true;
  }
}
