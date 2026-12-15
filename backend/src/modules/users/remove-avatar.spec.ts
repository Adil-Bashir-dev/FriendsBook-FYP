import { NotFoundException } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const PICTURE = 'http://localhost:3000/uploads/old.png';

function setup(options: { picture?: string; active?: boolean } = {}) {
  const { picture, active = true } = options;
  const account: Record<string, unknown> = {
    _id: 'me',
    fullName: 'Ayesha',
    isActive: active,
    ...(picture ? { profilePicture: picture } : {}),
  };
  const userModel = {
    findById: jest.fn(() => ({ exec: async () => ({ ...account }) })),
    findByIdAndUpdate: jest.fn(
      (_id: string, update: { $unset?: Record<string, unknown> }) => ({
        exec: async () => {
          for (const key of Object.keys(update.$unset ?? {})) delete account[key];
          return { ...account };
        },
      }),
    ),
  };
  const media = { deleteStoredUpload: jest.fn().mockResolvedValue(undefined) };
  const gateway = { emitToUsers: jest.fn() };
  const friends = {
    getFriendIds: jest.fn().mockResolvedValue(['friend']),
    getFollowerIds: jest.fn().mockResolvedValue(['follower']),
    getFollowingIds: jest.fn().mockResolvedValue(['followed']),
  };
  const controller = new UsersController(
    new UsersService(userModel as never),
    friends as never,
    media as never,
    gateway as never,
  );
  const remove = () => controller.removeAvatar({ user: { userId: 'me' } });
  return { remove, account, media, gateway };
}

describe('removing a profile picture', () => {
  it('clears the picture, deletes its file and tells everyone who can see it', async () => {
    const { remove, account, media, gateway } = setup({ picture: PICTURE });

    const result = await remove();

    expect(result.user.profilePicture).toBeNull();
    expect(account).not.toHaveProperty('profilePicture');
    expect(media.deleteStoredUpload).toHaveBeenCalledWith(PICTURE);
    const reached = gateway.emitToUsers.mock.calls.flatMap(([ids]) => ids);
    expect(reached).toEqual(['me', 'friend', 'follower', 'followed']);
    for (const [, event, payload] of gateway.emitToUsers.mock.calls) {
      expect(event).toBe('user:updated');
      expect(payload.user.profilePicture).toBeNull();
    }
  });

  it('is harmless when there is no picture', async () => {
    const { remove } = setup();
    await expect(remove()).resolves.toMatchObject({
      user: { profilePicture: null },
    });
  });

  it('refuses an inactive account and keeps the file', async () => {
    const { remove, media } = setup({ picture: PICTURE, active: false });
    await expect(remove()).rejects.toBeInstanceOf(NotFoundException);
    expect(media.deleteStoredUpload).not.toHaveBeenCalled();
  });
});
