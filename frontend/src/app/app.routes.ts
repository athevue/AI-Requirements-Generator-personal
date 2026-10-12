import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    title: 'Requirements Generator | Urban Science',
    canActivate: [authGuard],
    loadComponent: () => import('./features/home/home-page').then((m) => m.HomePage),
  },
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
  { path: '**', redirectTo: '' },
];
