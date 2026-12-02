import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButton } from '@angular/material/button';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'lib-waiting-approval',
  standalone: true,
  imports: [
    MatProgressSpinnerModule,
    MatButton,
    TranslocoModule,
    MatIconModule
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
  readonly isApproved = input<boolean>(false);

  readonly revertToDraft = output<void>();
}