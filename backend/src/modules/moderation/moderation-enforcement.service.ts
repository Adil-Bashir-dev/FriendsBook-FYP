import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { existsSync } from 'fs';
import { copyFile, mkdir, rename, unlink } from 'fs/promises';
import { Model, Types } from 'mongoose';
import {
  MailDeliveryError,
  MailService,
  ModerationNotice,
} from '../mail/mail.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { User, UserDocument } from '../users/schemas/user.schema';
import {
  localUploadPath,
  quarantinePathFor,
  quarantineRoot,
} from './media/moderation-media';
import {
  ModerationContentType,
  ModerationVerdict,
} from './schemas/moderation-queue.schema';
import {
  ModerationAction,
  ModerationEmailStatus,
  ModerationViolation,
  ModerationViolationDocument,
} from './schemas/moderation-violation.schema';

/** Categories serious enough to suspend the account when detected with high confidence. */
export const SEVERE_CATEGORIES = new Set([
  'sexual/minors',
  'harassment/threatening',
  'hate/threatening',
  'illicit/violent',
  'self-harm/instructions',
  // Threats of violence ("I will kill you") score highest here, not as harassment/threatening.
  'violence',
]);

const CATEGORY_TEXT: Record<string, { label: string; explanation: string }> = {
  harassment: {
    label: 'Harassment or bullying',
    explanation: 'Abusive or bullying language directed at other people.',
  },
  'harassment/threatening': {
    label: 'Threats and harassment',
    explanation:
      'Language that threatens, intimidates or encourages harm against others.',
  },
  hate: {
    label: 'Hate speech',
    explanation:
      'Content that attacks or demeans people because of who they are.',
  },
  'hate/threatening': {
    label: 'Hateful threats',
    explanation:
      'Hateful content that includes threats or calls for violence against a group.',
  },
  sexual: {
    label: 'Sexual content or nudity',
    explanation:
      'Sexually explicit material or nudity that is not allowed on FriendsBook.',
  },
  'sexual/minors': {
    label: 'Sexual content involving minors',
    explanation:
      'Sexual content involving minors, which is strictly prohibited.',
  },
  violence: {
    label: 'Violent content',
    explanation: 'Content that depicts or encourages violence.',
  },
  'violence/graphic': {
    label: 'Graphic violence',
    explanation: 'Graphic or disturbing images of violence or injury.',
  },
  'self-harm': {
    label: 'Self-harm',
    explanation: 'Content that depicts or promotes self-harm.',
  },
  'self-harm/intent': {
    label: 'Self-harm',
    explanation: 'Content that expresses intent to self-harm.',
  },
  'self-harm/instructions': {
    label: 'Encouraging self-harm',
    explanation: 'Content that encourages or gives instructions for self-harm.',
  },
  illicit: {
    label: 'Dangerous or illegal activity',
    explanation: 'Content that promotes or gives guidance on illegal activity.',
  },
  'illicit/violent': {
    label: 'Dangerous or illegal activity',
    explanation: 'Content that promotes violent or dangerous illegal activity.',
  },
};

const CONTENT_LABEL: Record<string, string> = {
  [ModerationContentType.POST]: 'post',
  [ModerationContentType.IMAGE]: 'post',
  [ModerationContentType.REEL]: 'video',
  [ModerationContentType.STORY]: 'story',
  [ModerationContentType.COMMENT]: 'comment',
};

/** Waits before sending a notice again after a temporary provider or network failure. */
const NOTICE_RETRY_DELAYS_MS = [5000, 30000];
/** How long after acceptance the provider is asked whether the notice was delivered. */
const DELIVERY_CHECK_DELAY_MS = 60000;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export type EnforcementInput = {
  authorId: string;
  queueId: string;
  contentType: ModerationContentType;
  contentId?: string;
  verdict: ModerationVerdict;
  confidenceScore: number | null;
  categories: string[];
  categoryScores: Record<string, number>;
  reason: string;
  mediaUrls: string[];
};

@Injectable()
export class ModerationEnforcementService {
  private readonly logger = new Logger(ModerationEnforcementService.name);

  constructor(
    @InjectModel(ModerationViolation.name)
    private readonly violationModel: Model<ModerationViolationDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly mailService: MailService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly configService: ConfigService,
  ) {}

  /** Decides the action for a rejected item. Ambiguous results never penalise the account. */
  decideAction(
    input: Pick<
      EnforcementInput,
      'verdict' | 'categories' | 'categoryScores' | 'confidenceScore'
    >,
  ) {
    if (input.verdict !== ModerationVerdict.UNSAFE) {
      return ModerationAction.HELD_FOR_REVIEW;
    }
    const threshold =
      this.configService.get<number>('moderation.suspendThreshold') ?? 85;
    const severe = input.categories.some((category) => {
      if (!SEVERE_CATEGORIES.has(category)) return false;
      const score =
        input.categoryScores[category] ?? input.confidenceScore ?? 0;
      return score >= threshold;
    });
    return severe
      ? ModerationAction.CONTENT_REMOVED_ACCOUNT_SUSPENDED
      : ModerationAction.CONTENT_REMOVED;
  }

