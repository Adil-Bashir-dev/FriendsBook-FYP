import {
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(
    @Req() req: { user: { userId: string } },
    @Query() query: ListNotificationsDto,
  ) {
    return this.notificationsService.listForUser(
      req.user.userId,
      query.limit ?? 50,
      query.skip ?? 0,
    );
  }

  @Patch('read-all')
  markAllRead(@Req() req: { user: { userId: string } }) {
    return this.notificationsService.markAllRead(req.user.userId);
  }

  @Patch(':id/read')
  markOneRead(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.notificationsService.markOneRead(req.user.userId, id);
  }

  @Delete()
  clearAll(@Req() req: { user: { userId: string } }) {
    return this.notificationsService.clearAll(req.user.userId);
  }
}
