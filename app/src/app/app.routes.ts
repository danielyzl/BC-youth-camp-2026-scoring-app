import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

/** data.bar: show the bottom bar. It is hidden on Welcome, Sign in and Board. */
export const routes: Routes = [
  { path: '', title: 'Rooted and Refresh', loadComponent: () => import('./features/welcome/welcome-page').then((m) => m.WelcomePage) },
  { path: 'sign-in', title: 'Game master sign in', loadComponent: () => import('./features/sign-in/sign-in-page').then((m) => m.SignInPage) },
  { path: 'board', title: 'Seeds so far', loadComponent: () => import('./features/board/board-page').then((m) => m.BoardPage) },
  {
    path: '',
    canActivate: [authGuard],
    data: { bar: true },
    children: [
      { path: 'scores', title: 'Scores', loadComponent: () => import('./features/scores/scores-page').then((m) => m.ScoresPage) },
      { path: 'fruits', title: 'Award fruit', loadComponent: () => import('./features/fruits/fruits-page').then((m) => m.FruitsPage) },
      { path: 'cards', title: 'Cards', loadComponent: () => import('./features/cards/cards-page').then((m) => m.CardsPage) },
      { path: 'games', title: 'Games', loadComponent: () => import('./features/games/games-page').then((m) => m.GamesPage) },
      { path: 'tally', title: 'Tally', loadComponent: () => import('./features/tally/tally-page').then((m) => m.TallyPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
