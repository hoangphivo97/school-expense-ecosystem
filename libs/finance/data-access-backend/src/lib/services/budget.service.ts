import { Injectable, Logger } from '@nestjs/common';
import {
  AdjustDepartmentFundPayload,
  AuditableBudgetPayload,
  BudgetAuditActor,
  BudgetReferenceDocType,
  BudgetTransactionType,
  DeductDepartmentFundPayload,
  DepartmentFund,
  DepartmentFundStatus,
  GetAnnualFundsQueryPayload,
  GetBudgetAuditLogsQueryPayload,
  InitializeDepartmentFundPayload,
  PaginatedBudgetAuditLogs,
  TopUpDepartmentFundPayload,
} from '@school-expense-ecosystem/finance/types';
import { AuthenticatedUser, FacultyId, Role } from '@school-expense-ecosystem/shared/types';
import {
  BudgetAccessDeniedException,
  DepartmentFacultyNotFoundException,
  DepartmentFundNotFoundException,
  InvalidBudgetAmountException,
  InvalidBudgetAuditMetadataException,
} from '../exceptions/budget.exception';
import { BudgetAccessPolicy } from '../policies/budget-access.policy';
import { DepartmentFundRepository } from '../repositories/abstracts/department-fund.repository';
import { FacultyRepository } from '../repositories/abstracts/faculty.repository';

@Injectable()
export class BudgetBackendService {
  private readonly logger = new Logger(BudgetBackendService.name);

  constructor(
    private readonly departmentFundRepo: DepartmentFundRepository,
    private readonly facultyRepo: FacultyRepository
  ) {}

  async initializeDepartmentFund(
    user: AuthenticatedUser,
    payload: InitializeDepartmentFundPayload
  ): Promise<DepartmentFund> {
    this.assertFinanceMutationAccess(user);

    if (!Number.isFinite(payload.totalBudget) || payload.totalBudget <= 0) {
      throw new InvalidBudgetAmountException('Total budget allocation must be greater than 0.');
    }

    this.validateAuditMetadata(payload);

    const faculty = await this.facultyRepo.findById(payload.facultyId);
    if (!faculty) {
      throw new DepartmentFacultyNotFoundException(payload.facultyId);
    }

    const fundId = `${payload.facultyId.toUpperCase()}_DEPT_${payload.year}`;
    const timestampIso = new Date().toISOString();

    this.logger.log(
      `Initializing department fund ${fundId} with budget ${payload.totalBudget} by ${user.uid}`
    );

    return this.departmentFundRepo.createFund(
      {
        fundId,
        facultyId: payload.facultyId,
        year: payload.year,
        totalBudget: payload.totalBudget,
        allocatedBudget: 0,
        remainingBudget: payload.totalBudget,
        status: DepartmentFundStatus.ACTIVE,
        createdAt: timestampIso,
        updatedAt: timestampIso,
      },
      {
        referenceDocType: payload.referenceDocType,
        referenceDocNo: payload.referenceDocNo.trim(),
        reason: payload.reason.trim(),
      },
      this.extractActor(user)
    );
  }

  async topUpDepartmentFund(
    user: AuthenticatedUser,
    fundId: string,
    payload: TopUpDepartmentFundPayload
  ): Promise<DepartmentFund> {
    return this.executeFundAdjustment(user, fundId, BudgetTransactionType.TOP_UP, payload);
  }

  async deductDepartmentFund(
    user: AuthenticatedUser,
    fundId: string,
    payload: DeductDepartmentFundPayload
  ): Promise<DepartmentFund> {
    return this.executeFundAdjustment(user, fundId, BudgetTransactionType.DEDUCTION, payload);
  }

  async getAnnualDepartmentFundsOverview(
    user: AuthenticatedUser,
    query: GetAnnualFundsQueryPayload = {}
  ): Promise<DepartmentFund[]> {
    const scopedFacultyId = this.resolveReadableFacultyScope(user, query.facultyId);
    const parsedYear = Number(query.year);
    const targetYear =
      query.year !== undefined && Number.isInteger(parsedYear)
        ? parsedYear
        : new Date().getFullYear();

    return this.departmentFundRepo.findAllByYear(targetYear, scopedFacultyId);
  }

