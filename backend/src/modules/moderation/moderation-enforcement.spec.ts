/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await */
import { ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { Types } from 'mongoose';
import { ModerationEnforcementService } from './moderation-enforcement.service';
import { quarantinePathFor, uploadsRoot } from './media/moderation-media';
import {
  ModerationContentType,
  ModerationVerdict,
} from './schemas/moderation-queue.schema';
import {
  ModerationAction,
  ModerationEmailStatus,
} from './schemas/moderation-violation.schema';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeViolationModel() {
  const docs: any[] = [];
  const matches = (doc: any, filter: any) =>
    Object.entries(filter).every(
      ([key, value]) => String(doc[key]) === String(value),
    );
  return {
    docs,
    create: jest.fn(async (data: any) => {
      if (docs.some((d) => String(d.queueId) === String(data.queueId))) {
        throw Object.assign(new Error('duplicate key'), { code: 11000 });
      }
      const doc = { _id: new Types.ObjectId(), quarantinedMedia: [], ...data };
      docs.push(doc);
      return doc;
    }),
    findOne: jest.fn((filter: any) => ({
      exec: async () => docs.find((d) => matches(d, filter)) ?? null,
    })),
    findOneAndUpdate: jest.fn((filter: any, update: any) => ({
      exec: async () => {
        const doc = docs.find((d) => matches(d, filter));
        if (!doc) return null;
        Object.assign(doc, update.$set);
        return doc;
      },
    })),
    updateOne: jest.fn((filter: any, update: any) => ({
      exec: async () => {
        const doc = docs.find((d) => matches(d, filter));
        if (doc) Object.assign(doc, update.$set);
        return {};
      },
    })),
  };
}

describe('ModerationEnforcementService', () => {
  const authorId = new Types.ObjectId().toString();
  let violationModel: ReturnType<typeof makeViolationModel>;
  let userModel: any;
  let mailService: { sendModerationNoticeEmail: jest.Mock };
  let gateway: { emitToUsers: jest.Mock; disconnectUser: jest.Mock };
  let service: ModerationEnforcementService;

  const base = (overrides: Record<string, unknown> = {}) => ({
    authorId,
    queueId: new Types.ObjectId().toString(),
    contentType: ModerationContentType.POST,
    verdict: ModerationVerdict.UNSAFE,
    confidenceScore: 95,
    categories: ['harassment'],
    categoryScores: { harassment: 95 },
    reason: 'flagged',
    mediaUrls: [] as string[],
    ...overrides,
  });

  beforeEach(() => {
    violationModel = makeViolationModel();
    userModel = {
      updateOne: jest.fn(() => ({ exec: async () => ({}) })),
      findById: jest.fn(() => ({
        select: () => ({
          lean: async () => ({
            email: 'author@example.test',
            fullName: 'Test Author',
          }),
        }),
      })),
    };
    mailService = {
      sendModerationNoticeEmail: jest.fn().mockResolvedValue(true),
    };
    gateway = { emitToUsers: jest.fn(), disconnectUser: jest.fn() };
    const config = {
      get: (key: string) =>
        key === 'moderation.suspendThreshold' ? 85 : undefined,
    };
    service = new ModerationEnforcementService(
      violationModel as any,
      userModel,
      mailService as any,
      gateway as any,
      config as unknown as ConfigService,
    );
  });

  it('removes content without suspending for a non-severe violation, and emails once', async () => {
    const violation: any = await service.enforce(base());
    await flush();
    expect(violation.action).toBe(ModerationAction.CONTENT_REMOVED);
    expect(violation.accountSuspended).toBe(false);
    expect(userModel.updateOne).not.toHaveBeenCalled();
    expect(gateway.disconnectUser).not.toHaveBeenCalled();
    expect(mailService.sendModerationNoticeEmail).toHaveBeenCalledTimes(1);
    const [to, notice] = mailService.sendModerationNoticeEmail.mock.calls[0];
    expect(to).toBe('author@example.test');
    expect(notice).toMatchObject({
      fullName: 'Test Author',
      categoryLabel: 'Harassment or bullying',
      contentRemoved: true,
      accountSuspended: false,
    });
    expect(violationModel.docs[0].emailStatus).toBe(ModerationEmailStatus.SENT);
  });

  it('suspends the account for a severe high-confidence violation without deleting anything', async () => {
    const violation: any = await service.enforce(
      base({
        categories: ['harassment/threatening'],
        categoryScores: { 'harassment/threatening': 97 },
      }),
    );
    await flush();
    expect(violation.action).toBe(
      ModerationAction.CONTENT_REMOVED_ACCOUNT_SUSPENDED,
    );
    const [filter, update] = userModel.updateOne.mock.calls[0];
    expect(filter.suspendedAt).toEqual({ $exists: false });
    expect(update.$set).toMatchObject({ isActive: false });
    expect(update.$set.suspendedAt).toBeInstanceOf(Date);
    expect(update.$unset).toEqual({ refreshTokenHash: 1 });
    expect(userModel.deleteOne).toBeUndefined();
    expect(gateway.disconnectUser).toHaveBeenCalledWith(
      authorId,
      'account:suspended',
      expect.objectContaining({ message: expect.any(String) }),
    );
    expect(
      mailService.sendModerationNoticeEmail.mock.calls[0][1].accountSuspended,
    ).toBe(true);
  });

  it('suspends for a high-confidence violent threat', async () => {
    const violation: any = await service.enforce(
      base({
        categories: ['violence', 'harassment'],
        categoryScores: { violence: 95, harassment: 64 },
      }),
    );
    expect(violation.action).toBe(ModerationAction.CONTENT_REMOVED_ACCOUNT_SUSPENDED);
    expect(gateway.disconnectUser).toHaveBeenCalledTimes(1);
  });

  it('does not suspend a severe category below the suspension threshold', async () => {
    const violation: any = await service.enforce(
      base({
        categories: ['hate/threatening'],
        categoryScores: { 'hate/threatening': 72 },
        confidenceScore: 72,
      }),
    );
    expect(violation.action).toBe(ModerationAction.CONTENT_REMOVED);
    expect(userModel.updateOne).not.toHaveBeenCalled();
  });

  it('holds ambiguous results for review with no penalty and no email', async () => {
    const violation: any = await service.enforce(
      base({ verdict: ModerationVerdict.LOW_CONFIDENCE, confidenceScore: 55 }),
    );
    await flush();
    expect(violation.action).toBe(ModerationAction.HELD_FOR_REVIEW);
    expect(violation.emailStatus).toBe(ModerationEmailStatus.NOT_REQUIRED);
    expect(mailService.sendModerationNoticeEmail).not.toHaveBeenCalled();
    expect(userModel.updateOne).not.toHaveBeenCalled();
  });

  it('enforces one moderation result only once (no duplicate suspension or email)', async () => {
    const input = base({
      categories: ['harassment/threatening'],
      categoryScores: { 'harassment/threatening': 97 },
    });
    await service.enforce(input);
    await service.enforce(input);
    await flush();
    expect(violationModel.docs).toHaveLength(1);
    expect(userModel.updateOne).toHaveBeenCalledTimes(1);
    expect(gateway.disconnectUser).toHaveBeenCalledTimes(1);
    expect(mailService.sendModerationNoticeEmail).toHaveBeenCalledTimes(1);
  });

  it('records a failed email without undoing the enforcement', async () => {
    mailService.sendModerationNoticeEmail.mockRejectedValue(
      new Error('SMTP down'),
    );
    const violation: any = await service.enforce(base());
    await flush();
    await flush();
    expect(violation.contentRemoved).toBe(true);
    expect(violationModel.docs[0].emailStatus).toBe(
      ModerationEmailStatus.FAILED,
    );
  });

  it('moves rejected media out of the public uploads folder', async () => {
    const name = `moderation-spec-${Date.now()}.png`;
    mkdirSync(uploadsRoot(), { recursive: true });
    const source = join(uploadsRoot(), name);
    writeFileSync(source, 'not really an image');
    const target = quarantinePathFor(source);
    try {
      await service.enforce(
        base({ mediaUrls: [`http://localhost:3000/uploads/${name}`] }),
      );
      expect(existsSync(source)).toBe(false);
      expect(existsSync(target)).toBe(true);
      expect(violationModel.docs[0].quarantinedMedia).toEqual([target]);
    } finally {
      rmSync(source, { force: true });
      rmSync(target, { force: true });
    }
  });
});
