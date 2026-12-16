import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';

@Component({
  selector: 'pe-console-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './console-shell.html',
  styleUrl: './console-shell.scss',
})
export class ConsoleShell {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly menuOpen = signal(false);
  readonly links = [
    { path: '/dashboard', label: 'Dashboard', icon: '◫', operatorOnly: true },
    { path: '/transactions', label: 'Transactions', icon: '⇄', operatorOnly: false },
    { path: '/accounts', label: 'Accounts & ledger', icon: '▤', operatorOnly: true },
    { path: '/events', label: 'Event Monitor', icon: '⌁', operatorOnly: true },
    { path: '/lab', label: 'Engineering Lab', icon: '◇', operatorOnly: true },
    { path: '/infrastructure', label: 'Infrastructure', icon: '▦', operatorOnly: true },
  ];
  logout(): void {
    this.auth.clear();
    void this.router.navigateByUrl('/login');
  }
}