  async getBudgetAuditLogs(
    user: AuthenticatedUser,
    query: GetBudgetAuditLogsQueryPayload = {}
  ): Promise<PaginatedBudgetAuditLogs> {
    if (BudgetAccessPolicy.canViewAllFaculties(user)) {
      return this.departmentFundRepo.findAuditLogs(query);
    }

    if (user.role === Role.LEVEL_2_DEAN) {
      if (query.fundId) {
        const normalizedFundId = query.fundId.trim().toUpperCase();
        const fund = await this.departmentFundRepo.findById(normalizedFundId);
        if (!fund) {
          throw new DepartmentFundNotFoundException(normalizedFundId);
        }

        if (!BudgetAccessPolicy.canViewFaculty(user, fund.facultyId)) {
          throw new BudgetAccessDeniedException(
            'Faculty Deans can only inspect audit logs for their own faculty fund.'
          );
        }

        return this.departmentFundRepo.findAuditLogs({
          ...query,
          fundId: normalizedFundId,
          facultyId: user.facultyId,
        });
      }

      if (query.facultyId && query.facultyId !== user.facultyId) {
        throw new BudgetAccessDeniedException(
          'Faculty Deans cannot query budget audit logs of other faculties.'
        );
      }

      return this.departmentFundRepo.findAuditLogs({
        ...query,
        facultyId: user.facultyId,
      });
    }

    throw new BudgetAccessDeniedException();
  }

  private resolveReadableFacultyScope(
    user: AuthenticatedUser,
    requestedFacultyId?: FacultyId
  ): FacultyId | undefined {
    if (BudgetAccessPolicy.canViewAllFaculties(user)) {
      return requestedFacultyId;
    }

    if (user.role === Role.LEVEL_2_DEAN) {
      if (requestedFacultyId && requestedFacultyId !== user.facultyId) {
        throw new BudgetAccessDeniedException(
          'Faculty Deans can only view budget allocations for their assigned faculty.'
        );
      }
      return user.facultyId;
    }

    throw new BudgetAccessDeniedException();
  }

  private assertFinanceMutationAccess(user: AuthenticatedUser): void {
    if (!BudgetAccessPolicy.canMutateFunds(user)) {
      throw new BudgetAccessDeniedException(
        'Only Finance officers possess authority to manage institutional funds.'
      );
    }
  }

  private async executeFundAdjustment(
    user: AuthenticatedUser,
    fundId: string,
    type: BudgetTransactionType.TOP_UP | BudgetTransactionType.DEDUCTION,
    payload: AdjustDepartmentFundPayload
  ): Promise<DepartmentFund> {
    this.assertFinanceMutationAccess(user);

    const normalizedFundId = fundId?.trim().toUpperCase();
    if (!normalizedFundId) {
      throw new InvalidBudgetAmountException('Department fund ID is required.');
    }

    if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
      const actionLabel = type === BudgetTransactionType.TOP_UP ? 'Top-up' : 'Deduction';
      throw new InvalidBudgetAmountException(
        `${actionLabel} amount must be strictly greater than 0.`
      );
    }

    this.validateAuditMetadata(payload);

    this.logger.log(
      `Executing ${type} of ${payload.amount} on fund ${normalizedFundId} by ${user.uid}`
    );

    return this.departmentFundRepo.adjustFundBalance(
      normalizedFundId,
      type,
      {
        amount: payload.amount,
        referenceDocType: payload.referenceDocType,
        referenceDocNo: payload.referenceDocNo.trim(),
        reason: payload.reason.trim(),
      },
      this.extractActor(user)
    );
  }

  private validateAuditMetadata(audit: AuditableBudgetPayload): void {
    if (!Object.values(BudgetReferenceDocType).includes(audit.referenceDocType)) {
      throw new InvalidBudgetAuditMetadataException(
        'Valid audit reference document type is required.'
      );
    }

    if (!audit.referenceDocNo || audit.referenceDocNo.trim().length < 3) {
      throw new InvalidBudgetAuditMetadataException(
        'Audit reference document number must be at least 3 characters long.'
      );
    }

    if (!audit.reason || audit.reason.trim().length < 5) {
      throw new InvalidBudgetAuditMetadataException(
        'Audit reason must be at least 5 characters long.'
      );
    }
  }

  private extractActor(user: AuthenticatedUser): BudgetAuditActor {
    return {
      uid: user.uid,
      email: user.email,
    };
  }
}