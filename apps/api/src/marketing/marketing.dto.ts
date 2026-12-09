import { IsBoolean, IsDateString, IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class SaveCampaignDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  subject!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20_000)
  body!: string;

  @IsIn(['all', 'lead', 'active'])
  audienceStatus!: 'all' | 'lead' | 'active';
}

export class ConsentDto {
  @IsBoolean()
  consented!: boolean;

  @IsBoolean()
  confirmed!: boolean;
}

export class StartPlaybookDto {
  @IsString()
  @MinLength(1)
  customerId!: string;

  @IsIn(['new-lead', 'quote-follow-up', 'customer-onboarding'])
  playbookKey!: 'new-lead' | 'quote-follow-up' | 'customer-onboarding';

  @IsDateString()
  startAt!: string;
}
