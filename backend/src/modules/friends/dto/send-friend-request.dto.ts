import { IsMongoId } from 'class-validator';

export class SendFriendRequestDto {
  @IsMongoId()
  receiverId!: string;
}
