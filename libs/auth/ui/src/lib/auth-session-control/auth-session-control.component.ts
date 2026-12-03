import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';

@Component({
  selector: 'lib-auth-session-control',
  imports: [MatTooltipModule, MatIconModule, TranslocoModule],
  templateUrl: './auth-session-control.component.html',
  styleUrl: './auth-session-control.component.scss',
  providers: [{ provide: TRANSLOCO_SCOPE, useValue: 'shared' }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthSessionControlComponent {
  readonly isAuthenticated = input<boolean>(false);
  readonly userEmail = input<string | null | undefined>(undefined);
  readonly isLoggingOut = input<boolean>(false);

  readonly logout = output<void>();

}
