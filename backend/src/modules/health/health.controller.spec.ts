import { ConfigService } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let healthController: HealthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(''),
          },
        },
        {
          provide: getConnectionToken(),
          useValue: { readyState: 0 },
        },
      ],
    }).compile();

    healthController = module.get<HealthController>(HealthController);
  });

  it('should report that the FriendsBook backend is running', () => {
    const result = healthController.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('FriendsBook API');
    expect(result.message).toBe('FriendsBook backend is running');
    expect(result.database.status).toBe('not_configured');
  });
});
