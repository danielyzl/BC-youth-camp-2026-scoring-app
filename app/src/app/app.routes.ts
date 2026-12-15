import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

/**
 * Every route except Welcome and Sign in needs a sign-in (v1.1: the Board too).
 * data.bar: show the bottom bar. It is hidden on Welcome, Sign in and Board (the Board has its pull-tab menu).
 */
export const routes: Routes = [
  { path: '', title: 'Rooted and Refresh', loadComponent: () => import('./features/welcome/welcome-page').then((m) => m.WelcomePage) },
  { path: 'sign-in', title: 'Game master sign in', loadComponent: () => import('./features/sign-in/sign-in-page').then((m) => m.SignInPage) },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: 'scores', title: 'Scores', data: { bar: true }, loadComponent: () => import('./features/scores/scores-page').then((m) => m.ScoresPage) },
      { path: 'fruits', title: 'Award fruit', data: { bar: true }, loadComponent: () => import('./features/fruits/fruits-page').then((m) => m.FruitsPage) },
      { path: 'cards', title: 'Cards', data: { bar: true }, loadComponent: () => import('./features/cards/cards-page').then((m) => m.CardsPage) },
      { path: 'games', title: 'Games', data: { bar: true }, loadComponent: () => import('./features/games/games-page').then((m) => m.GamesPage) },
      { path: 'tally', title: 'Tally', data: { bar: true }, loadComponent: () => import('./features/tally/tally-page').then((m) => m.TallyPage) },
      { path: 'board', title: 'Seeds so far', loadComponent: () => import('./features/board/board-page').then((m) => m.BoardPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
