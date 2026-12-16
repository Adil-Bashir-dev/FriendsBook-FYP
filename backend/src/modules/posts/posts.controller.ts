import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateCommentDto } from './dto/create-comment.dto';
import { ReactToPostDto } from './dto/react-to-post.dto';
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
    @Body('backgroundColor') backgroundColor: string | undefined,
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
      backgroundColor,
    );
  }

  @Get('author/:userId')
  listAuthor(
    @Req() req: { user: { userId: string } },
    @Param('userId') userId: string,
  ) {
    return this.postsService.listAuthorPosts(req.user.userId, userId);
  }

  @Get(':id')
  getOne(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.getPost(req.user.userId, id);
  }

  @Delete(':id')
  remove(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.softDeletePost(req.user.userId, id);
  }

  @Post(':id/share')
  share(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.sharePost(req.user.userId, id);
  }

  /** Adds the reaction, or replaces the one this user already has. */
  @Put(':id/reaction')
  react(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: ReactToPostDto,
  ) {
    return this.postsService.reactToPost(req.user.userId, id, dto.reaction);
  }

  @Post(':id/like')
  like(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.reactToPost(req.user.userId, id, 'like');
  }

  @Delete([':id/reaction', ':id/like'])
  removeReaction(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.removeReaction(req.user.userId, id);
  }

  @Post(':id/dislike')
  dislike(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.dislikePost(req.user.userId, id);
  }

  @Get(':id/likes')
  listLikers(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.listLikers(req.user.userId, id);
  }

  @Get(':id/shares')
  listSharers(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.listSharers(req.user.userId, id);
  }

  @Get(':id/comments')
  listComments(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.postsService.listComments(req.user.userId, id);
  }

  @Post(':id/comments')
  addComment(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.postsService.addComment(req.user.userId, id, dto.content);
  }
}
