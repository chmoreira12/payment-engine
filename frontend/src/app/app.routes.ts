import { Route, Routes } from '@angular/router';
import { anonymousGuard, authenticatedGuard, operatorGuard } from './core/auth/auth.guard';

function moduleRoute(path: string, title: string, description: string, operatorOnly = true): Route {
  return {
    path, title: title + ' | Payment Engine', data: { title, description },
    canActivate: operatorOnly ? [operatorGuard] : [authenticatedGuard],
    loadComponent: () => import('./features/home/home').then(m => m.Home),
  };
}

export const routes: Routes = [
  { path: 'login', title: 'Sign in | Payment Engine', canActivate: [anonymousGuard],
    loadComponent: () => import('./features/login/login').then(m => m.Login) },
  {
    path: '', canActivate: [authenticatedGuard],
    loadComponent: () => import('./layout/console-shell').then(m => m.ConsoleShell),
    children: [
      { path: 'dashboard', title: 'Dashboard | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/dashboard/dashboard').then(m => m.Dashboard) },
      { path: 'transactions', title: 'Transactions | Payment Engine', canActivate: [authenticatedGuard],
        loadComponent: () => import('./features/transactions/transactions').then(m => m.Transactions) },
      { path: 'accounts', title: 'Accounts & ledger | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/accounts/accounts').then(m => m.Accounts) },
      { path: 'events', title: 'Event Monitor | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/events/events').then(m => m.Events) },
      moduleRoute('lab', 'Engineering Lab', 'Bounded, reproducible distributed systems experiments.'),
      { path: 'infrastructure', title: 'Infrastructure | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/infrastructure/infrastructure').then(m => m.Infrastructure) },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
    ],
  },
  { path: '**', redirectTo: '' },
];
