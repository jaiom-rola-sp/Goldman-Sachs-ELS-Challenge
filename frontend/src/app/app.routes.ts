import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { LoginComponent } from './login/login';
import { App } from './app';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: '', component: App, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
