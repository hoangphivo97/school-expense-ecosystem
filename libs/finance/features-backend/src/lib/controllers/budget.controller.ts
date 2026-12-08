import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { BudgetBackendService } from "@school-expense-ecosystem/finance/data-access-backend";
import { CurrentUser, JwtAuthGuard, Roles, RolesGuard } from "@school-expense-ecosystem/shared/guards-backend";
import { AuthenticatedUser, Role } from "@school-expense-ecosystem/shared/types";
import { InitializeDepartmentFundDto } from "../dtos/faculty/initialize-departmant-fund.dto";
import { GetAnnualFundsQueryDto } from "../dtos/faculty/get-annual-funds-query.dto";
import { DepartmentFund, PaginatedBudgetAuditLogs } from "@school-expense-ecosystem/finance/types";
import { DeductDepartmentFundDto, DepartmentFundParamsDto, TopUpDepartmentFundDto } from "../dtos/faculty/adjust-department-fund.dto";
import { GetBudgetAuditLogsQueryDto } from "../dtos/faculty/get-budget-audit-logs-query.dto";


@Controller('budgets')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BudgetController {
  constructor(private readonly budgetService: BudgetBackendService) {}

  @Post('initialize')
  @Roles(Role.LEVEL_1_FINANCE)
  async initializeDepartmentFund(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InitializeDepartmentFundDto
  ): Promise<DepartmentFund> {
    return this.budgetService.initializeDepartmentFund(user, dto);
  }

  @Patch(':fundId/top-up')
  @Roles(Role.LEVEL_1_FINANCE)
  async topUpDepartmentFund(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: DepartmentFundParamsDto,
    @Body() dto: TopUpDepartmentFundDto
  ): Promise<DepartmentFund> {
    return this.budgetService.topUpDepartmentFund(user, params.fundId, dto);
  }

  @Patch(':fundId/deduct')
  @Roles(Role.LEVEL_1_FINANCE)
  async deductDepartmentFund(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: DepartmentFundParamsDto,
    @Body() dto: DeductDepartmentFundDto
  ): Promise<DepartmentFund> {
    return this.budgetService.deductDepartmentFund(user, params.fundId, dto);
  }

  @Get('overview')
  @Roles(Role.LEVEL_1_FINANCE, Role.LEVEL_2_DEAN)
  async getAnnualDepartmentFundsOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetAnnualFundsQueryDto
  ): Promise<DepartmentFund[]> {
    return this.budgetService.getAnnualDepartmentFundsOverview(user, query);
  }

  @Get('audit-logs')
  @Roles(Role.LEVEL_1_FINANCE, Role.LEVEL_2_DEAN)
  async getBudgetAuditLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetBudgetAuditLogsQueryDto
  ): Promise<PaginatedBudgetAuditLogs> {
    return this.budgetService.getBudgetAuditLogs(user, query);
  }
}