import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VerseBlock } from '../../shared/verse-block';

/** Cream splash: logo, theme verse, one sign-in button. No scores or other data here. */
@Component({
  selector: 'app-welcome-page',
  imports: [RouterLink, VerseBlock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './welcome-page.html',
  styleUrl: './welcome-page.scss',
})
export class WelcomePage {}
