import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModerationService } from './moderation.service';

@Controller('moderation')
@UseGuards(JwtAuthGuard)
export class ModerationController {
  constructor(private readonly moderationService: ModerationService) {}

  @Get('status/:contentId')
  getStatus(
    @Req() req: { user: { userId: string } },
    @Param('contentId') contentId: string,
  ) {
    return this.moderationService.getStatusForUser(contentId, req.user.userId);
  }
}
