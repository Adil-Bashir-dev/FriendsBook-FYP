import { IsEmail, IsIn } from 'class-validator';
import { OtpPurpose } from '../schemas/otp.schema';

export class ResendOtpDto {
  @IsEmail()
  email!: string;

  @IsIn([OtpPurpose.REGISTRATION, OtpPurpose.PASSWORD_RESET])
  purpose!: OtpPurpose;
}
