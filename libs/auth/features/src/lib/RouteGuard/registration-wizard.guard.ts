import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthSignalStore } from "@school-expense-ecosystem/shared/data-access";
import { UserStatus } from "@school-expense-ecosystem/shared/types";

export const WIZARD_ELIGIBLE_STATUSES: readonly UserStatus[] = [
    UserStatus.ONBOARDING,
    UserStatus.DRAFT,
    UserStatus.PENDING,
    UserStatus.REJECTED,
]

export const registrationWizardGuard: CanActivateFn = () => {
    const router = inject(Router);
    const authStore = inject(AuthSignalStore);

    const user = authStore.user();
    if (!user) {
        return router.createUrlTree(['/auth']);
    }

    if (user.status === UserStatus.SUSPENDED) {
        authStore.updateAuthState(null, null);
        return router.createUrlTree(['/auth']);
    }

    if (user.status === UserStatus.ACTIVE) {
        return router.createUrlTree(['/dashboard']);
    }

    if (WIZARD_ELIGIBLE_STATUSES.includes(user.status)) {
        return true
    }

    return router.createUrlTree(['/auth']);
}