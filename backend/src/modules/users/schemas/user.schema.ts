import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class User {
  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  // Optional for Google-only accounts
  @Prop({ required: false })
  passwordHash?: string;

  @Prop({ required: false, index: true })
  googleId?: string;

  @Prop({ required: false })
  profilePicture?: string;

  @Prop({ required: false, default: '' })
  bio?: string;

  @Prop({ required: false, default: '' })
  location?: string;

  @Prop({ type: [String], default: [] })
  interests!: string[];

  @Prop({ required: true, default: 'user' })
  role!: string;

  @Prop({ required: true, default: true })
  isActive!: boolean;

  // Required to enforce UC-2 lockout behavior (not listed in SDD User dictionary)
  @Prop({ required: true, default: 0 })
  failedLoginAttempts!: number;

  @Prop({ required: false })
  lockUntil?: Date;

  /** Set while the account is suspended by moderation (reversible: clear these and set isActive). */
  @Prop({ required: false })
  suspendedAt?: Date;

  @Prop({ required: false })
  suspensionReason?: string;

  @Prop({ required: false })
  suspensionViolationId?: string;

  // SEC-2: store refresh token hashed
  @Prop({ required: false })
  refreshTokenHash?: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
