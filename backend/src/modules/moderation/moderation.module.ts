import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AI_MODERATION_PROVIDER_TOKEN } from '../../common/constants/moderation.constants';
import { Post, PostSchema } from '../posts/schemas/post.schema';
import { Reel, ReelSchema } from '../reels/schemas/reel.schema';
import { Story, StorySchema } from '../stories/schemas/story.schema';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { ExternalAiModerationProvider } from './providers/external-ai-moderation.provider';
import { MockAiModerationProvider } from './providers/mock-ai-moderation.provider';
import {
  ModerationQueue,
  ModerationQueueSchema,
} from './schemas/moderation-queue.schema';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: ModerationQueue.name, schema: ModerationQueueSchema },
      { name: Post.name, schema: PostSchema },
      { name: Reel.name, schema: ReelSchema },
      { name: Story.name, schema: StorySchema },
    ]),
  ],
  controllers: [ModerationController],
  providers: [
    MockAiModerationProvider,
    ExternalAiModerationProvider,
    {
      provide: AI_MODERATION_PROVIDER_TOKEN,
      inject: [
        ConfigService,
        MockAiModerationProvider,
        ExternalAiModerationProvider,
      ],
      useFactory: (
        config: ConfigService,
        mock: MockAiModerationProvider,
        external: ExternalAiModerationProvider,
      ) => {
        const selected = (
          config.get<string>('moderation.provider') || 'mock'
        ).toLowerCase();
        if (selected === 'external') {
          const apiUrl = config.get<string>('moderation.apiUrl') || '';
          const apiKey = config.get<string>('moderation.apiKey') || '';
          if (apiUrl.trim() && apiKey.trim()) {
            return external;
          }
          return mock;
        }
        return mock;
      },
    },
    ModerationService,
  ],
  exports: [ModerationService, MongooseModule],
})
export class ModerationModule {}
