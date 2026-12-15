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
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  AllowBeforeOnboarding,
  JwtAuthGuard,
} from '../auth/guards/jwt-auth.guard';
import { IMAGE_MAX_BYTES, IMAGE_MIME_TYPES } from '../../common/constants/content.constants';
import { isPublicProfile } from '../../common/constants/interest.constants';
import { FriendsService } from '../friends/friends.service';
import { MediaService } from '../media/media.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { ChangePasswordDto } from './dto/change-password.dto';
import { SearchUsersDto } from './dto/search-users.dto';
import { UpdateInterestsDto } from './dto/update-interests.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateVisibilityDto } from './dto/update-visibility.dto';
import { UserDocument } from './schemas/user.schema';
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
  @AllowBeforeOnboarding()
  async getMe(@Req() req: { user: { userId: string } }) {
    const user = await this.usersService.findById(req.user.userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.usersService.toSelfUser(user);
  }

  /** Saves the onboarding interests and unlocks the rest of the API. */
  @Put('me/interests')
  @AllowBeforeOnboarding()
  async updateInterests(
    @Req() req: { user: { userId: string } },
    @Body() dto: UpdateInterestsDto,
  ) {
    const user = await this.usersService.completeOnboarding(
      req.user.userId,
      dto.interests,
    );
    return {
      message: 'Interests saved.',
      user: this.usersService.toSelfUser(user),
    };
  }

  @Patch('me/visibility')
  async updateVisibility(
    @Req() req: { user: { userId: string } },
    @Body() dto: UpdateVisibilityDto,
  ) {
    const userId = req.user.userId;
    const user = await this.usersService.setVisibility(userId, dto.visibility);
    await this.broadcastUser(user);

    const allowed = await this.friendsService.getContentAudienceIds(userId);
    allowed.push(userId);
    const others = this.notificationsGateway
      .onlineUserIds()
      .filter((id) => !allowed.includes(id));
    this.notificationsGateway.emitToUsers(allowed, 'profile:visibility', {
      userId,
      canView: true,
    });
    this.notificationsGateway.emitToUsers(others, 'profile:visibility', {
      userId,
      canView: isPublicProfile(user),
    });
    return {
      message: isPublicProfile(user)
        ? 'Your profile is now public.'
        : 'Your profile is now private.',
      user: this.usersService.toSelfUser(user),
    };
  }

  @Patch('me')
  async updateMe(
    @Req() req: { user: { userId: string } },
    @Body() dto: UpdateProfileDto,
  ) {
    const user = await this.usersService.updateProfile(req.user.userId, dto);
    await this.broadcastUser(user);
    return {
      message: 'Profile updated.',
      user: this.usersService.toSelfUser(user),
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
    await this.broadcastUser(user);
    return {
      message: 'Profile picture updated.',
      user: this.usersService.toSelfUser(user),
    };
  }

  /** Back to initials everywhere. Removing when there is no picture is not an error. */
  @Delete('me/avatar')
  async removeAvatar(@Req() req: { user: { userId: string } }) {
    const current = await this.usersService.findById(req.user.userId);
    const user = await this.usersService.removeProfilePicture(req.user.userId);
    await this.mediaService.deleteStoredUpload(current?.profilePicture);
    await this.broadcastUser(user);
    return {
      message: 'Profile picture removed.',
      user: this.usersService.toSelfUser(user),
    };
  }

  @Post('me/cover')
  @UseInterceptors(
    FileInterceptor('cover', {
      storage: memoryStorage(),
      limits: { fileSize: IMAGE_MAX_BYTES },
    }),
  )
  async uploadCover(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Choose a cover photo.');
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
    const user = await this.usersService.setCoverPhoto(
      req.user.userId,
      stored.url,
    );
    await this.mediaService.deleteStoredUpload(current?.coverPhoto);
    await this.broadcastUser(user);
    return {
      message: 'Cover photo updated.',
      user: this.usersService.toSelfUser(user),
    };
  }

  /** Back to the default cover. Removing when there is none is not an error. */
  @Delete('me/cover')
  async removeCover(@Req() req: { user: { userId: string } }) {
    const current = await this.usersService.findById(req.user.userId);
    const user = await this.usersService.removeCoverPhoto(req.user.userId);
    await this.mediaService.deleteStoredUpload(current?.coverPhoto);
    await this.broadcastUser(user);
    return {
      message: 'Cover photo removed.',
      user: this.usersService.toSelfUser(user),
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
      users: await this.friendsService.presentUsers(req.user.userId, users),
    };
  }

  @Get(':id/friends')
  async listUserFriends(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.friendsService.assertCanViewProfile(req.user.userId, id);
    return this.friendsService.listFriends(id, req.user.userId);
  }

  @Get(':id/followers')
  async listFollowers(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.friendsService.assertCanViewProfile(req.user.userId, id);
    return this.friendsService.listFollowers(id, req.user.userId);
  }

  @Get(':id/following')
  async listFollowing(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.friendsService.assertCanViewProfile(req.user.userId, id);
    return this.friendsService.listFollowing(id, req.user.userId);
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

    const canView = await this.friendsService.canViewProfile(
      req.user.userId,
      id,
    );

    // A private profile can still be found and sent a friend request, but shows nothing more.
    return {
      user: this.usersService.toPublicUser(user, canView),
      relationship,
      restricted: !canView,
    };
  }

  private async broadcastUser(account: UserDocument) {
    const user = this.usersService.toPublicUser(account, true);
    const [friends, followers, following] = await Promise.all([
      this.friendsService.getFriendIds(user.id),
      this.friendsService.getFollowerIds(user.id),
      this.friendsService.getFollowingIds(user.id),
    ]);
    const allowed = [...new Set([user.id, ...friends, ...followers])];
    this.notificationsGateway.emitToUsers(allowed, 'user:updated', { user });
    // People this user follows may not be allowed to see a private profile's details.
    this.notificationsGateway.emitToUsers(
      following.filter((id) => !allowed.includes(id)),
      'user:updated',
      { user: this.usersService.toPublicUser(account) },
    );
  }
}
