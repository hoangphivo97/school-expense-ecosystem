import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { TranslocoService } from '@jsverse/transloco';
import { WarmupModalState } from '@school-expense-ecosystem/shared/data-access';
import {
  ProgressiveStatusDialogData,
  ProgressiveStatusModalComponent,
} from '@school-expense-ecosystem/shared/ui';
import { take } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ServerWarmupDialogService {
  private readonly dialog = inject(MatDialog);
  private readonly transloco = inject(TranslocoService);
  private readonly warmupModalState = inject(WarmupModalState);
  private readonly destroyRef = inject(DestroyRef);

  private initialized = false;
  private dialogRef: MatDialogRef<ProgressiveStatusModalComponent> | null = null;

  // Track which `shared/<lang>` bundles are loaded so computed() updates reactively
  // and avoids flashing raw keys during provideAppInitializer.
  private readonly loadedScopes = signal<ReadonlySet<string>>(new Set());

  private readonly dialogData: ProgressiveStatusDialogData = {
    status: this.warmupModalState.modalStatus,

    title: computed(() => {
      const status = this.warmupModalState.modalStatus();
      if (status === 'success') return this.t('warmup.readyTitle');
      if (status === 'timeout') return this.t('warmup.timeoutTitle');
      return this.t('warmup.title');
    }),

    description: computed(() => {
      const status = this.warmupModalState.modalStatus();
      if (status === 'success') return null;
      if (status === 'timeout') return this.t('warmup.timeoutDescription');
      return this.t('warmup.description');
    }),

    message: computed(() => this.t(this.warmupModalState.messageKey())),

    elapsedText: computed(() => {
      const seconds = this.warmupModalState.elapsedSeconds();
      if (seconds < 3 || this.warmupModalState.modalStatus() !== 'loading') {
        return null;
      }
      return this.t('warmup.elapsed', { seconds });
    }),

    retryLabel: computed(() => this.t('warmup.retry')),
    closeLabel: computed(() => this.t('warmup.close')),

    onRetry: () => this.warmupModalState.triggerRetry(),
    onClose: () => this.warmupModalState.dismissModal(),
  };

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    // Preload `shared/<lang>` immediately and whenever active language changes
    // (no component with TRANSLOCO_SCOPE: 'shared' is mounted during app init).
    this.transloco.langChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lang) => this.ensureSharedScopeLoaded(lang));

    // Uses RxJS Subject instead of effect() so emissions work synchronously during app init
    this.warmupModalState.modalVisibility$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((open) => {
        if (open) {
          this.openDialog();
        } else {
          this.closeDialog();
        }
      });

    // Only allow backdrop/Escape dismissal once the dialog reaches 'timeout'
    this.warmupModalState.modalStatusChange$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((status) => {
        if (this.dialogRef) {
          this.dialogRef.disableClose = status !== 'timeout';
        }
      });

    // Catch the case where modalOpen was already true before init() ran
    if (this.warmupModalState.modalOpen()) {
      this.openDialog();
    }
  }

  private openDialog(): void {
    if (this.dialogRef) return;

    const ref = this.dialog.open(ProgressiveStatusModalComponent, {
      data: this.dialogData,
      width: '100%',
      maxWidth: '432px',
      disableClose: this.warmupModalState.modalStatus() !== 'timeout',
      autoFocus: false,
      restoreFocus: false,
      backdropClass: 'warmup-status-backdrop',
      panelClass: 'warmup-status-dialog-panel',
    });

    this.dialogRef = ref;

    ref.afterClosed().subscribe(() => {
      // If closeDialog() already cleared this.dialogRef, do not loop back into dismissModal()
      if (this.dialogRef !== ref) return;
      this.dialogRef = null;
      this.warmupModalState.dismissModal();
    });
  }

  private closeDialog(): void {
    const ref = this.dialogRef;
    if (!ref) return;

    this.dialogRef = null;
    ref.close();
  }

  private ensureSharedScopeLoaded(lang: string): void {
    const scopePath = `shared/${lang}`;
    if (this.loadedScopes().has(scopePath)) return;

    this.transloco
      .load(scopePath)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.loadedScopes.update((prev) => {
            const next = new Set(prev);
            next.add(scopePath);
            return next;
          });
        },
        error: () => {
          // Non-blocking: avoid breaking app startup if static i18n fetch fails
        },
      });
  }

  private t(key: string, params?: Record<string, unknown>): string {
    const scopePath = `shared/${this.transloco.activeLang()}`;
    if (!this.loadedScopes().has(scopePath)) {
      return '';
    }
    return this.transloco.translate(key, params, scopePath);
  }
}