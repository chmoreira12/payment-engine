import { Routes } from '@angular/router';
import { anonymousGuard, authenticatedGuard, operatorGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  { path: 'login', title: 'Entrar | Payment Engine', canActivate: [anonymousGuard],
    loadComponent: () => import('./features/login/login').then(m => m.Login) },
  {
    path: '', canActivate: [authenticatedGuard],
    loadComponent: () => import('./layout/console-shell').then(m => m.ConsoleShell),
    children: [
      { path: 'dashboard', title: 'Painel de controle | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/dashboard/dashboard').then(m => m.Dashboard) },
      { path: 'transactions', title: 'Transações | Payment Engine', canActivate: [authenticatedGuard],
        loadComponent: () => import('./features/transactions/transactions').then(m => m.Transactions) },
      { path: 'accounts', title: 'Contas e livro-razão | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/accounts/accounts').then(m => m.Accounts) },
      { path: 'events', title: 'Monitor de eventos | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/events/events').then(m => m.Events) },
      { path: 'lab', title: 'Laboratório de engenharia | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/lab/lab').then(m => m.Lab) },
      { path: 'infrastructure', title: 'Infraestrutura | Payment Engine', canActivate: [operatorGuard],
        loadComponent: () => import('./features/infrastructure/infrastructure').then(m => m.Infrastructure) },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
    ],
  },
  { path: '**', redirectTo: '' },
];
