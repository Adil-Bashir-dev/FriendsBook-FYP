import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync } from 'fs';
import { writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { randomUUID } from 'crypto';
import {
  IMAGE_MAX_BYTES,
  IMAGE_MIME_TYPES,
  VIDEO_MAX_BYTES,
  VIDEO_MIME_TYPES,
} from '../../common/constants/content.constants';

export type StoredMedia = {
  url: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video';
};

@Injectable()
export class MediaService {
  private readonly uploadRoot: string;
  private readonly publicBaseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.uploadRoot = join(process.cwd(), 'uploads');
    if (!existsSync(this.uploadRoot)) {
      mkdirSync(this.uploadRoot, { recursive: true });
    }
    const port = this.configService.get<number>('port') ?? 3000;
    this.publicBaseUrl =
      this.configService.get<string>('media.publicBaseUrl') ||
      `http://localhost:${port}`;
  }

  async saveUploads(
    files: Express.Multer.File[],
    options: { allowImages: boolean; allowVideo: boolean },
  ): Promise<StoredMedia[]> {
    if (!files?.length) return [];

    const saved: StoredMedia[] = [];
    for (const file of files) {
      const mime = file.mimetype;
      const isImage = (IMAGE_MIME_TYPES as readonly string[]).includes(mime);
      const isVideo = (VIDEO_MIME_TYPES as readonly string[]).includes(mime);

      if (isImage && !options.allowImages) {
        throw new BadRequestException('Images are not allowed for this upload.');
      }
      if (isVideo && !options.allowVideo) {
        throw new BadRequestException('Video is not allowed for this upload.');
      }
      if (!isImage && !isVideo) {
        throw new BadRequestException(
          'Unsupported file type. Please upload an image or video.',
        );
      }
      if (isImage && file.size > IMAGE_MAX_BYTES) {
        throw new BadRequestException('File size exceeds the allowed limit.');
      }
      if (isVideo && file.size > VIDEO_MAX_BYTES) {
        throw new BadRequestException('File size exceeds the allowed limit.');
      }

      const ext = extname(file.originalname) || (isImage ? '.jpg' : '.mp4');
      const filename = `${randomUUID()}${ext}`;
      await writeFile(join(this.uploadRoot, filename), file.buffer);
      saved.push({
        url: `${this.publicBaseUrl}/uploads/${filename}`,
        mimeType: mime,
        size: file.size,
        kind: isImage ? 'image' : 'video',
      });
    }
    return saved;
  }
}
