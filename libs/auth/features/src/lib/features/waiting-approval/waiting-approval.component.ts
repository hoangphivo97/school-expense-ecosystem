import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButton } from '@angular/material/button';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';

@Component({
  selector: 'lib-waiting-approval',
  standalone: true,
  imports: [
    MatCardModule,
    MatProgressSpinnerModule,
    MatButton,
    TranslocoModule
  ],
  templateUrl: './waiting-approval.component.html',
  styleUrl: './waiting-approval.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers:[
    { provide: TRANSLOCO_SCOPE, useValue: 'auth' }
  ]
})
export class WaitingApprovalComponent {
  readonly displayName = input<string>('Valued Educator');
  readonly displayEmail = input<string>('N/A');
  readonly isReverting = input<boolean>(false);

  readonly revertToDraft = output<void>();
  readonly logout = output<void>();

}