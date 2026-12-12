import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { extname, join, resolve, sep } from 'path';

/** Uploads are always served from <cwd>/uploads (see main.ts). */
export function uploadsRoot() {
  return resolve(process.cwd(), 'uploads');
}

/** Folder outside the public uploads where rejected media is kept for audit. */
export function quarantineRoot() {
  return resolve(process.cwd(), 'moderation-quarantine');
}

/**
 * Maps a stored media URL (".../uploads/<file>") to its file on this server.
 * Returns null for anything that is not one of our own uploads.
 */
export function localUploadPath(url: string): string | null {
  if (!url) return null;
  let pathname = url;
  try {
    pathname = new URL(url, 'http://local').pathname;
  } catch {
    return null;
  }
  const marker = '/uploads/';
  const at = pathname.lastIndexOf(marker);
  if (at < 0) return null;
  const name = decodeURIComponent(pathname.slice(at + marker.length));
  if (
    !name ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('..')
  ) {
    return null;
  }
  const root = uploadsRoot();
  const full = resolve(root, name);
  if (!full.startsWith(root + sep)) return null;
  return full;
}

const IMAGE_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv']);

export function isVideoUrl(url: string) {
  const path = localUploadPath(url) ?? url;
  return VIDEO_EXT.has(extname(path).toLowerCase());
}

/** Reads one of our uploaded images as a data URL the provider can analyse. */
export async function imageDataUrl(url: string): Promise<string> {
  const path = localUploadPath(url);
  if (!path || !existsSync(path)) {
    throw new Error('Image file is not available for moderation.');
  }
  const mime = IMAGE_MIME[extname(path).toLowerCase()];
  if (!mime) throw new Error('Unsupported image type for moderation.');
  const data = await readFile(path);
  return `data:${mime};base64,${data.toString('base64')}`;
}

function ffmpegPath(): string {
  const configured = process.env.FFMPEG_PATH?.trim();
  if (configured) return configured;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const bundled = require('ffmpeg-static') as string | null;
  if (!bundled) throw new Error('ffmpeg is not available on this platform.');
  return bundled;
}

function runFfmpeg(
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(ffmpegPath(), args, { windowsHide: true });
    const out: Buffer[] = [];
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('ffmpeg timed out'));
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      if (err.length < 20000) err += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({
        stdout: Buffer.concat(out),
        stderr: err,
        code: code ?? -1,
      });
    });
  });
}

async function videoDurationSeconds(path: string): Promise<number> {
  // ffmpeg prints "Duration: HH:MM:SS.xx" for the input and exits with an error (no output given).
  const { stderr } = await runFfmpeg(['-hide_banner', '-i', path], 15000);
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!match) throw new Error('Could not read the video duration.');
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/**
 * Samples `count` JPEG frames spread evenly across one of our uploaded videos,
 * so the provider sees what is actually shown rather than only the caption or filename.
 */
export async function sampleVideoFrames(
  url: string,
  count: number,
): Promise<string[]> {
  const path = localUploadPath(url);
  if (!path || !existsSync(path)) {
    throw new Error('Video file is not available for moderation.');
  }
  const frames = Math.min(Math.max(Math.floor(count) || 1, 1), 20);
  const duration = await videoDurationSeconds(path);
  const dataUrls: string[] = [];
  for (let i = 0; i < frames; i += 1) {
    const at = Math.max(0, (duration * (i + 0.5)) / frames);
    const { stdout, code } = await runFfmpeg(
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-ss',
        at.toFixed(2),
        '-i',
        path,
        '-frames:v',
        '1',
        '-vf',
        'scale=640:-2',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:1',
      ],
      20000,
    );
    if (code === 0 && stdout.length > 0) {
      dataUrls.push(`data:image/jpeg;base64,${stdout.toString('base64')}`);
    }
  }
  if (!dataUrls.length)
    throw new Error('No frames could be read from the video.');
  return dataUrls;
}

export function quarantinePathFor(localPath: string) {
  return join(quarantineRoot(), localPath.slice(uploadsRoot().length + 1));
}
