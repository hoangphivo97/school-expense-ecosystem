import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LanguageSwitcherComponent, ReactWrapperComponent } from '@school-expense-ecosystem/shared/ui';
import { AuthSessionControlComponent } from '@school-expense-ecosystem/auth/features';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [RouterOutlet, LanguageSwitcherComponent, ReactWrapperComponent, AuthSessionControlComponent],
  templateUrl: './auth-layout.component.html',
  styleUrl: './auth-layout.component.scss',
})
export class AuthLayoutComponent {}
