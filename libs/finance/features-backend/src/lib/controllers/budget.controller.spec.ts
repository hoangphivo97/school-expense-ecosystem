import { Reflector } from '@nestjs/core';
import { BudgetBackendService } from '@school-expense-ecosystem/finance/data-access-backend';
import {
  BudgetReferenceDocType,
  DepartmentFund,
  DepartmentFundStatus,
  PaginatedBudgetAuditLogs,
} from '@school-expense-ecosystem/finance/types';
import { ROLES_KEY } from '@school-expense-ecosystem/shared/guards-backend';
import {
  AuthenticatedUser,
  FacultyId,
  Role,
  UserStatus,
  UserType,
} from '@school-expense-ecosystem/shared/types';
import { BudgetController } from './budget.controller';

describe('BudgetController', () => {
  let controller: BudgetController;
  let budgetService: jest.Mocked<BudgetBackendService>;
  const reflector = new Reflector();

  const financeUser: AuthenticatedUser = {
    uid: 'fin-001',
    email: 'finance@university.edu.tw',
    fullName: 'Finance Officer',
    userCode: 'FIN001',
    role: Role.LEVEL_1_FINANCE,
    userType: UserType.STAFF,
    facultyId: FacultyId.FIT,
    status: UserStatus.ACTIVE,
  };

  const mockFund: DepartmentFund = {
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    year: 2026,
    totalBudget: 300000,
    allocatedBudget: 0,
    remainingBudget: 300000,
    status: DepartmentFundStatus.ACTIVE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    budgetService = {
      initializeDepartmentFund: jest.fn(),
      topUpDepartmentFund: jest.fn(),
      deductDepartmentFund: jest.fn(),
      getAnnualDepartmentFundsOverview: jest.fn(),
      getBudgetAuditLogs: jest.fn(),
    } as unknown as jest.Mocked<BudgetBackendService>;

    controller = new BudgetController(budgetService);
  });

  describe('RBAC @Roles metadata', () => {
    it('should restrict write endpoints strictly to LEVEL_1_FINANCE', () => {
      const initRoles = reflector.get<Role[]>(ROLES_KEY, controller.initializeDepartmentFund);
      const topUpRoles = reflector.get<Role[]>(ROLES_KEY, controller.topUpDepartmentFund);
      const deductRoles = reflector.get<Role[]>(ROLES_KEY, controller.deductDepartmentFund);

      expect(initRoles).toEqual([Role.LEVEL_1_FINANCE]);
      expect(topUpRoles).toEqual([Role.LEVEL_1_FINANCE]);
      expect(deductRoles).toEqual([Role.LEVEL_1_FINANCE]);
    });

    it('should allow LEVEL_1_FINANCE and LEVEL_2_DEAN on read endpoints', () => {
      const overviewRoles = reflector.get<Role[]>(
        ROLES_KEY,
        controller.getAnnualDepartmentFundsOverview
      );
      const auditRoles = reflector.get<Role[]>(ROLES_KEY, controller.getBudgetAuditLogs);

      expect(overviewRoles).toEqual([Role.LEVEL_1_FINANCE, Role.LEVEL_2_DEAN]);
      expect(auditRoles).toEqual([Role.LEVEL_1_FINANCE, Role.LEVEL_2_DEAN]);
    });
  });

  describe('Endpoint delegation', () => {
    it('should delegate initializeDepartmentFund to service', async () => {
      budgetService.initializeDepartmentFund.mockResolvedValue(mockFund);

      const dto = {
        facultyId: FacultyId.FIT,
        year: 2026,
        totalBudget: 300000,
        referenceDocType: BudgetReferenceDocType.ADMINISTRATIVE_MEETING_RESOLUTION,
        referenceDocNo: 'RES-2026-01',
        reason: 'Initial annual budget setup',
      };

      const result = await controller.initializeDepartmentFund(financeUser, dto);

      expect(result).toEqual(mockFund);
      expect(budgetService.initializeDepartmentFund).toHaveBeenCalledWith(financeUser, dto);
    });

    it('should delegate getBudgetAuditLogs to service', async () => {
      const paginated: PaginatedBudgetAuditLogs = { items: [], nextCursor: null };
      budgetService.getBudgetAuditLogs.mockResolvedValue(paginated);

      const query = { fundId: 'FIT_DEPT_2026', limit: 20 };
      const result = await controller.getBudgetAuditLogs(financeUser, query);

      expect(result).toEqual(paginated);
      expect(budgetService.getBudgetAuditLogs).toHaveBeenCalledWith(financeUser, query);
    });
  });
});