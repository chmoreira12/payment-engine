import { Routes } from '@angular/router';
import { anonymousGuard, authenticatedGuard, operatorGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  { path: 'login', canActivate: [anonymousGuard], loadComponent: () => import('./features/login/login').then(m => m.Login) },
  { path: 'dashboard', canActivate: [operatorGuard], data: { title: 'Dashboard' }, loadComponent: () => import('./features/home/home').then(m => m.Home) },
  { path: 'transactions', canActivate: [authenticatedGuard], data: { title: 'Transactions' }, loadComponent: () => import('./features/home/home').then(m => m.Home) },
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: '' },
];
