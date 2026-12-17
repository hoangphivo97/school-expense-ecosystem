import { IsNotEmpty, IsString, MinLength, MaxLength, Matches, IsEnum, IsDateString } from 'class-validator';
import { FacultyId } from '@school-expense-ecosystem/shared/types';
import { CompleteOnboardingPayload } from '@school-expense-ecosystem/auth/types';

export class OnboardingDto implements CompleteOnboardingPayload{
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[a-zA-Z\u4e00-\u9fff\s]*$/, {
    message: 'Full name can only contain English letters, unaccented Vietnamese, or Traditional Chinese characters and spaces.',
  })
  fullName!: string;

  @IsNotEmpty()
  @IsEnum(FacultyId, { message: 'Invalid faculty identifier.' })
  facultyId!: FacultyId;

  @IsNotEmpty()
  @IsString()
  @Matches(/\S/, { message: 'User code must contain at least one non-whitespace character.' })
  userCode!: string;

  @IsNotEmpty()
  @IsDateString({}, { message: 'Date of birth must be a valid ISO date string.' })
  dateOfBirth!: string;
}