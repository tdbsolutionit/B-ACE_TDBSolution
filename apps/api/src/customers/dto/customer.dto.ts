import { Type } from 'class-transformer';
import { IsArray, IsEmail, IsIn, IsOptional, IsString, ValidateIf, ValidateNested } from 'class-validator';
import { BulkDeleteDto } from '../../common/dto/bulk-delete.dto';

export class CustomerDto {
  @IsString()
  name!: string;

  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @ValidateIf((_object, value) => value !== '') @IsEmail() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() taxCode?: string;
  @IsOptional() @IsString() industry?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() contactPhone?: string;
  @IsOptional() @ValidateIf((_object, value) => value !== '') @IsEmail() contactEmail?: string;
  @IsOptional() @IsString() contactDepartment?: string;
  @IsOptional() @IsString() contactNotes?: string;

  @IsOptional()
  @IsIn(['personal', 'business', 'individual'])
  type?: 'personal' | 'business' | 'individual';

  @IsOptional()
  @IsIn(['lead', 'active', 'inactive'])
  status?: 'lead' | 'active' | 'inactive';

  @IsOptional() @IsString() sourceName?: string;
  @IsOptional() @IsString() notes?: string;
}

export class CustomerPatchDto {
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() shortCode?: string;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @ValidateIf((_object, value) => value !== '') @IsEmail() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() taxCode?: string;
  @IsOptional() @IsString() industry?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() contactPhone?: string;
  @IsOptional() @ValidateIf((_object, value) => value !== '') @IsEmail() contactEmail?: string;
  @IsOptional() @IsString() contactDepartment?: string;
  @IsOptional() @IsString() contactNotes?: string;

  @IsOptional()
  @IsIn(['personal', 'business', 'individual'])
  type?: 'personal' | 'business' | 'individual';

  @IsOptional()
  @IsIn(['lead', 'active', 'inactive'])
  status?: 'lead' | 'active' | 'inactive';

  @IsOptional() @IsString() sourceName?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ImportRow {
  @IsString()
  name!: string;

  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() company?: string;
  @IsOptional() @IsString() taxCode?: string;
  
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() shortCode?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() industry?: string;
  @IsOptional() @IsString() website?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() sourceName?: string;
}

export class ImportDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportRow)
  rows!: ImportRow[];
}

export class BulkAssignDto {
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @IsString()
  assignedTo!: string;
}

export class BulkStatusDto {
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @IsIn(['lead', 'active', 'inactive'])
  status!: 'lead' | 'active' | 'inactive';
}
