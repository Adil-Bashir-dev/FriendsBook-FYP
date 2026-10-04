import { Module, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { FriendsModule } from '../friends/friends.module';
import { MediaModule } from '../media/media.module';
import { ModerationModule } from '../moderation/moderation.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { StoriesController } from './stories.controller';
import { StoriesService } from './stories.service';
import { StoryMediaAccess } from './story-media.access';
import { Story, StorySchema } from './schemas/story.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Story.name, schema: StorySchema }]),
    forwardRef(() => UsersModule),
    forwardRef(() => FriendsModule),
    MediaModule,
    ModerationModule,
    NotificationsModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.accessSecret') || 'dev-only-unset',
      }),
    }),
  ],
  controllers: [StoriesController],
  providers: [StoriesService, StoryMediaAccess],
  exports: [StoriesService, StoryMediaAccess],
})
export class StoriesModule {}
