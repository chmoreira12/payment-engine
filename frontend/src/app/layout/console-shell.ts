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
    { path: '/dashboard', label: 'Painel de controle', icon: '◫', operatorOnly: true },
    { path: '/transactions', label: 'Transações', icon: '⇄', operatorOnly: false },
    { path: '/accounts', label: 'Contas e livro-razão', icon: '▤', operatorOnly: true },
    { path: '/events', label: 'Monitor de eventos', icon: '⌁', operatorOnly: true },
    { path: '/lab', label: 'Laboratório de engenharia', icon: '◇', operatorOnly: true },
    { path: '/infrastructure', label: 'Infraestrutura', icon: '▦', operatorOnly: true },
  ];
  logout(): void {
    this.auth.clear();
    void this.router.navigateByUrl('/login');
  }
}
