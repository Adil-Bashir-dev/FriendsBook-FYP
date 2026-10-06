import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SendFriendRequestDto } from './dto/send-friend-request.dto';
import { FriendsService } from './friends.service';

@Controller('friends')
@UseGuards(JwtAuthGuard)
export class FriendsController {
  constructor(private readonly friendsService: FriendsService) {}

  @Post('requests')
  sendRequest(
    @Req() req: { user: { userId: string } },
    @Body() dto: SendFriendRequestDto,
  ) {
    return this.friendsService.sendRequest(req.user.userId, dto.receiverId);
  }

  @Get('requests')
  listRequests(
    @Req() req: { user: { userId: string } },
    @Query('direction') direction?: 'incoming' | 'outgoing' | 'all',
  ) {
    const normalized =
      direction === 'incoming' || direction === 'outgoing' ? direction : 'all';
    return this.friendsService.listRequests(req.user.userId, normalized);
  }

  @Post('requests/:id/accept')
  accept(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.friendsService.acceptRequest(req.user.userId, id);
  }

  @Post('requests/:id/reject')
  reject(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.friendsService.rejectRequest(req.user.userId, id);
  }

  @Delete('requests/:id')
  cancel(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.friendsService.cancelRequest(req.user.userId, id);
  }

  @Get()
  listFriends(@Req() req: { user: { userId: string } }) {
    return this.friendsService.listFriends(req.user.userId);
  }

  @Delete(':userId')
  async unfriend(
    @Req() req: { user: { userId: string } },
    @Param('userId') userId: string,
  ) {
    return this.friendsService.unfriend(req.user.userId, userId);
  }
}
