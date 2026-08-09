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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ReelsService } from './reels.service';

@Controller('reels')
@UseGuards(JwtAuthGuard)
export class ReelsController {
  constructor(private readonly reelsService: ReelsService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('video', {
      storage: memoryStorage(),
      limits: { fileSize: 50 * 1024 * 1024 },
    }),
  )
  create(
    @Req() req: { user: { userId: string } },
    @Body('caption') caption: string,
    @Body('durationSeconds') durationSeconds: string | undefined,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const duration =
      durationSeconds !== undefined && durationSeconds !== ''
        ? Number(durationSeconds)
        : undefined;
    return this.reelsService.createReel(
      req.user.userId,
      caption ?? '',
      file,
      Number.isFinite(duration) ? duration : undefined,
    );
  }

  @Get()
  list(
    @Req() req: { user: { userId: string } },
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
  ) {
    return this.reelsService.listReels(
      req.user.userId,
      limit ? parseInt(limit, 10) : 20,
      skip ? parseInt(skip, 10) : 0,
    );
  }

  @Post(':id/like')
  like(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.likeReel(req.user.userId, id);
  }

  @Post(':id/view')
  view(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.viewReel(req.user.userId, id);
  }
}
