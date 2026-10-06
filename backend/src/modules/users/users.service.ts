import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { Model, Types } from 'mongoose';
import {
  isStrongPassword,
  PASSWORD_RULE_MESSAGE,
} from '../../common/utils/password.util';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User, UserDocument } from './schemas/user.schema';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly userModel: Model<UserDocument>) {}

  create(data: Partial<User>): Promise<UserDocument> {
    return this.userModel.create(data);
  }

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase().trim() }).exec();
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  findByGoogleId(googleId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ googleId }).exec();
  }

  findByIds(ids: string[]): Promise<UserDocument[]> {
    const objectIds = ids
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objectIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.userModel
      .find({ _id: { $in: objectIds }, isActive: true })
      .exec();
  }

  async searchByNameOrEmail(query: string, excludeUserId?: string, limit = 20) {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    const filter: Record<string, unknown> = {
      isActive: true,
      $or: [
        { fullName: { $regex: trimmed, $options: 'i' } },
        { email: { $regex: trimmed, $options: 'i' } },
      ],
    };

    if (excludeUserId && Types.ObjectId.isValid(excludeUserId)) {
      filter._id = { $ne: new Types.ObjectId(excludeUserId) };
    }

    return this.userModel.find(filter).limit(Math.min(limit, 50)).exec();
  }

  async updateById(id: string, update: Partial<User>): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(id, update, { returnDocument: 'after' }).exec();
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserDocument> {
    const update: Partial<User> = {};
    if (dto.fullName !== undefined) update.fullName = dto.fullName.trim();
    if (dto.bio !== undefined) update.bio = dto.bio;
    if (dto.location !== undefined) update.location = dto.location;
    if (dto.interests !== undefined) {
      update.interests = dto.interests.map((item) => item.trim()).filter(Boolean);
    }
    if (dto.profilePicture !== undefined) {
      const trimmed = dto.profilePicture.trim();
      update.profilePicture = trimmed.length > 0 ? trimmed : undefined;
    }

    const user = await this.userModel
      .findByIdAndUpdate(userId, update, { returnDocument: 'after' })
      .exec();
    if (!user || !user.isActive) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    confirmPassword: string,
  ) {
    if (newPassword !== confirmPassword) {
      throw new BadRequestException('New password and confirmation do not match.');
    }
    if (!isStrongPassword(newPassword)) {
      throw new BadRequestException(PASSWORD_RULE_MESSAGE);
    }
    const user = await this.findById(userId);
    if (!user || !user.isActive) {
      throw new NotFoundException('User not found');
    }
    if (!user.passwordHash) {
      throw new BadRequestException(
        'This account uses Google sign-in and does not have a password to change.',
      );
    }
    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    await user.save();
    return { message: 'Password updated.' };
  }

  toPublicUser(user: UserDocument) {
    return {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      profilePicture: user.profilePicture ?? null,
      bio: user.bio ?? '',
      location: user.location ?? '',
      interests: user.interests ?? [],
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    };
  }
}
