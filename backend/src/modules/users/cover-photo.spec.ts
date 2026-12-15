import { BadRequestException } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const OLD = 'http://localhost:3000/uploads/old.png';
const NEW = 'http://localhost:3000/uploads/new.png';

function setup(account: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    _id: 'me',
    fullName: 'Ayesha',
    isActive: true,
    profileVisibility: 'private',
    profilePicture: 'http://localhost:3000/uploads/face.png',
    ...account,
  };
  const userModel = {
    findById: jest.fn(() => ({ exec: async () => ({ ...doc }) })),
    findByIdAndUpdate: jest.fn(
      (
        _id: string,
        update: { $unset?: Record<string, unknown>; coverPhoto?: string },
      ) => ({
        exec: async () => {
          const { $unset, ...fields } = update;
          for (const key of Object.keys($unset ?? {})) delete doc[key];
          Object.assign(doc, fields);
          return { ...doc };
        },
      }),
    ),
  };
  const media = {
    saveUploads: jest.fn().mockResolvedValue([{ url: NEW }]),
    deleteStoredUpload: jest.fn().mockResolvedValue(undefined),
  };
  const gateway = { emitToUsers: jest.fn() };
  const friends = {
    getFriendIds: jest.fn().mockResolvedValue(['friend']),
    getFollowerIds: jest.fn().mockResolvedValue([]),
    getFollowingIds: jest.fn().mockResolvedValue(['stranger']),
  };
  const service = new UsersService(userModel as never);
  const controller = new UsersController(
    service,
    friends as never,
    media as never,
    gateway as never,
  );
  return { controller, service, doc, media, gateway };
}

const req = { user: { userId: 'me' } };
const image = { mimetype: 'image/png' } as Express.Multer.File;

describe('cover photo', () => {
  it('replaces the old file and leaves the profile picture alone', async () => {
    const { controller, media, doc } = setup({ coverPhoto: OLD });

    const result = await controller.uploadCover(req, image);

    expect(result.user.coverPhoto).toBe(NEW);
    expect(media.deleteStoredUpload).toHaveBeenCalledWith(OLD);
    expect(doc.profilePicture).toContain('face.png');
  });

  it('is sent only to people who may see a private profile', async () => {
    const { controller, gateway } = setup();
    await controller.uploadCover(req, image);
    const sent = Object.fromEntries(
      gateway.emitToUsers.mock.calls.flatMap(([ids, , payload]) =>
        ids.map((id: string) => [id, payload.user.coverPhoto]),
      ),
    );
    expect(sent).toEqual({ me: NEW, friend: NEW, stranger: null });
  });

  it('can be removed', async () => {
    const { controller, media, doc } = setup({ coverPhoto: OLD });
    const result = await controller.removeCover(req);
    expect(result.user.coverPhoto).toBeNull();
    expect(doc).not.toHaveProperty('coverPhoto');
    expect(media.deleteStoredUpload).toHaveBeenCalledWith(OLD);
  });

  it('accepts images only', async () => {
    const { controller, media } = setup();
    for (const file of [undefined, { mimetype: 'video/mp4' } as Express.Multer.File]) {
      await expect(controller.uploadCover(req, file)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    expect(media.saveUploads).not.toHaveBeenCalled();
  });
});
