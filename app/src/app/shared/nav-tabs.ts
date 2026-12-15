import { ChangeDetectionStrategy, Component, ElementRef, inject, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

interface Tab {
  path: string;
  label: string;
  icon: string;
}

/** The five tabs (Scores, Cards, Games, Tally, Board). The one copy of the bar markup, used by the bottom bar and the Board menu. */
@Component({
  selector: 'app-nav-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Main">
      @for (tab of tabs; track tab.path) {
        <a
          [routerLink]="tab.path"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{ exact: false }"
          (click)="chosen.emit()"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path [attr.d]="tab.icon" />
          </svg>
          <span>{{ tab.label }}</span>
        </a>
      }
    </nav>
  `,
  styles: `
    :host {
      display: block;
    }
    nav {
      display: flex;
      height: var(--bar-h);
    }
    a {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      text-decoration: none;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }
    a.active {
      color: var(--ink);
      font-weight: 800;
      box-shadow: inset 0 3px 0 var(--ink);
    }
  `,
})
export class NavTabs {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** A destination was chosen. */
  readonly chosen = output<void>();

  protected readonly tabs: Tab[] = [
    { path: '/scores', label: 'Scores', icon: 'M4 20h4L19 9l-4-4L4 16z' },
    { path: '/cards', label: 'Cards', icon: 'M5 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM8 3h11a2 2 0 0 1 2 2v12' },
    {
      path: '/games',
      label: 'Games',
      icon: 'M5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5v-4A1.5 1.5 0 0 1 5.5 4zM14.5 4h4A1.5 1.5 0 0 1 20 5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13 9.5v-4A1.5 1.5 0 0 1 14.5 4zM5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-4A1.5 1.5 0 0 1 5.5 13zM14.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5z',
    },
    { path: '/tally', label: 'Tally', icon: 'M5 20V11M12 20V4M19 20v-6' },
    { path: '/board', label: 'Board', icon: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6' },
  ];

  /** Move focus to the first link (when the Board menu is opened with the keyboard). */
  focusFirst(): void {
    this.host.nativeElement.querySelector<HTMLAnchorElement>('a')?.focus();
  }
}
