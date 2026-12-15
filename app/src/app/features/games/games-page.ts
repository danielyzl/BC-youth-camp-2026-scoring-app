import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Placeholder tab (brief section 15: the Games tab is still open). */
@Component({
  selector: 'app-games-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './games-page.html',
  styleUrl: './games-page.scss',
})
export class GamesPage {}
