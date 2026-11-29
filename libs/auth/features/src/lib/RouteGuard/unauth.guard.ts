import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { UserStatus } from '@school-expense-ecosystem/shared/types';
import { AuthSignalStore } from '@school-expense-ecosystem/shared/data-access';
import { WIZARD_ELIGIBLE_STATUSES } from './registration-wizard.guard';

export const unauthGuard: CanActivateFn = () => {
  const authStore = inject(AuthSignalStore);
  const router = inject(Router);


  const user = authStore.user();

  if (user) {
    if (WIZARD_ELIGIBLE_STATUSES.includes(user.status)) {
      return router.createUrlTree(['/auth/onboarding']);
    } 
    
    if (user.status === UserStatus.ACTIVE) {
      return router.createUrlTree(['/dashboard']);
    }
  }

  return true;
};