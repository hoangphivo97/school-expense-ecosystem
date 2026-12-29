import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DepartmentFundStatus } from '@school-expense-ecosystem/finance/types';

export class DepartmentFundAlreadyExistsException extends ConflictException {
  constructor(fundId: string) {
    super(`Department fund "${fundId}" already exists for the specified fiscal year.`);
  }
}

export class DepartmentFundNotFoundException extends NotFoundException {
  constructor(fundId: string) {
    super(`Department fund "${fundId}" was not found.`);
  }
}

export class DepartmentFundInactiveException extends BadRequestException {
  constructor(fundId: string, status: DepartmentFundStatus) {
    super(`Cannot modify department fund "${fundId}" while its status is ${status}.`);
  }
}

export class InsufficientDepartmentBudgetException extends BadRequestException {
  constructor(available: number, requested: number) {
    super(
      `Insufficient remaining budget. Available: ${available}, requested deduction: ${requested}.`
    );
  }
}

export class InvalidBudgetAmountException extends BadRequestException {
  constructor(message: string) {
    super(message);
  }
}

export class InvalidBudgetAuditMetadataException extends BadRequestException {
  constructor(message: string) {
    super(message);
  }
}

export class DepartmentFacultyNotFoundException extends BadRequestException {
  constructor(facultyId: string) {
    super(`Faculty "${facultyId}" does not exist in the institution directory.`);
  }
}

export class BudgetAccessDeniedException extends ForbiddenException {
  constructor(message = 'You do not have permission to access or modify this budget resource.') {
    super(message);
  }
}