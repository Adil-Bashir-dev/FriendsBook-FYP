import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Comment, CommentSchema } from '../posts/schemas/comment.schema';
import { Post, PostSchema } from '../posts/schemas/post.schema';
import { Reel, ReelSchema } from '../reels/schemas/reel.schema';
import { ContentPurgeService } from './content-purge.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Reel.name, schema: ReelSchema },
      { name: Comment.name, schema: CommentSchema },
    ]),
  ],
  providers: [ContentPurgeService],
})
export class MaintenanceModule {}
