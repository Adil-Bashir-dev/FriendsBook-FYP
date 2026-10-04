import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { STORY_VIDEO_MAX_BYTES } from '../../common/constants/content.constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { StoriesService } from './stories.service';

@Controller('stories')
@UseGuards(JwtAuthGuard)
export class StoriesController {
  constructor(private readonly storiesService: StoriesService) {}

  @Get()
  list(@Req() req: { user: { userId: string } }) {
    return this.storiesService.listStoryRings(req.user.userId);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('media', {
      storage: memoryStorage(),
      limits: { fileSize: STORY_VIDEO_MAX_BYTES },
    }),
  )
  create(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file: Express.Multer.File,
    @Body('caption') caption?: string,
    @Body('durationSeconds') durationSeconds?: string,
    @Body('backgroundColor') backgroundColor?: string,
  ) {
    const duration =
      durationSeconds !== undefined && durationSeconds !== ''
        ? Number(durationSeconds)
        : undefined;
    return this.storiesService.createStory(req.user.userId, file, {
      caption,
      durationSeconds: Number.isFinite(duration) ? duration : undefined,
      backgroundColor,
    });
  }

  @Delete(':id')
  remove(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.storiesService.deleteStory(req.user.userId, id);
  }

  @Post(':id/like')
  like(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.storiesService.likeStory(req.user.userId, id);
  }

  @Get(':id/viewers')
  viewers(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.storiesService.listViewers(req.user.userId, id);
  }

  @Get(':id')
  getOne(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.storiesService.getStoryAndRecordView(req.user.userId, id);
  }
}
