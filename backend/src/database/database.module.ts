import { Global, Logger, Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mongoose from 'mongoose';

@Global()
@Module({})
export class DatabaseModule implements OnModuleInit {
  private readonly logger = new Logger(DatabaseModule.name);

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const uri = this.configService.get<string>('mongodbUri')?.trim();

    if (!uri) {
      this.logger.warn(
        'MONGODB_URI is not set. Backend will run without a database connection. Add your MongoDB Atlas URI to backend/.env when ready.',
      );
      return;
    }

    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
      });
      this.logger.log('Successfully connected to MongoDB');
    } catch {
      this.logger.error(
        'Failed to connect to MongoDB. Verify MONGODB_URI in backend/.env. Backend will continue running for foundation checks.',
      );
    }
  }
}
