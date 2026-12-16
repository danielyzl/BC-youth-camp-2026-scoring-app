import { TestBed } from '@angular/core/testing';
import { ActivityItem, ActivityList } from './activity-list';

describe('ActivityList', () => {
  function create(items: ActivityItem[] | null, busy = false) {
    const fixture = TestBed.createComponent(ActivityList);
    fixture.componentRef.setInput('heading', 'Played today');
    fixture.componentRef.setInput('undoLabel', 'Undo last play');
    fixture.componentRef.setInput('empty', 'No plays yet today.');
    fixture.componentRef.setInput('items', items);
    fixture.componentRef.setInput('busy', busy);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, button: el.querySelector('button') as HTMLButtonElement };
  }

  it('labels the list by its heading and shows each row', () => {
    const { el, button } = create([{ id: 'a', tribeId: 'T1', title: 'Living Water +20', detail: 'Helped', meta: '18:20, grace' }]);
    const section = el.querySelector('section') as HTMLElement;
    expect(el.querySelector(`#${section.getAttribute('aria-labelledby')}`)?.textContent).toContain('Played today');
    expect(el.querySelectorAll('li').length).toBe(1);
    expect(el.textContent).toContain('Helped');
    expect(button.disabled).toBe(false);
  });

  it('turns undo off with nothing to undo, and shows the empty line', () => {
    const { el, button } = create([]);
    expect(button.disabled).toBe(true);
    expect(el.textContent).toContain('No plays yet today.');
  });

  it('hides the list while items is null and says Undoing while busy', () => {
    const { el, button } = create(null, true);
    expect(el.querySelector('ul')).toBeNull();
    expect(button.textContent).toContain('Undoing…');
  });

  it('emits undo', () => {
    const { fixture, button } = create([{ id: 'a', tribeId: null, title: 'x', meta: 'y' }]);
    let count = 0;
    fixture.componentInstance.undo.subscribe(() => count++);
    button.click();
    expect(count).toBe(1);
  });
});
