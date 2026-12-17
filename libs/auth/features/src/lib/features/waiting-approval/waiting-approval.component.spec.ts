import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { enAuth, twAuth } from '@school-expense-ecosystem/shared/assets';
import { provideSharedTranslocoTesting } from '@school-expense-ecosystem/shared/test-utils-frontend';
import { WaitingApprovalComponent } from './waiting-approval.component';

describe('WaitingApprovalComponent', () => {
  let component: WaitingApprovalComponent;
  let fixture: ComponentFixture<WaitingApprovalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        WaitingApprovalComponent,
        NoopAnimationsModule,
        provideSharedTranslocoTesting({
          en: { auth: enAuth },
          tw: { auth: twAuth },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WaitingApprovalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('Default Pending State & Input Interpolation', () => {
    it('should create with default signal input values in pending verification state', () => {
      expect(component).toBeTruthy();
      expect(component.displayName()).toBe('Valued Educator');
      expect(component.displayEmail()).toBe('N/A');
      expect(component.isReverting()).toBe(false);
      expect(component.isApproved()).toBe(false);

      const host: HTMLElement = fixture.nativeElement;
      const wrapper = host.querySelector('.waiting-wrapper');
      const beaconIcon = host.querySelector('.beacon-core mat-icon');
      const scanBeam = host.querySelector('.beacon-core .scan-beam');
      const revertBtn = host.querySelector<HTMLButtonElement>('.revert-btn');

      expect(wrapper?.classList.contains('is-approved')).toBe(false);
      expect(beaconIcon?.textContent?.trim()).toBe('perm_identity');
      expect(beaconIcon?.classList.contains('approved-icon')).toBe(false);
      expect(scanBeam).not.toBeNull();
      expect(revertBtn).not.toBeNull();
      expect(revertBtn?.disabled).toBe(false);
    });

    it('should render custom displayName and displayEmail inputs in greeting and message', () => {
      fixture.componentRef.setInput('displayName', 'Vo Hoang Phi');
      fixture.componentRef.setInput('displayEmail', 'm11315001@ntust.edu.tw');
      fixture.detectChanges();

      const host: HTMLElement = fixture.nativeElement;
      const greetingEl = host.querySelector('.waiting-greeting');
      const messageEl = host.querySelector('.waiting-message');

      expect(greetingEl?.textContent).toContain('Vo Hoang Phi');
      expect(messageEl?.textContent).toContain('m11315001@ntust.edu.tw');
    });
  });

  describe('Revert-to-Draft Action & Reverting Loading State', () => {
    it('should emit revertToDraft when the revert button is clicked', () => {
      const emitSpy = jest.spyOn(component.revertToDraft, 'emit');
      const revertBtn = fixture.nativeElement.querySelector(
        '.revert-btn'
      ) as HTMLButtonElement;

      revertBtn.click();

      expect(emitSpy).toHaveBeenCalledTimes(1);
    });

    it('should disable revert button, show spinner, and block clicks while isReverting is true', () => {
      const emitSpy = jest.spyOn(component.revertToDraft, 'emit');
      fixture.componentRef.setInput('isReverting', true);
      fixture.detectChanges();

      const host: HTMLElement = fixture.nativeElement;
      const revertBtn = host.querySelector<HTMLButtonElement>('.revert-btn');
      const spinner = revertBtn?.querySelector('mat-spinner');
      const editIcon = revertBtn?.querySelector('mat-icon');

      expect(revertBtn?.disabled).toBe(true);
      expect(spinner).not.toBeNull();
      expect(editIcon).toBeNull();

      revertBtn?.click();
      expect(emitSpy).not.toHaveBeenCalled();
    });
  });

  describe('Approved Visual Confirmation Transition (isApproved = true)', () => {
    it('should switch theme class, swap perm_identity to check_circle, remove scan beam, and hide revert button', () => {
      const host: HTMLElement = fixture.nativeElement;
      const initialTitle = host.querySelector('.waiting-title')?.textContent?.trim();
      const initialPillText = host.querySelector('.realtime-pill')?.textContent?.trim();

      fixture.componentRef.setInput('isApproved', true);
      fixture.detectChanges();

      const wrapper = host.querySelector('.waiting-wrapper');
      const beaconIcon = host.querySelector('.beacon-core mat-icon');
      const scanBeam = host.querySelector('.beacon-core .scan-beam');
      const revertBtn = host.querySelector('.revert-btn');
      const approvedTitle = host.querySelector('.waiting-title')?.textContent?.trim();
      const approvedPillText = host.querySelector('.realtime-pill')?.textContent?.trim();

      expect(wrapper?.classList.contains('is-approved')).toBe(true);
      expect(beaconIcon?.textContent?.trim()).toBe('check_circle');
      expect(beaconIcon?.classList.contains('approved-icon')).toBe(true);
      expect(scanBeam).toBeNull();
      expect(revertBtn).toBeNull();

      expect(approvedTitle).toBeTruthy();
      expect(approvedTitle).not.toBe(initialTitle);
      expect(approvedPillText).toBeTruthy();
      expect(approvedPillText).not.toBe(initialPillText);
    });
  });
});