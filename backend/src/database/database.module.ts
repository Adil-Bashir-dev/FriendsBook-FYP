import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const uri = configService.get<string>('mongodbUri')?.trim();
        const logger = new Logger('DatabaseModule');

        if (!uri) {
          logger.warn(
            'MONGODB_URI is not set. Database features will be unavailable until it is configured in backend/.env.',
          );
          // Placeholder URI keeps Nest bootstrap possible for local inspection.
          // Real Atlas URI should be provided for authentication flows.
          return {
            uri: 'mongodb://127.0.0.1:27017/friendsbook_unconfigured',
            serverSelectionTimeoutMS: 1000,
            autoIndex: false,
          };
        }

        logger.log('Configuring MongoDB connection via Mongoose');
        return {
          uri,
          serverSelectionTimeoutMS: 10000,
        };
      },
    }),
  ],
})
export class DatabaseModule {}
