import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Requirements Generator | Urban Science',
    loadComponent: () => import('./features/home/home-page').then((m) => m.HomePage),
  },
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
  { path: '**', redirectTo: '' },
];