  /**
   * Records and enforces one rejection exactly once (keyed by the moderation result):
   * hides its media, suspends the account for severe violations, then emails the author.
   */
  async enforce(input: EnforcementInput) {
    if (
      !Types.ObjectId.isValid(input.authorId) ||
      !Types.ObjectId.isValid(input.queueId)
    ) {
      return null;
    }
    const action = this.decideAction(input);
    const suspend =
      action === ModerationAction.CONTENT_REMOVED_ACCOUNT_SUSPENDED;
    const notify = action !== ModerationAction.HELD_FOR_REVIEW;

    let violation: ModerationViolationDocument;
    try {
      violation = await this.violationModel.create({
        userId: new Types.ObjectId(input.authorId),
        queueId: new Types.ObjectId(input.queueId),
        contentType: input.contentType,
        ...(input.contentId && Types.ObjectId.isValid(input.contentId)
          ? { contentId: new Types.ObjectId(input.contentId) }
          : {}),
        categories: input.categories,
        categoryScores: input.categoryScores,
        verdict: input.verdict,
        ...(typeof input.confidenceScore === 'number'
          ? { confidenceScore: input.confidenceScore }
          : {}),
        reason: input.reason,
        action,
        contentRemoved: true,
        accountSuspended: suspend,
        emailStatus: notify
          ? ModerationEmailStatus.PENDING
          : ModerationEmailStatus.NOT_REQUIRED,
      });
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        // Already enforced for this moderation result.
        return this.violationModel
          .findOne({ queueId: new Types.ObjectId(input.queueId) })
          .exec();
      }
      throw error;
    }

    const quarantined = await this.quarantineMedia(input.mediaUrls);
    if (quarantined.length) {
      await this.violationModel
        .updateOne(
          { _id: violation._id },
          { $set: { quarantinedMedia: quarantined } },
        )
        .exec();
    }

    let alreadySuspended = false;
    if (suspend) {
      alreadySuspended = !(await this.suspendAccount(
        input.authorId,
        violation,
      ));
    }

    this.logger.log(
      `MODERATION_ENFORCED violation=${violation._id.toString()} user=${input.authorId} action=${action} categories=${input.categories.join('|') || 'none'}`,
    );

