import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  CHAT_AUDIO_MAX_BYTES,
  CHAT_IMAGE_MAX_BYTES,
  CHAT_VIDEO_MAX_BYTES,
} from '../../common/constants/content.constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ChatService } from './chat.service';

@Controller('conversations')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  list(@Req() req: { user: { userId: string } }) {
    return this.chatService.listConversations(req.user.userId);
  }

  @Get('friends')
  searchFriends(
    @Req() req: { user: { userId: string } },
    @Query('q') q?: string,
  ) {
    return this.chatService.searchFriends(req.user.userId, q || '');
  }

  @Post('media')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: CHAT_IMAGE_MAX_BYTES },
    }),
  )
  uploadMedia(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.chatService.uploadChatImage(req.user.userId, file);
  }

  @Post('video')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: memoryStorage(),
      limits: { fileSize: CHAT_VIDEO_MAX_BYTES },
    }),
  )
  uploadVideo(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.chatService.uploadChatVideo(req.user.userId, file);
  }

  @Post('audio')
  @UseInterceptors(
    FileInterceptor('audio', {
      storage: memoryStorage(),
      limits: { fileSize: CHAT_AUDIO_MAX_BYTES },
    }),
  )
  uploadAudio(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file: Express.Multer.File,
    @Body('durationSeconds') durationSeconds?: string,
  ) {
    const duration =
      durationSeconds !== undefined && durationSeconds !== ''
        ? Number(durationSeconds)
        : undefined;
    return this.chatService.uploadChatAudio(
      req.user.userId,
      file,
      Number.isFinite(duration) ? duration : undefined,
    );
  }

  @Post()
  getOrCreate(
    @Req() req: { user: { userId: string } },
    @Body('friendId') friendId: string,
  ) {
    return this.chatService.getOrCreateConversation(
      req.user.userId,
      friendId,
    );
  }

  @Get(':id/messages')
  messages(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ) {
    return this.chatService.listMessages(req.user.userId, id, {
      before,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }
}
