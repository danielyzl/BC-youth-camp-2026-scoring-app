import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavTabs } from './nav-tabs';

/** The menu closes by itself after this long, unless it has focus or the pointer is over it. */
export const MENU_AUTO_CLOSE_MS = 6000;

/**
 * The Board's hidden menu: a pull tab at the bottom centre slides up the five-tab bar.
 * - The tab is a real button with aria-expanded, aria-controls and "Show menu" / "Hide menu".
 * - Closes after 6 s (not while focused or hovered), on the tab, on Escape and after choosing a destination.
 * - While closed the bar is inert and hidden, so it cannot take focus.
 * - Opened with the keyboard, focus moves to the first link; closing returns it to the tab.
 * Reference: Board.dc.html, BoardPhoneMenu.dc.html.
 */
@Component({
  selector: 'app-pull-tab-menu',
  imports: [NavTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.open]': 'open()',
    '(document:keydown.escape)': 'onEscape()',
  },
  template: `
    <button
      #tab
      type="button"
      class="tab"
      [attr.aria-expanded]="open()"
      aria-controls="board-menu"
      [attr.aria-label]="open() ? 'Hide menu' : 'Show menu'"
      (click)="toggle($event)"
    >
      <span class="face">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path [attr.d]="open() ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" />
        </svg>
      </span>
    </button>
    <div
      #bar
      id="board-menu"
      class="bar"
      [attr.inert]="open() ? null : ''"
      [attr.aria-hidden]="open() ? null : 'true'"
      (focusin)="setHold('focus', true)"
      (focusout)="onFocusOut($event)"
      (pointerenter)="setHold('pointer', true)"
      (pointerleave)="setHold('pointer', false)"
    >
      <app-nav-tabs (chosen)="close(false)" />
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      height: 0;
      z-index: 20;
      pointer-events: none;
    }
    .tab {
      pointer-events: auto;
      position: absolute;
      left: 50%;
      bottom: env(safe-area-inset-bottom);
      margin-left: -60px;
      width: 120px;
      height: 44px;
      padding: 0;
      border: none;
      background: transparent;
      color: var(--ink);
      display: flex;
      align-items: flex-end;
      justify-content: center;
      transition: bottom 0.25s ease;
    }
    .tab:focus-visible {
      outline-offset: -3px;
    }
    .face {
      width: 76px;
      height: 26px;
      border-radius: 14px 14px 0 0;
      background: var(--surface);
      border: 1px solid var(--divider);
      border-bottom: none;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .bar {
      pointer-events: auto;
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      background: var(--surface);
      border-top: 1px solid var(--divider);
      padding-bottom: env(safe-area-inset-bottom);
      transform: translateY(100%);
      visibility: hidden;
      transition:
        transform 0.25s ease,
        visibility 0s linear 0.25s;
    }
    :host(.open) .tab {
      bottom: calc(var(--bar-h) + env(safe-area-inset-bottom));
    }
    :host(.open) .bar {
      transform: none;
      visibility: visible;
      transition:
        transform 0.25s ease,
        visibility 0s;
    }
    app-nav-tabs {
      margin: 0 auto;
    }
    @media (min-width: 900px) {
      :host(:not(.open)) .tab {
        opacity: 0.75;
      }
      app-nav-tabs {
        max-width: 640px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .tab,
      .bar,
      :host(.open) .bar {
        transition: none;
      }
    }
  `,
})
export class PullTabMenu implements OnDestroy {
  private readonly injector = inject(Injector);
  private readonly tab = viewChild.required<ElementRef<HTMLButtonElement>>('tab');
  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
  private readonly tabs = viewChild.required(NavTabs);

  readonly open = signal(false);
  private readonly holds = new Set<'focus' | 'pointer'>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    this.stopTimer();
  }

  protected toggle(event: MouseEvent): void {
    if (this.open()) {
      this.close(true);
      return;
    }
    // detail is 0 when a key (Enter or Space) pressed the button.
    const byKeyboard = event.detail === 0;
    this.open.set(true);
    this.restartTimer();
    if (byKeyboard) afterNextRender(() => this.tabs().focusFirst(), { injector: this.injector });
  }

  /** Close the menu. `returnFocus`: put focus back on the tab if it was in the menu. */
  close(returnFocus: boolean): void {
    if (!this.open()) return;
    const focusInside = this.bar().nativeElement.contains(document.activeElement);
    this.open.set(false);
    this.holds.clear();
    this.stopTimer();
    if (returnFocus && focusInside) this.tab().nativeElement.focus();
  }

  protected onEscape(): void {
    if (this.open()) this.close(true);
  }

  protected setHold(kind: 'focus' | 'pointer', on: boolean): void {
    if (on) this.holds.add(kind);
    else this.holds.delete(kind);
    if (!this.open()) return;
    if (this.holds.size) this.stopTimer();
    else this.restartTimer();
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && this.bar().nativeElement.contains(next)) return;
    this.setHold('focus', false);
  }

  private restartTimer(): void {
    this.stopTimer();
    if (this.holds.size) return;
    this.timer = setTimeout(() => this.close(true), MENU_AUTO_CLOSE_MS);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
