import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'pe-home',
  template: `<main style="padding:2rem"><h1>Payment Engine</h1><h2>{{ title }}</h2>
    <p>Signed in as {{ auth.session()?.subject }}.</p>
    <p>Console modules will be connected to the backend in the next implementation.</p>
    <button (click)="logout()">Sign out</button></main>`,
})
export class Home {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly title = inject(ActivatedRoute).snapshot.data['title'] as string;
  logout(): void { this.auth.clear(); void this.router.navigateByUrl('/login'); }
}
