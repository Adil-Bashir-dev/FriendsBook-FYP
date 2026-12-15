import { Module, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { CategorizationModule } from '../categorization/categorization.module';
import { FriendsModule } from '../friends/friends.module';
import { MediaModule } from '../media/media.module';
import { ModerationModule } from '../moderation/moderation.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReelsModule } from '../reels/reels.module';
import { Reel, ReelSchema } from '../reels/schemas/reel.schema';
import { UsersModule } from '../users/users.module';
import { FeedController } from './feed.controller';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { ProfileMediaAccess } from './profile-media.access';
import { RecommendationService } from './recommendation.service';
import { Comment, CommentSchema } from './schemas/comment.schema';
import { PostShare, PostShareSchema } from './schemas/post-share.schema';
import { Post, PostSchema } from './schemas/post.schema';
import { Report, ReportSchema } from './schemas/report.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: PostShare.name, schema: PostShareSchema },
      { name: Comment.name, schema: CommentSchema },
      { name: Report.name, schema: ReportSchema },
      { name: Reel.name, schema: ReelSchema },
    ]),
    forwardRef(() => UsersModule),
    forwardRef(() => FriendsModule),
    MediaModule,
    ModerationModule,
    NotificationsModule,
    ReelsModule,
    CategorizationModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.accessSecret') || 'dev-only-unset',
      }),
    }),
  ],
  controllers: [PostsController, FeedController],
  providers: [PostsService, RecommendationService, ProfileMediaAccess],
  exports: [PostsService, ProfileMediaAccess],
})
export class PostsModule {}
