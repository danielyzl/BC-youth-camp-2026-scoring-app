import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { MENU_AUTO_CLOSE_MS, NavMode, NavTabs } from './nav-tabs';

describe('NavTabs in pullTab mode (the Board menu)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  });
  afterEach(() => vi.useRealTimers());

  function create(mode: NavMode = 'pullTab') {
    const fixture = TestBed.createComponent(NavTabs);
    fixture.componentRef.setInput('mode', mode);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tab = el.querySelector('button.tab') as HTMLButtonElement;
    const bar = el.querySelector('#main-nav') as HTMLElement;
    const click = (detail: number) => {
      tab.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
      fixture.detectChanges();
    };
    return { fixture, el, tab, bar, click };
  }

  it('is a labelled button that controls a hidden, inert bar', () => {
    const { tab, bar } = create();
    expect(tab.getAttribute('aria-expanded')).toBe('false');
    expect(tab.getAttribute('aria-controls')).toBe('main-nav');
    expect(tab.getAttribute('aria-label')).toBe('Show menu');
    expect(bar.hasAttribute('inert')).toBe(true);
    expect(bar.querySelectorAll('a').length).toBe(5);
  });

  it('opens and closes on the tab', () => {
    const { tab, bar, click } = create();
    click(1);
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    expect(tab.getAttribute('aria-label')).toBe('Hide menu');
    expect(bar.hasAttribute('inert')).toBe(false);
    click(1);
    expect(tab.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes by itself after about 6 seconds', () => {
    const { fixture, tab, click } = create();
    click(1);
    vi.advanceTimersByTime(MENU_AUTO_CLOSE_MS - 1);
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('false');
  });

  it('stays open while the pointer is over it or it has focus', () => {
    const { fixture, tab, bar, click } = create();
    click(1);
    bar.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(MENU_AUTO_CLOSE_MS * 3);
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    bar.dispatchEvent(new Event('pointerleave'));
    bar.dispatchEvent(new FocusEvent('focusin'));
    vi.advanceTimersByTime(MENU_AUTO_CLOSE_MS * 3);
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    bar.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
    vi.advanceTimersByTime(MENU_AUTO_CLOSE_MS);
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('false');
  });

  it('moves focus to the first link when opened with the keyboard, and back to the tab on Escape', async () => {
    const { fixture, tab, bar, click } = create();
    tab.focus();
    click(0); // detail 0: Enter or Space
    await fixture.whenStable();
    vi.runOnlyPendingTimers();
    fixture.detectChanges();
    expect(document.activeElement).toBe(bar.querySelector('a'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(tab);
  });

  it('closes after choosing a destination', () => {
    const { fixture, tab, bar, click } = create();
    click(1);
    (bar.querySelector('a') as HTMLAnchorElement).click();
    fixture.detectChanges();
    expect(tab.getAttribute('aria-expanded')).toBe('false');
  });

  it('bar mode: the five tabs, always reachable, no pull tab', () => {
    const { tab, bar } = create('bar');
    expect(tab).toBeNull();
    expect(bar.hasAttribute('inert')).toBe(false);
    expect(bar.querySelectorAll('a').length).toBe(5);
  });

  it('none mode: nothing shows', () => {
    const { el } = create('none');
    expect(el.querySelector('nav')).toBeNull();
    expect(el.querySelector('button')).toBeNull();
  });

  it('closes when the page changes mode', () => {
    const { fixture, click } = create();
    click(1);
    fixture.componentRef.setInput('mode', 'bar');
    fixture.detectChanges();
    fixture.componentRef.setInput('mode', 'pullTab');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('button.tab')?.getAttribute('aria-expanded')).toBe('false');
  });
});
