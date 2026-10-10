import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Log in | Urban Science',
    loadComponent: () => import('./features/auth/login/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'signup',
    title: 'Sign up | Urban Science',
    loadComponent: () => import('./features/auth/signup/signup-page').then((m) => m.SignupPage),
  },
  {
    path: '',
    loadComponent: () =>
      import('./shared/components/application-shell/application-shell').then(
        (m) => m.ApplicationShell,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Create Requirements | Urban Science',
        loadComponent: () => import('./features/home/home-page').then((m) => m.HomePage),
      },
      {
        path: 'dashboard',
        title: 'Dashboard | Urban Science',
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
