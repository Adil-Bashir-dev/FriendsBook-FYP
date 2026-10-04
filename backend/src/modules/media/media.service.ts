import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync } from 'fs';
import { unlink, writeFile } from 'fs/promises';
import { basename, extname, join, resolve, sep } from 'path';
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
  kind: 'image' | 'video' | 'audio';
};

export type SaveUploadsOptions = {
  allowImages: boolean;
  allowVideo: boolean;
  /** Override allowed image MIME types (defaults to IMAGE_MIME_TYPES). */
  imageMimeTypes?: readonly string[];
  /** Override max image bytes (defaults to IMAGE_MAX_BYTES). */
  imageMaxBytes?: number;
  videoMimeTypes?: readonly string[];
  videoMaxBytes?: number;
  allowAudio?: boolean;
  audioMimeTypes?: readonly string[];
  audioMaxBytes?: number;
};

@Injectable()
export class MediaService {
  private readonly uploadRoot: string;
  private readonly publicBaseUrl: string;

  constructor(private readonly configService: ConfigService) {
    const configuredDir = this.configService.get<string>('media.uploadDir');
    this.uploadRoot = configuredDir?.trim()
      ? configuredDir.trim()
      : join(process.cwd(), 'uploads');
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
    options: SaveUploadsOptions,
  ): Promise<StoredMedia[]> {
    if (!files?.length) return [];

    const imageMimes = options.imageMimeTypes ?? IMAGE_MIME_TYPES;
    const videoMimes = options.videoMimeTypes ?? VIDEO_MIME_TYPES;
    const imageMax = options.imageMaxBytes ?? IMAGE_MAX_BYTES;
    const videoMax = options.videoMaxBytes ?? VIDEO_MAX_BYTES;

    const saved: StoredMedia[] = [];
    for (const file of files) {
      const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
      const isImage = (imageMimes as readonly string[]).includes(mime);
      const isVideo = (videoMimes as readonly string[]).includes(mime);
      const audioMimes = options.audioMimeTypes ?? [];
      const isAudio =
        Boolean(options.allowAudio) &&
        (audioMimes as readonly string[]).includes(mime);

      if (isImage && !options.allowImages) {
        throw new BadRequestException('Images are not allowed for this upload.');
      }
      if (isVideo && !options.allowVideo) {
        throw new BadRequestException('Video is not allowed for this upload.');
      }
      if (!isImage && !isVideo && !isAudio) {
        throw new BadRequestException(
          'Unsupported file type. Please upload an image or video.',
        );
      }
      if (isImage && file.size > imageMax) {
        throw new BadRequestException('File size exceeds the allowed limit.');
      }
      if (isVideo && file.size > videoMax) {
        throw new BadRequestException('File size exceeds the allowed limit.');
      }
      if (isAudio && file.size > (options.audioMaxBytes ?? 0)) {
        throw new BadRequestException('File size exceeds the allowed limit.');
      }

      const ext =
        extname(file.originalname) ||
        (isImage ? '.jpg' : isAudio ? '.webm' : '.mp4');
      const filename = `${randomUUID()}${ext}`;
      await writeFile(join(this.uploadRoot, filename), file.buffer);
      saved.push({
        url: `${this.publicBaseUrl}/uploads/${filename}`,
        mimeType: mime,
        size: file.size,
        kind: isImage ? 'image' : isAudio ? 'audio' : 'video',
      });
    }
    return saved;
  }

  /** Removes a file this service stored under /uploads. Missing files are ignored. */
  async deleteStoredUpload(publicUrl?: string | null): Promise<void> {
    if (!publicUrl) return;

    let filename = '';
    try {
      const pathname = new URL(publicUrl).pathname;
      if (!pathname.startsWith('/uploads/')) return;
      filename = decodeURIComponent(pathname.slice('/uploads/'.length));
    } catch {
      return;
    }

    if (!filename || filename !== basename(filename) || filename.includes('..')) {
      return;
    }

    const root = resolve(this.uploadRoot);
    const fullPath = resolve(root, filename);
    const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
    if (fullPath !== root && !fullPath.startsWith(rootPrefix)) return;

    try {
      await unlink(fullPath);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error &&
        'code' in error &&
        (error as { code?: string }).code === 'ENOENT'
      ) {
        return;
      }
      throw error;
    }
  }
}
