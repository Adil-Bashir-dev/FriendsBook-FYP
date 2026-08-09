import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

export type DatabaseStatus = 'connected' | 'disconnected' | 'not_configured';

@Injectable()
export class HealthService {
  constructor(
    private readonly configService: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  getHealth() {
    const mongodbUri = this.configService.get<string>('mongodbUri', '');
    const databaseConfigured = Boolean(mongodbUri?.trim());

    let databaseStatus: DatabaseStatus = 'not_configured';
    let databaseConnected = false;

    if (databaseConfigured) {
      // readyState: 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
      databaseConnected = this.connection.readyState === 1;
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
