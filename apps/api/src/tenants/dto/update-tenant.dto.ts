import { IsString, IsOptional, IsNumber } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class UpdateTenantDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  taxCode?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  website?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  bankName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  bankAccount?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  bankOwner?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  directorName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  quoteTerms?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  quoteNotes?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  quoteUnit?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  language?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  dateFormat?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  smtpHost?: string;

  @ApiPropertyOptional()
  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  smtpPort?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  smtpUser?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  smtpPass?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  smtpFromName?: string;
}