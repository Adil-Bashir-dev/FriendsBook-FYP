import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { FriendsService } from '../friends/friends.service';
import { Story } from './schemas/story.schema';
import { StoryMediaAccess } from './story-media.access';

describe('StoryMediaAccess', () => {
  let access: StoryMediaAccess;
  let storyModel: { findOne: jest.Mock };
  let jwtService: { verify: jest.Mock };
  let friendsService: { getFriendIds: jest.Mock };
  const authorId = new Types.ObjectId().toString();
  const friendId = new Types.ObjectId().toString();

  beforeEach(async () => {
    storyModel = { findOne: jest.fn() };
    jwtService = { verify: jest.fn() };
    friendsService = { getFriendIds: jest.fn().mockResolvedValue([friendId]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StoryMediaAccess,
        { provide: getModelToken(Story.name), useValue: storyModel },
        { provide: JwtService, useValue: jwtService },
        { provide: FriendsService, useValue: friendsService },
      ],
    }).compile();

    access = module.get(StoryMediaAccess);
  });

  function res() {
    return { status: jest.fn().mockReturnValue({ end: jest.fn() }) };
  }

  it('leaves non-story uploads public', async () => {
    storyModel.findOne.mockReturnValue({
      select: () => ({ lean: () => Promise.resolve(null) }),
    });
    const next = jest.fn();
    const response = res();

    await access.allow(
      { originalUrl: '/uploads/post.png', headers: {}, query: {} } as never,
      response as never,
      next,
    );

    expect(next).toHaveBeenCalled();
    expect(response.status).not.toHaveBeenCalled();
  });

  it('blocks a story file when no token is present', async () => {
    storyModel.findOne.mockReturnValue({
      select: () => ({
        lean: () => Promise.resolve({ authorId: new Types.ObjectId(authorId) }),
      }),
    });
    const next = jest.fn();
    const response = res();

    await access.allow(
      { originalUrl: '/uploads/story.png', headers: {}, query: {} } as never,
      response as never,
      next,
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(401);
  });

  it('serves a story file to a friend', async () => {
    storyModel.findOne.mockReturnValue({
      select: () => ({
        lean: () => Promise.resolve({ authorId: new Types.ObjectId(authorId) }),
      }),
    });
    jwtService.verify.mockReturnValue({ sub: friendId });
    const next = jest.fn();

    await access.allow(
      {
        originalUrl: '/uploads/story.png?access_token=token',
        headers: {},
        query: { access_token: 'token' },
      } as never,
      res() as never,
      next,
    );

    expect(next).toHaveBeenCalled();
    expect(friendsService.getFriendIds).toHaveBeenCalledWith(authorId);
  });

  it('blocks a follower who is not a friend', async () => {
    storyModel.findOne.mockReturnValue({
      select: () => ({
        lean: () => Promise.resolve({ authorId: new Types.ObjectId(authorId) }),
      }),
    });
    jwtService.verify.mockReturnValue({ sub: new Types.ObjectId().toString() });
    friendsService.getFriendIds.mockResolvedValue([]);
    const next = jest.fn();
    const response = res();

    await access.allow(
      {
        originalUrl: '/uploads/story.png',
        headers: { authorization: 'Bearer token' },
        query: {},
      } as never,
      response as never,
      next,
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
  });
});
