import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AI_MODERATION_PROVIDER_TOKEN } from '../../common/constants/moderation.constants';
import { Post, PostSchema } from '../posts/schemas/post.schema';
import { Reel, ReelSchema } from '../reels/schemas/reel.schema';
import { Story, StorySchema } from '../stories/schemas/story.schema';
import { MailModule } from '../mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { User, UserSchema } from '../users/schemas/user.schema';
import { ModerationEnforcementService } from './moderation-enforcement.service';
import { ModerationRetryService } from './moderation-retry.service';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { ExternalAiModerationProvider } from './providers/external-ai-moderation.provider';
import { MockAiModerationProvider } from './providers/mock-ai-moderation.provider';
import { OpenAiModerationProvider } from './providers/openai-moderation.provider';
import {
  ModerationQueue,
  ModerationQueueSchema,
} from './schemas/moderation-queue.schema';
import {
  ModerationViolation,
  ModerationViolationSchema,
} from './schemas/moderation-violation.schema';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: ModerationQueue.name, schema: ModerationQueueSchema },
      { name: Post.name, schema: PostSchema },
      { name: Reel.name, schema: ReelSchema },
      { name: Story.name, schema: StorySchema },
      { name: ModerationViolation.name, schema: ModerationViolationSchema },
      { name: User.name, schema: UserSchema },
    ]),
    MailModule,
    NotificationsModule,
  ],
  controllers: [ModerationController],
  providers: [
    MockAiModerationProvider,
    ExternalAiModerationProvider,
    OpenAiModerationProvider,
    {
      provide: AI_MODERATION_PROVIDER_TOKEN,
      inject: [
        ConfigService,
        MockAiModerationProvider,
        ExternalAiModerationProvider,
        OpenAiModerationProvider,
      ],
      useFactory: (
        config: ConfigService,
        mock: MockAiModerationProvider,
        external: ExternalAiModerationProvider,
        openai: OpenAiModerationProvider,
      ) => {
        const selected = (
          config.get<string>('moderation.provider') || 'mock'
        ).toLowerCase();
        if (selected === 'openai') {
          // No silent fallback: without a key content is held, never auto-approved.
          if (!openai.isConfigured()) {
            new Logger('ModerationModule').warn(
              'AI_MODERATION_PROVIDER=openai but OPENAI_API_KEY is not set: new content will be held for review.',
            );
          }
          return openai;
        }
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
    ModerationEnforcementService,
    ModerationRetryService,
  ],
  exports: [ModerationService, MongooseModule],
})
export class ModerationModule {}
