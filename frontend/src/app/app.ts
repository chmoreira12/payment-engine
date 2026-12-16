import { Component, effect, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';

@Component({ selector: 'pe-root', imports: [RouterOutlet], template: '<router-outlet />' })
export class App {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      if (!this.auth.authenticated() && this.router.url !== '/' && this.router.url !== '/login') {
        void this.router.navigateByUrl('/login');
      }
    });
  }
}
