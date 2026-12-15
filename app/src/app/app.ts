import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AccountLine } from './shared/account-line';
import { BottomBar } from './shared/bottom-bar';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AccountLine, BottomBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main [class.with-bar]="showBar()">
      <router-outlet />
      @if (showBar()) {
        <app-account-line />
      }
    </main>
    @if (showBar()) {
      <app-bottom-bar />
    }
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

  /** True when the deepest active route that sets data.bar sets it to true. */
  protected readonly showBar = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => {
        let r: ActivatedRoute | null = this.route;
        let bar = false;
        while (r) {
          if (r.snapshot.routeConfig?.data && 'bar' in r.snapshot.routeConfig.data) bar = !!r.snapshot.data['bar'];
          r = r.firstChild;
        }
        return bar;
      }),
    ),
    { initialValue: false },
  );
}
