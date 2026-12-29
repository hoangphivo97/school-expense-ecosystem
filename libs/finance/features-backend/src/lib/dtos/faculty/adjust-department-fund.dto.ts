import { AdjustDepartmentFundPayload, DeductDepartmentFundPayload, DepartmentFundParamsPayload, TopUpDepartmentFundPayload } from "@school-expense-ecosystem/finance/types";
import { Transform, Type } from "class-transformer";
import { IsNumber, Min, IsNotEmpty, IsString } from "class-validator";
import { AuditableBudgetDto } from "../budget/auditable-budget.dto";

export class AdjustDepartmentFundDto
  extends AuditableBudgetDto
  implements AdjustDepartmentFundPayload {
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsNotEmpty()
  amount!: number;
}

export class TopUpDepartmentFundDto
  extends AdjustDepartmentFundDto
  implements TopUpDepartmentFundPayload { }

export class DepartmentFundParamsDto implements DepartmentFundParamsPayload {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsNotEmpty()
  fundId!: string;
}

export class DeductDepartmentFundDto
  extends AdjustDepartmentFundDto
  implements DeductDepartmentFundPayload {}
