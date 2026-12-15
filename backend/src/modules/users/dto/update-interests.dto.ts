import { ArrayMinSize, ArrayUnique, IsArray, IsIn } from 'class-validator';
import {
  INTEREST_CATEGORIES,
  InterestCategory,
  MIN_INTERESTS,
} from '../../../common/constants/interest.constants';

export class UpdateInterestsDto {
  @IsArray()
  @ArrayMinSize(MIN_INTERESTS, {
    message: `Select at least ${MIN_INTERESTS} interests.`,
  })
  @ArrayUnique({ message: 'Each interest can only be selected once.' })
  @IsIn(INTEREST_CATEGORIES, {
    each: true,
    message: 'Select interests from the available list.',
  })
  interests!: InterestCategory[];
}
