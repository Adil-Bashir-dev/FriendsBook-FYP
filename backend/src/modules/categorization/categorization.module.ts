import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Post, PostSchema } from '../posts/schemas/post.schema';
import { Reel, ReelSchema } from '../reels/schemas/reel.schema';
import { CategorizationService } from './categorization.service';
import { CategoryAiClient } from './category-ai.client';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Reel.name, schema: ReelSchema },
    ]),
  ],
  providers: [CategorizationService, CategoryAiClient],
  exports: [CategorizationService],
})
export class CategorizationModule {}
