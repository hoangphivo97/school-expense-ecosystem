import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import {
  ProgressiveStatusDialogData,
  ProgressiveStatusModalComponent,
  ProgressiveStatusState,
} from './progressive-status-modal.component';

describe('ProgressiveStatusModalComponent', () => {
  let component: ProgressiveStatusModalComponent;
  let fixture: ComponentFixture<ProgressiveStatusModalComponent>;

  let status: WritableSignal<ProgressiveStatusState>;
  let title: WritableSignal<string | null>;
  let description: WritableSignal<string | null>;
  let message: WritableSignal<string>;
  let elapsedText: WritableSignal<string | null>;
  let retryLabel: WritableSignal<string>;
  let closeLabel: WritableSignal<string>;
  let onRetry: jest.Mock;
  let onClose: jest.Mock;

  beforeEach(async () => {
    status = signal<ProgressiveStatusState>('loading');
    title = signal<string | null>('Waking up the server');
    description = signal<string | null>('First startup takes 30–60 seconds.');
    message = signal<string>('Connecting to server...');
    elapsedText = signal<string | null>('5s');
    retryLabel = signal<string>('Retry');
    closeLabel = signal<string>('Close');
    onRetry = jest.fn();
    onClose = jest.fn();

    const dialogData: ProgressiveStatusDialogData = {
      status: status.asReadonly(),
      title: title.asReadonly(),
      description: description.asReadonly(),
      message: message.asReadonly(),
      elapsedText: elapsedText.asReadonly(),
      retryLabel: retryLabel.asReadonly(),
      closeLabel: closeLabel.asReadonly(),
      onRetry,
      onClose,
    };

    await TestBed.configureTestingModule({
      imports: [ProgressiveStatusModalComponent],
      providers: [{ provide: MAT_DIALOG_DATA, useValue: dialogData }],
    }).compileComponents();

    fixture = TestBed.createComponent(ProgressiveStatusModalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should create and render initial dialog content', () => {
    const el: HTMLElement = fixture.nativeElement;

    expect(component).toBeTruthy();
    expect(el.querySelector('.status-title')?.textContent?.trim()).toBe(
      'Waking up the server'
    );
    expect(el.querySelector('.status-message')?.textContent?.trim()).toBe(
      'Connecting to server...'
    );
    expect(el.querySelector('.status-description')?.textContent?.trim()).toBe(
      'First startup takes 30–60 seconds.'
    );
    expect(el.querySelector('.elapsed-text')?.textContent?.trim()).toBe('5s');
    expect(el.querySelector('.status-dialog')?.getAttribute('aria-busy')).toBe(
      'true'
    );
    expect(el.querySelector('.status-actions')).toBeNull();
  });

  it('should hide optional context elements when signals are null', () => {
    title.set(null);
    description.set(null);
    elapsedText.set(null);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.status-title')).toBeNull();
    expect(el.querySelector('.status-description')).toBeNull();
    expect(el.querySelector('.elapsed-text')).toBeNull();
  });

  it('should fade out and swap message after 220ms while loading', () => {
    jest.useFakeTimers();

    message.set('Please wait a little more...');
    fixture.detectChanges();

    const msgEl = fixture.nativeElement.querySelector(
      '.status-message'
    ) as HTMLElement;
    expect(component.isFading()).toBe(true);
    expect(msgEl.classList.contains('is-fading')).toBe(true);
    expect(component.displayedMessage()).toBe('Connecting to server...');

    jest.advanceTimersByTime(220);
    fixture.detectChanges();

    expect(component.isFading()).toBe(false);
    expect(msgEl.classList.contains('is-fading')).toBe(false);
    expect(msgEl.textContent?.trim()).toBe('Please wait a little more...');
  });

  it('should cancel pending fade timer when message updates mid-transition', () => {
    jest.useFakeTimers();

    message.set('Please wait a little more...');
    fixture.detectChanges();
    jest.advanceTimersByTime(100);

    message.set('Almost there...');
    fixture.detectChanges();
    jest.advanceTimersByTime(219);
    expect(component.displayedMessage()).toBe('Connecting to server...');

    jest.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(component.isFading()).toBe(false);
    expect(component.displayedMessage()).toBe('Almost there...');
  });

  it('should swap message immediately without fading on terminal status', () => {
    jest.useFakeTimers();

    status.set('success');
    message.set('All set!');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(component.isFading()).toBe(false);
    expect(component.displayedMessage()).toBe('All set!');
    expect(el.querySelector('.status-dialog')?.getAttribute('aria-busy')).toBe(
      'false'
    );
    expect(el.querySelector('.status-badge.is-success')).not.toBeNull();
  });

  it('should show actions and trigger callbacks in timeout state', () => {
    status.set('timeout');
    message.set('The server took too long to respond.');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const retryBtn = el.querySelector('.retry-btn') as HTMLButtonElement;
    const closeBtn = el.querySelector('.close-btn') as HTMLButtonElement;

    expect(retryBtn.textContent?.trim()).toBe('Retry');
    expect(closeBtn.textContent?.trim()).toBe('Close');

    retryBtn.click();
    closeBtn.click();

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});