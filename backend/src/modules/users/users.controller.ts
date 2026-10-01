import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FriendsService } from '../friends/friends.service';
import { SearchUsersDto } from './dto/search-users.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
  ) {}

  @Get('me')
  async getMe(@Req() req: { user: { userId: string } }) {
    const user = await this.usersService.findById(req.user.userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.usersService.toPublicUser(user);
  }

  @Patch('me')
  async updateMe(
    @Req() req: { user: { userId: string } },
    @Body() dto: UpdateProfileDto,
  ) {
    const user = await this.usersService.updateProfile(req.user.userId, dto);
    return {
      message: 'Profile updated.',
      user: this.usersService.toPublicUser(user),
    };
  }

  @Get('search')
  async search(
    @Req() req: { user: { userId: string } },
    @Query() query: SearchUsersDto,
  ) {
    const limit = query.limit ? parseInt(query.limit, 10) : 20;
    const users = await this.usersService.searchByNameOrEmail(
      query.q,
      req.user.userId,
      Number.isFinite(limit) ? limit : 20,
    );
    return {
      users: users.map((u) => this.usersService.toPublicUser(u)),
    };
  }

  @Get(':id/followers')
  listFollowers(@Param('id') id: string) {
    return this.friendsService.listFollowers(id);
  }

  @Get(':id/following')
  listFollowing(@Param('id') id: string) {
    return this.friendsService.listFollowing(id);
  }

  @Post(':id/follow')
  follow(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.friendsService.follow(req.user.userId, id);
  }

  @Delete(':id/follow')
  unfollow(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.friendsService.unfollow(req.user.userId, id);
  }

  @Get(':id')
  async getById(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const user = await this.usersService.findById(id);
    if (!user || !user.isActive) {
      throw new NotFoundException('This user is unavailable.');
    }

    const relationship = await this.friendsService.getRelationshipState(
      req.user.userId,
      id,
    );

    return {
      user: this.usersService.toPublicUser(user),
      relationship,
    };
  }
}