    if (alreadySuspended) {
      // One suspension, one email: the author was already told when it started.
      await this.setEmailStatus(
        violation._id.toString(),
        ModerationEmailStatus.NOT_REQUIRED,
      );
      this.logger.log(
        `Moderation notice skipped for violation ${violation._id.toString()}: the account was already suspended.`,
      );
    } else if (notify) {
      // The email never decides or undoes enforcement; a failure is only recorded.
      void this.sendNotice(violation._id.toString()).catch((error: unknown) => {
        this.logger.error(
          `Moderation notice email failed for violation ${violation._id.toString()}: ${errorText(error)}`,
        );
      });
    }
    return violation;
  }

  async attachContent(queueId: string, contentId: string) {
    if (!Types.ObjectId.isValid(queueId) || !Types.ObjectId.isValid(contentId))
      return;
    await this.violationModel
      .updateOne(
        { queueId: new Types.ObjectId(queueId) },
        { $set: { contentId: new Types.ObjectId(contentId) } },
      )
      .exec();
  }

  /** Tells the author's open sessions that their content was published or removed. */
  notifyAuthor(
    authorId: string,
    payload: {
      contentId: string;
      contentType: 'post' | 'reel' | 'story';
      status: 'published' | 'rejected';
      message: string;
    },
  ) {
    try {
      this.notificationsGateway.emitToUsers(
        [authorId],
        'moderation:update',
        payload,
      );
    } catch {
      // A missed live update must not affect the moderation result.
    }
  }

  /** Returns false when the account was already suspended. */
  private async suspendAccount(
    userId: string,
    violation: ModerationViolationDocument,
  ) {
    const text = this.describe(violation.categories);
    const category = text.label;
    const result = await this.userModel
      .updateOne(
        { _id: new Types.ObjectId(userId), suspendedAt: { $exists: false } },
        {
          $set: {
            isActive: false,
            suspendedAt: new Date(),
            suspensionReason: `Community Guidelines violation: ${category}`,
            suspensionViolationId: violation._id.toString(),
          },
          // Ends refresh-token sessions; access tokens are refused because isActive is false.
          $unset: { refreshTokenHash: 1 },
        },
      )
      .exec();
    // Shown in the app's suspension popup; only labels, never scores or provider data.
    this.notificationsGateway.disconnectUser(userId, 'account:suspended', {
      message:
        'Your account has been temporarily suspended for violating the FriendsBook Community Guidelines. Check your email for details.',
      categoryLabel: category,
      explanation: text.explanation,
      contentLabel: CONTENT_LABEL[violation.contentType] ?? 'content',
      contentRemoved: violation.contentRemoved,
      accountSuspended: true,
    });
    return result.modifiedCount > 0;
  }

  private async sendNotice(violationId: string) {
    const claimed = await this.violationModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(violationId),
          emailStatus: ModerationEmailStatus.PENDING,
        },
        { $set: { emailStatus: ModerationEmailStatus.SENDING } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) return;
    const user = await this.userModel
      .findById(claimed.userId)
      .select('email fullName')
      .lean();
    if (!user?.email) {
      this.logger.error(
        `Moderation notice not sent for violation ${violationId}: the account has no email address.`,
      );
      await this.setEmailStatus(violationId, ModerationEmailStatus.FAILED);
      return;
    }
    const text = this.describe(claimed.categories);
    try {
      const { accepted, messageId } = await this.sendWithRetry(
        violationId,
        user.email,
        {
          fullName: user.fullName || 'there',
          contentLabel: CONTENT_LABEL[claimed.contentType] ?? 'content',
          categoryLabel: text.label,
          explanation: text.explanation,
          contentRemoved: claimed.contentRemoved,
          accountSuspended: claimed.accountSuspended,
        },
      );
      await this.setEmailStatus(
        violationId,
        accepted ? ModerationEmailStatus.SENT : ModerationEmailStatus.FAILED,
        messageId,
      );
      if (!accepted) return;
      this.logger.log(
        `Moderation notice accepted by Brevo for violation ${violationId} messageId=${messageId ?? 'unknown'} (delivery not confirmed yet)`,
      );
      if (messageId) this.scheduleDeliveryCheck(violationId, messageId);
    } catch (error) {
      await this.setEmailStatus(violationId, ModerationEmailStatus.FAILED);
      throw error;
    }
  }

  private async sendWithRetry(
    violationId: string,
    to: string,
    notice: ModerationNotice,
  ) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.mailService.sendModerationNoticeEmail(to, notice);
      } catch (error) {
        const delay = NOTICE_RETRY_DELAYS_MS[attempt];
        const retryable = error instanceof MailDeliveryError && error.retryable;
        if (!retryable || delay === undefined) throw error;
        this.logger.warn(
          `Moderation notice for violation ${violationId} not accepted, trying again in ${delay / 1000}s: ${errorText(error)}`,
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  /** Records what happened after acceptance. Never resends, so it cannot cause duplicates. */
  private scheduleDeliveryCheck(violationId: string, messageId: string) {
    const timer = setTimeout(() => {
      void this.recordDelivery(violationId, messageId).catch(
        (error: unknown) => {
          this.logger.warn(
            `Could not check delivery of the moderation notice for violation ${violationId}: ${errorText(error)}`,
          );
        },
      );
    }, DELIVERY_CHECK_DELAY_MS);
    timer.unref();
  }

  private async recordDelivery(violationId: string, messageId: string) {
    const { state, detail } =
      await this.mailService.getDeliveryState(messageId);
    await this.violationModel
      .updateOne(
        { _id: new Types.ObjectId(violationId) },
        { $set: { emailDelivery: state } },
      )
      .exec();
    const line = `Moderation notice for violation ${violationId}: ${state} (${detail}) messageId=${messageId}`;
    if (state === 'delivered') this.logger.log(line);
    else this.logger.warn(line);
  }

  private async setEmailStatus(
    violationId: string,
    status: ModerationEmailStatus,
    messageId?: string,
  ) {
    await this.violationModel
      .updateOne(
        { _id: new Types.ObjectId(violationId) },
        {
          $set: {
            emailStatus: status,
            ...(status === ModerationEmailStatus.SENT
              ? { emailSentAt: new Date() }
              : {}),
            ...(messageId ? { emailMessageId: messageId } : {}),
          },
        },
      )
      .exec();
  }

  private describe(categories: string[]) {
    for (const category of categories) {
      if (CATEGORY_TEXT[category]) return CATEGORY_TEXT[category];
    }
    return {
      label: 'Prohibited content',
      explanation:
        'Content that is not allowed under the FriendsBook Community Guidelines.',
    };
  }

  /** Moves rejected media out of the public uploads folder, keeping it for audit. */
  private async quarantineMedia(urls: string[]) {
    const moved: string[] = [];
    for (const url of urls) {
      const source = localUploadPath(url);
      if (!source || !existsSync(source)) continue;
      const target = quarantinePathFor(source);
      try {
        await mkdir(quarantineRoot(), { recursive: true });
        try {
          await rename(source, target);
        } catch {
          await copyFile(source, target);
          await unlink(source);
        }
        moved.push(target);
      } catch (error) {
        this.logger.warn(
          `Could not quarantine rejected media: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return moved;
  }
}
