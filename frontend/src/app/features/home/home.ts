import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'pe-home',
  template: `<section class="module">
    <p class="eyebrow">PAYMENT ENGINE / {{ title }}</p>
    <h1>{{ title }}</h1><p class="description">{{ description }}</p>
    <div class="empty"><span>MODULE FOUNDATION</span><h2>Integration pending</h2>
      <p>This navigation module is ready for implementation. Financial figures and service metrics will appear only when connected to their actual APIs.</p></div>
  </section>`,
  styles: [`
    .eyebrow { color: var(--accent); font-size: .7rem; letter-spacing: .12em; text-transform: uppercase; font-weight: 700; }
    h1 { font-size: clamp(1.8rem, 4vw, 2.7rem); margin: .6rem 0; letter-spacing: -.04em; }
    .description, .empty p { color: var(--muted); line-height: 1.65; max-width: 42rem; }
    .empty { border: 1px solid var(--border); background: var(--surface); border-radius: 12px; padding: 2rem; margin-top: 2rem; }
    .empty span { font-size: .7rem; letter-spacing: .1em; color: var(--accent); }
    .empty h2 { font-size: 1.3rem; }
  `],
})
export class Home {
  private readonly route = inject(ActivatedRoute);
  readonly title = this.route.snapshot.data['title'] as string;
  readonly description = this.route.snapshot.data['description'] as string;
}
