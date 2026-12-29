import {
  BudgetTransactionType,
  GetBudgetAuditLogsQueryPayload,
} from '@school-expense-ecosystem/finance/types';
import { FacultyId } from '@school-expense-ecosystem/shared/types';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class GetBudgetAuditLogsQueryDto implements GetBudgetAuditLogsQueryPayload {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  fundId?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsEnum(FacultyId)
  facultyId?: FacultyId;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  year?: number;

  @IsOptional()
  @IsEnum(BudgetTransactionType)
  type?: BudgetTransactionType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  cursor?: string;
}