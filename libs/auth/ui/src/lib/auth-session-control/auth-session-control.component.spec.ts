import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { AuthSessionControlComponent } from './auth-session-control.component';

describe('AuthSessionControlComponent', () => {
  let component: AuthSessionControlComponent;
  let fixture: ComponentFixture<AuthSessionControlComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        AuthSessionControlComponent,
        TranslocoTestingModule.forRoot({
          langs: {
            en: {
              shared: {
                sidebar: {
                  logout: 'Log Out',
                },
              },
            },
          },
          translocoConfig: {
            availableLangs: ['en'],
            defaultLang: 'en',
          },
        }),
      ],
      providers: [provideNoopAnimations()],
    }).compileComponents();

    fixture = TestBed.createComponent(AuthSessionControlComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create with default unauthenticated inputs', () => {
    expect(component).toBeTruthy();
    expect(component.isAuthenticated()).toBe(false);
    expect(component.userEmail()).toBeUndefined();
    expect(component.isLoggingOut()).toBe(false);

    const container = fixture.nativeElement.querySelector('.header-account-actions');
    expect(container).toBeNull();
  });

  it('should render user email badge and enabled logout button when authenticated with email', () => {
    fixture.componentRef.setInput('isAuthenticated', true);
    fixture.componentRef.setInput('userEmail', 'student@ntust.edu.tw');
    fixture.detectChanges();

    const emailBadge: HTMLElement | null =
      fixture.nativeElement.querySelector('.user-email-badge');
    const logoutBtn: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('.header-logout-btn');

    expect(emailBadge).not.toBeNull();
    expect(emailBadge?.textContent?.trim()).toBe('student@ntust.edu.tw');
    expect(logoutBtn).not.toBeNull();
    expect(logoutBtn?.disabled).toBe(false);
  });

  it('should hide email badge when authenticated userEmail is null or undefined', () => {
    fixture.componentRef.setInput('isAuthenticated', true);
    fixture.componentRef.setInput('userEmail', null);
    fixture.detectChanges();

    const emailBadge = fixture.nativeElement.querySelector('.user-email-badge');
    const logoutBtn = fixture.nativeElement.querySelector('.header-logout-btn');

    expect(emailBadge).toBeNull();
    expect(logoutBtn).not.toBeNull();
  });

  it('should emit logout when the logout button is clicked', () => {
    const logoutSpy = jest.spyOn(component.logout, 'emit');
    fixture.componentRef.setInput('isAuthenticated', true);
    fixture.detectChanges();

    const logoutBtn: HTMLButtonElement =
      fixture.nativeElement.querySelector('.header-logout-btn');
    logoutBtn.click();

    expect(logoutSpy).toHaveBeenCalledTimes(1);
  });

  it('should disable logout button and block click emissions while isLoggingOut is true', () => {
    const logoutSpy = jest.spyOn(component.logout, 'emit');
    fixture.componentRef.setInput('isAuthenticated', true);
    fixture.componentRef.setInput('isLoggingOut', true);
    fixture.detectChanges();

    const logoutBtn: HTMLButtonElement =
      fixture.nativeElement.querySelector('.header-logout-btn');

    expect(logoutBtn.disabled).toBe(true);
    logoutBtn.click();
    expect(logoutSpy).not.toHaveBeenCalled();
  });
});