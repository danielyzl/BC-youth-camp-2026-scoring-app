import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AccountLine } from './shared/account-line';
import { NavMode, NavTabs } from './shared/nav-tabs';

/**
 * The shell: the parent of every page. It stays on screen while the router swaps the page in <router-outlet>.
 * The nav mode comes from the page's route (data.nav); it only changes the navigation, never the outlet.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AccountLine, NavTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main [class.with-bar]="nav() === 'bar'">
      <router-outlet />
      @if (nav() === 'bar') {
        <app-account-line />
      }
    </main>
    <app-nav-tabs [mode]="nav()" />
  `,
  styles: `
    main.with-bar {
      padding-bottom: calc(var(--bar-h) + env(safe-area-inset-bottom));
    }
  `,
})
export class App {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** The deepest active route's data.nav; 'none' when it sets none (Welcome, Sign in). */
  protected readonly nav = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => {
        let r = this.route.snapshot;
        while (r.firstChild) r = r.firstChild;
        return (r.data['nav'] as NavMode | undefined) ?? 'none';
      }),
    ),
    { initialValue: 'none' as NavMode },
  );
}
