import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/**
 * How the six tabs show on a page, set per route as `data.nav` (see app.routes.ts):
 * - bar: a fixed bar at the bottom (the working screens).
 * - pullTab: hidden behind a pull tab that slides the bar up (the Board).
 * - none: not shown (Welcome, Sign in).
 */
export type NavMode = 'bar' | 'pullTab' | 'none';

/** In pullTab mode the bar closes by itself after this long, unless it has focus or the pointer is over it. */
export const MENU_AUTO_CLOSE_MS = 6000;

interface Tab {
  path: string;
  label: string;
  icon: string;
}

const TABS: Tab[] = [] = [
    { path: '/scores', label: 'Scores', icon: 'M4 20h4L19 9l-4-4L4 16z' },
    // Fruit is awarded ad hoc (cheers, pastors, any time), so it has its own tab.
    { path: '/fruits', label: 'Fruits', icon: 'M12 8c-2.5-2-8-1.5-8 4.5C4 17 6.8 21 9 21c1.2 0 1.8-.6 3-.6s1.8.6 3 .6c2.2 0 5-4 5-8.5C20 6.5 14.5 6 12 8zM12 8c0-2.2 1.2-4 3.5-5' },
    { path: '/cards', label: 'Cards', icon: 'M5 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM8 3h11a2 2 0 0 1 2 2v12' },
    {
      path: '/games',
      label: 'Games',
      icon: 'M5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5v-4A1.5 1.5 0 0 1 5.5 4zM14.5 4h4A1.5 1.5 0 0 1 20 5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13 9.5v-4A1.5 1.5 0 0 1 14.5 4zM5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-4A1.5 1.5 0 0 1 5.5 13zM14.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5z',
    },
    { path: '/tally', label: 'Tally', icon: 'M5 20V11M12 20V4M19 20v-6' },
    { path: '/board', label: 'Board', icon: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6' },
  ];

/**
 * The app's navigation: the six tabs (Scores, Fruits, Cards, Games, Tally, Board), placed once in the shell (app.ts).
 * pullTab mode (Board.dc.html, BoardPhoneMenu.dc.html):
 * - The tab is a real button with aria-expanded, aria-controls and "Show menu" / "Hide menu".
 * - Closes after 6 s (not while focused or hovered), on the tab, on Escape and after choosing a destination.
 * - While closed the bar is inert and hidden, so it cannot take focus.
 * - Opened with the keyboard, focus moves to the first link; closing returns it to the tab.
 */
@Component({
  selector: 'app-nav-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.mode-bar]': "mode() === 'bar'",
    '[class.mode-pull]': "mode() === 'pullTab'",
    '[class.open]': 'open()',
    '(document:keydown.escape)': 'onEscape()',
  },
  templateUrl: './nav-tabs.html',
  styleUrl: './nav-tabs.scss',
})
export class NavTabs implements OnDestroy {
  private readonly injector = inject(Injector);
  private readonly tab = viewChild<ElementRef<HTMLButtonElement>>('tab');
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');

  readonly mode = input<NavMode>('bar');
  /** pullTab mode only: the bar is showing. */
  readonly open = signal(false);
  /** Hidden from everyone (inert): the closed pull-tab bar. */
  protected readonly hidden = computed(() => this.mode() === 'pullTab' && !this.open());
  protected readonly tabs = TABS;

  private readonly holds = new Set<'focus' | 'pointer'>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // A new page starts with the pull-tab bar closed.
    effect(() => {
      this.mode();
      untracked(() => this.close(false));
    });
  }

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
    if (byKeyboard) {
      afterNextRender(() => this.bar()?.nativeElement.querySelector<HTMLAnchorElement>('a')?.focus(), {
        injector: this.injector,
      });
    }
  }

  /** Close the pull-tab bar. `returnFocus`: put focus back on the tab if it was in the bar. */
  close(returnFocus: boolean): void {
    if (!this.open()) return;
    const focusInside = !!this.bar()?.nativeElement.contains(document.activeElement);
    this.open.set(false);
    this.holds.clear();
    this.stopTimer();
    if (returnFocus && focusInside) this.tab()?.nativeElement.focus();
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
    if (next && this.bar()?.nativeElement.contains(next)) return;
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
