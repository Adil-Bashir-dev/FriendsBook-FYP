import {
  Body,
  Controller,
  Delete,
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
import { CreateCommentDto } from '../posts/dto/create-comment.dto';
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

  @Get('author/:userId')
  listAuthor(
    @Req() req: { user: { userId: string } },
    @Param('userId') userId: string,
  ) {
    return this.reelsService.listAuthorReels(req.user.userId, userId);
  }

  @Post(':id/like')
  like(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.likeReel(req.user.userId, id);
  }

  @Delete(':id/like')
  unlike(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.unlikeReel(req.user.userId, id);
  }

  @Get(':id/likes')
  listLikers(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.listLikers(req.user.userId, id);
  }

  @Get(':id/shares')
  listSharers(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.listSharers(req.user.userId, id);
  }

  @Post(':id/share')
  share(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.shareReel(req.user.userId, id);
  }

  @Get(':id/comments')
  listComments(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.listComments(req.user.userId, id);
  }

  @Post(':id/comments')
  addComment(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.reelsService.addComment(req.user.userId, id, dto.content);
  }

  @Delete(':id')
  remove(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.reelsService.deleteReel(req.user.userId, id);
  }
}
