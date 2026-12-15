import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FriendsService } from './friends.service';

describe('FriendsService profile access', () => {
  const id = () => new Types.ObjectId().toString();
  const [viewer, publicUser, privateUser, legacyUser, friend, followed, gone] =
    Array.from({ length: 7 }, id);
  const account = (userId: string, profileVisibility?: string) => ({
    _id: new Types.ObjectId(userId),
    isActive: true,
    profileVisibility,
  });
  const accounts = [
    account(viewer, 'private'),
    account(publicUser, 'public'),
    account(privateUser, 'private'),
    account(legacyUser),
    account(friend, 'private'),
    account(followed, 'private'),
  ];
  const find = (docs: unknown[]) => ({
    find: () => ({ exec: () => Promise.resolve(docs) }),
  });

  const service = new FriendsService(
    find([
      {
        senderId: new Types.ObjectId(friend),
        receiverId: new Types.ObjectId(viewer),
      },
    ]) as never,
    find([
      {
        followerId: new Types.ObjectId(viewer),
        followingId: new Types.ObjectId(followed),
      },
    ]) as never,
    {
      // As in UsersService, inactive and deleted accounts are never returned.
      findByIds: (ids: string[]) =>
        Promise.resolve(accounts.filter((a) => ids.includes(a._id.toString()))),
      findById: (userId: string) =>
        Promise.resolve(accounts.find((a) => a._id.toString() === userId)),
    } as never,
    {} as never,
    {} as never,
  );

  it('opens public profiles to everyone and private ones to self, friends and followers', async () => {
    const viewable = await service.getViewableProfileIds(viewer, [
      viewer,
      publicUser,
      privateUser,
      legacyUser,
      friend,
      followed,
      gone,
    ]);
    expect([...viewable].sort()).toEqual(
      [viewer, publicUser, friend, followed].sort(),
    );
  });

  it('refuses a private profile', async () => {
    await expect(
      service.assertCanViewProfile(viewer, privateUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.assertCanViewProfile(viewer, publicUser),
    ).resolves.toBeUndefined();
  });
});
