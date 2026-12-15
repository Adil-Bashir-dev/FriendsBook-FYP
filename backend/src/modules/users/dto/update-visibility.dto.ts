import { IsEnum } from 'class-validator';
import { ProfileVisibility } from '../../../common/constants/interest.constants';

export class UpdateVisibilityDto {
  @IsEnum(ProfileVisibility, {
    message: 'Profile visibility must be public or private.',
  })
  visibility!: ProfileVisibility;
}
