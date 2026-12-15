import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { NextFunction, Request, Response } from 'express';
import { join } from 'path';
import { AppModule } from './app.module';
import { ProfileMediaAccess } from './modules/posts/profile-media.access';
import { StoryMediaAccess } from './modules/stories/story-media.access';

async function bootstrap() {
  // rawBody keeps the exact request bytes on req.rawBody for SafePay webhook signatures; parsed bodies are unchanged.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  const profileMedia = app.get(ProfileMediaAccess);
  app.use('/uploads', (req: Request, res: Response, next: NextFunction) => {
    void profileMedia.allow(req, res, next);
  });

  const storyMedia = app.get(StoryMediaAccess);
  app.use('/uploads', (req: Request, res: Response, next: NextFunction) => {
    void storyMedia.allow(req, res, next);
  });

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/',
  });

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: true,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const configService = app.get(ConfigService);
  const port = configService.get<number>('port', 3000);

  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`FriendsBook backend listening on http://localhost:${port}/api`);
}

void bootstrap();
