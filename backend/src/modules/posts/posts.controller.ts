import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateCommentDto } from './dto/create-comment.dto';
import { ReportPostDto } from './dto/report-post.dto';
import { PostsService } from './posts.service';

@Controller('posts')
@UseGuards(JwtAuthGuard)
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @UseInterceptors(
    FilesInterceptor('media', 10, {
      storage: memoryStorage(),
      limits: { fileSize: 50 * 1024 * 1024 },
    }),
  )
  create(
    @Req() req: { user: { userId: string } },
    @Body('content') content: string,
    @Body('durationSeconds') durationSeconds: string | undefined,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const duration =
      durationSeconds !== undefined && durationSeconds !== ''
        ? Number(durationSeconds)
        : undefined;
    return this.postsService.createPost(
      req.user.userId,
      content ?? '',
      files || [],
      Number.isFinite(duration) ? duration : undefined,
    );
  }

  @Delete(':id')
  remove(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.softDeletePost(req.user.userId, id);
  }

  @Post(':id/like')
  like(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.likePost(req.user.userId, id);
  }

  @Post(':id/dislike')
  dislike(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.dislikePost(req.user.userId, id);
  }

  @Get(':id/comments')
  listComments(@Param('id') id: string) {
    return this.postsService.listComments(id);
  }

  @Post(':id/comments')
  addComment(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.postsService.addComment(req.user.userId, id, dto.content);
  }

  @Post(':id/report')
  report(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: ReportPostDto,
  ) {
    return this.postsService.reportPost(req.user.userId, id, dto.reason);
  }
}
