import { IsIn } from 'class-validator';
import {
  REACTION_TYPES,
  type ReactionType,
} from '../../../common/constants/reaction.constants';

export class ReactToPostDto {
  @IsIn(REACTION_TYPES)
  reaction!: ReactionType;
}
