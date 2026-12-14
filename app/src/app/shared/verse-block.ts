import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Theme verse, Mark 4:20 (World English Bible, public domain). */
@Component({
  selector: 'app-verse-block',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure [class.large]="size() === 'large'">
      <blockquote>
        Those which were sown on the good ground are those who hear the word, and accept it, and bear fruit, some
        thirty times, some sixty times, and some one hundred times.
      </blockquote>
      <figcaption>Mark 4:20</figcaption>
    </figure>
  `,
  styles: `
    figure {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
      color: var(--deep-green);
    }
    blockquote {
      margin: 0;
      font-size: 13px;
      line-height: 1.4;
    }
    figcaption {
      font-size: 13px;
      font-weight: 800;
    }
    .large {
      gap: 8px;
      text-align: center;
    }
    .large blockquote {
      font-size: 18px;
      line-height: 1.45;
      font-weight: 500;
    }
    .large figcaption {
      font-size: 16px;
    }
  `,
})
export class VerseBlock {
  readonly size = input<'small' | 'large'>('small');
}
