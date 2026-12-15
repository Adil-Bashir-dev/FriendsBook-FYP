import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ProfileMediaAccess } from './profile-media.access';

describe('ProfileMediaAccess', () => {
  const ownerId = new Types.ObjectId().toString();
  let visibility: string | undefined;
  let canView: boolean;
  let access: ProfileMediaAccess;

  const lookup = (doc: unknown) => ({
    findOne: (filter: Record<string, RegExp>) => ({
      select: () => ({
        lean: () =>
          Promise.resolve(
            Object.values(filter)[0].test('http://h/uploads/photo.jpg')
              ? doc
              : null,
          ),
      }),
    }),
  });

  const open = async (originalUrl: string, token?: string) => {
    const next = jest.fn();
    let status = 200;
    const res = {
      setHeader: jest.fn(),
      status: (code: number) => {
        status = code;
        return { end: () => undefined };
      },
    } as unknown as Response;
    await access.allow(
      {
        originalUrl,
        headers: {},
        query: token ? { access_token: token } : {},
      } as unknown as Request,
      res,
      next,
    );
    return next.mock.calls.length ? 200 : status;
  };

  beforeEach(() => {
    visibility = 'private';
    canView = false;
    access = new ProfileMediaAccess(
      lookup({ authorId: ownerId }) as never,
      lookup(null) as never,
      {
        verify: (token: string) => {
          if (token !== 'good') throw new Error('bad token');
          return { sub: 'viewer' };
        },
      } as never,
      {
        findById: () =>
          Promise.resolve({ isActive: true, profileVisibility: visibility }),
      } as never,
      { canViewProfile: () => Promise.resolve(canView) } as never,
    );
  });

  it('serves files of public profiles and files that are not posts to anyone', async () => {
    expect(await open('/uploads/avatar.png')).toBe(200);
    visibility = 'public';
    expect(await open('/uploads/photo.jpg')).toBe(200);
  });

  it('serves files of private profiles only to people allowed to see them', async () => {
    expect(await open('/uploads/photo.jpg')).toBe(401);
    expect(await open('/uploads/photo.jpg', 'forged')).toBe(401);
    expect(await open('/uploads/photo.jpg', 'good')).toBe(403);
    canView = true;
    expect(await open('/uploads/photo.jpg', 'good')).toBe(200);
  });

  it('applies a change of visibility at once', async () => {
    visibility = 'public';
    expect(await open('/uploads/photo.jpg')).toBe(200);
    visibility = 'private';
    expect(await open('/uploads/photo.jpg')).toBe(401);
  });

  it.each([
    '/uploads/PHOTO.JPG',
    '/uploads/%70hoto.jpg',
    '/uploads//photo.jpg',
    '/uploads/./photo.jpg',
    '/uploads/photo.jpg.',
    '/uploads/photo.jpg%20',
    '/uploads/photo.jpg::$DATA',
    '/uploads/x%2F..%2Fphoto.jpg',
    '/Uploads/photo.jpg',
  ])('cannot be bypassed with %s', async (url) => {
    expect(await open(url)).not.toBe(200);
  });
});
