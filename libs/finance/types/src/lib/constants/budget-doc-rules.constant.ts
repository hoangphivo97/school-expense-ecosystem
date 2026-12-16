import { BudgetReferenceDocType } from '../enums/budget-reference-doc.enum';
import { BudgetMutationAction } from '../interfaces/budget-mutaion.type';

export const ALLOWED_BUDGET_DOC_TYPES: Record<
  BudgetMutationAction,
  readonly BudgetReferenceDocType[]
> = {
  INITIALIZE: [
    BudgetReferenceDocType.BUDGET_COMMITTEE_APPROVAL,
    BudgetReferenceDocType.OFFICIAL_DISPATCH,
  ],
  TOP_UP: [
    BudgetReferenceDocType.OFFICIAL_MEMO,
    BudgetReferenceDocType.OFFICIAL_DISPATCH,
  ],
  DEDUCTION: [
    BudgetReferenceDocType.SETTLEMENT_REPORT,
    BudgetReferenceDocType.OFFICIAL_MEMO,
    BudgetReferenceDocType.OFFICIAL_DISPATCH,
  ],
};