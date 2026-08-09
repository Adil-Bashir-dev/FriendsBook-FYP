import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type OtpDocument = HydratedDocument<Otp>;

export enum OtpPurpose {
  REGISTRATION = 'registration',
  PASSWORD_RESET = 'password_reset',
}

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Otp {
  @Prop({ required: true, lowercase: true, trim: true, index: true })
  email!: string;

  @Prop({ required: true })
  code!: string;

  @Prop({ required: true, enum: OtpPurpose })
  purpose!: OtpPurpose;

  @Prop({ required: true })
  expiresAt!: Date;

  // Pending registration payload (password already hashed)
  @Prop({ required: false })
  fullName?: string;

  @Prop({ required: false })
  passwordHash?: string;
}

export const OtpSchema = SchemaFactory.createForClass(Otp);

// Auto-remove expired OTP docs shortly after expiry
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
