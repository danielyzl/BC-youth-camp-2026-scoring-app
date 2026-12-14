import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { BottomBar } from './shared/bottom-bar';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, BottomBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main [class.with-bar]="showBar()">
      <router-outlet />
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

  /** True when the active route (or a parent) has data.bar. */
  protected readonly showBar = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => {
        let r: ActivatedRoute | null = this.route;
        let bar = false;
        while (r) {
          if (r.snapshot.data['bar']) bar = true;
          r = r.firstChild;
        }
        return bar;
      }),
    ),
    { initialValue: false },
  );
}
