import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards/auth.guard';
import { confirmHistoryNavigation } from './core/guards/confirm-history-navigation.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Log in | Urban Science',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'signup',
    title: 'Sign up | Urban Science',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/signup/signup-page').then((m) => m.SignupPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./shared/components/application-shell/application-shell').then(
        (m) => m.ApplicationShell,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Dashboard | Urban Science',
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
      },
      {
        path: 'create',
        canDeactivate: [confirmHistoryNavigation],
        title: 'Create Requirements | Urban Science',
        loadComponent: () => import('./features/home/home-page').then((m) => m.HomePage),
      },
      {
        path: 'accounts',
        title: 'Account Management | Urban Science',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/account-management-page').then((m) => m.AccountManagementPage),
      },
      { path: 'dashboard', redirectTo: '', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '' },
];
