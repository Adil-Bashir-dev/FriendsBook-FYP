import {
  Controller,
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
import { STORY_IMAGE_MAX_BYTES } from '../../common/constants/content.constants';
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
      limits: { fileSize: STORY_IMAGE_MAX_BYTES },
    }),
  )
  create(
    @Req() req: { user: { userId: string } },
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.storiesService.createStory(req.user.userId, file);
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
