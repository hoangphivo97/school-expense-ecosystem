import { Routes } from '@angular/router';
import { LoginComponent } from './features/login/login.component';
import { OnboardingComponent } from './features/onboarding/onboarding.component';
import { unauthGuard } from './RouteGuard/unauth.guard';
import { authGuard } from '@school-expense-ecosystem/auth/guards-frontend';
import { registrationWizardGuard } from './RouteGuard/registration-wizard.guard';
import { RejectedComponent } from './features/rejected/rejected.component';

export const AUTH_ROUTES: Routes = [
  {
    path: '',
    canActivate: [unauthGuard],
    component: LoginComponent // Points directly to /auth
  },
  {
    path: 'onboarding',
    canActivate: [authGuard, registrationWizardGuard],
    component: OnboardingComponent
  },
  {
    path: 'waiting-approval',
    canActivate: [authGuard, registrationWizardGuard],
    component: OnboardingComponent,
    pathMatch: 'full'
  },
  {
    path: 'rejected',
    component: RejectedComponent,
  }
];