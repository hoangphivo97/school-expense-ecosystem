import { AuthenticatedUser, FacultyId, Role } from '@school-expense-ecosystem/shared/types';

/**
 * Centralizes RBAC and ReBAC authorization rules for institutional department funds.
 */
export class BudgetAccessPolicy {
  /**
   * Only Finance officers are permitted to initialize, top-up, or deduct department funds.
   */
  static canMutateFunds(user: AuthenticatedUser): boolean {
    return user.role === Role.LEVEL_1_FINANCE;
  }

  /**
   * Only Finance officers can view budgets across all faculties without scope restriction.
   */
  static canViewAllFaculties(user: AuthenticatedUser): boolean {
    return user.role === Role.LEVEL_1_FINANCE;
  }

  /**
   * Finance officers can view any faculty; Faculty Deans can view only their own faculty.
   */
  static canViewFaculty(user: AuthenticatedUser, targetFacultyId: FacultyId): boolean {
    if (user.role === Role.LEVEL_1_FINANCE) {
      return true;
    }

    if (user.role === Role.LEVEL_2_DEAN) {
      return user.facultyId === targetFacultyId;
    }

    return false;
  }
}