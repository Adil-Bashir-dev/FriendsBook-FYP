import {
  BadRequestException,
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IMAGE_MAX_BYTES, IMAGE_MIME_TYPES } from '../../common/constants/content.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { ChangePasswordDto } from './dto/change-password.dto';
import { SearchUsersDto } from './dto/search-users.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly friendsService: FriendsService,
    private readonly mediaService: MediaService,
    private readonly notificationsGateway: NotificationsGateway,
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
    const publicUser = this.usersService.toPublicUser(user);
    await this.broadcastUser(publicUser);
    return {
      message: 'Profile updated.',
      user: publicUser,
    };
  }

  @Patch('me/password')
  changePassword(
    @Req() req: { user: { userId: string } },
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(
      req.user.userId,
      dto.currentPassword,
      dto.newPassword,
      dto.confirmPassword,
    );
  }

  @Post('me/avatar')
  @UseInterceptors(
    FileInterceptor('avatar', {
      storage: memoryStorage(),
      limits: { fileSize: IMAGE_MAX_BYTES },
    }),
  )
  async uploadAvatar(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Choose a profile picture.');
    }
    const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
      throw new BadRequestException('Use a JPG, PNG, or GIF image.');
    }
    const current = await this.usersService.findById(req.user.userId);
    const [stored] = await this.mediaService.saveUploads([file], {
      allowImages: true,
      allowVideo: false,
      imageMimeTypes: IMAGE_MIME_TYPES,
      imageMaxBytes: IMAGE_MAX_BYTES,
    });
    const user = await this.usersService.updateProfile(req.user.userId, {
      profilePicture: stored.url,
    });
    if (current?.profilePicture && current.profilePicture !== stored.url) {
      await this.mediaService.deleteStoredUpload(current.profilePicture);
    }
    const publicUser = this.usersService.toPublicUser(user);
    await this.broadcastUser(publicUser);
    return { message: 'Profile picture updated.', user: publicUser };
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

  @Get(':id/friends')
  listUserFriends(@Param('id') id: string) {
    return this.friendsService.listFriends(id);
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

  private async broadcastUser(user: { id: string }) {
    const [friends, followers, following] = await Promise.all([
      this.friendsService.getFriendIds(user.id),
      this.friendsService.getFollowerIds(user.id),
      this.friendsService.getFollowingIds(user.id),
    ]);
    const audience = [
      ...new Set([user.id, ...friends, ...followers, ...following]),
    ];
    this.notificationsGateway.emitToUsers(audience, 'user:updated', { user });
  }
}
