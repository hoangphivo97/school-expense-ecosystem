import {
  AuditableBudgetPayload,
  BudgetReferenceDocType,
} from '@school-expense-ecosystem/finance/types';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class AuditableBudgetDto implements AuditableBudgetPayload {
  @IsEnum(BudgetReferenceDocType)
  @IsNotEmpty()
  referenceDocType!: BudgetReferenceDocType;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @IsNotEmpty()
  referenceDocNo!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @IsNotEmpty()
  reason!: string;
}