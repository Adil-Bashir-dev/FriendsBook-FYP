import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CategorizationModule } from '../categorization/categorization.module';
import { FriendsModule } from '../friends/friends.module';
import { MediaModule } from '../media/media.module';
import { ModerationModule } from '../moderation/moderation.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { ReelsController } from './reels.controller';
import { ReelsService } from './reels.service';
import { ReelComment, ReelCommentSchema } from './schemas/reel-comment.schema';
import { ReelShare, ReelShareSchema } from './schemas/reel-share.schema';
import { Reel, ReelSchema } from './schemas/reel.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Reel.name, schema: ReelSchema },
      { name: ReelComment.name, schema: ReelCommentSchema },
      { name: ReelShare.name, schema: ReelShareSchema },
    ]),
    forwardRef(() => NotificationsModule),
    forwardRef(() => UsersModule),
    forwardRef(() => FriendsModule),
    ModerationModule,
    CategorizationModule,
    MediaModule,
  ],
  controllers: [ReelsController],
  providers: [ReelsService],
  exports: [ReelsService],
})
export class ReelsModule {}
