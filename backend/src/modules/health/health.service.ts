import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mongoose from 'mongoose';

export type DatabaseStatus = 'connected' | 'disconnected' | 'not_configured';

@Injectable()
export class HealthService {
  constructor(private readonly configService: ConfigService) {}

  getHealth() {
    const mongodbUri = this.configService.get<string>('mongodbUri', '');
    const databaseConfigured = Boolean(mongodbUri?.trim());

    let databaseStatus: DatabaseStatus = 'not_configured';
    let databaseConnected = false;

    if (databaseConfigured) {
      // readyState: 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
      databaseConnected = mongoose.connection.readyState === 1;
      databaseStatus = databaseConnected ? 'connected' : 'disconnected';
    }

    return {
      status: 'ok',
      service: 'FriendsBook API',
      message: 'FriendsBook backend is running',
      timestamp: new Date().toISOString(),
      database: {
        configured: databaseConfigured,
        connected: databaseConnected,
        status: databaseStatus,
      },
    };
  }
}
