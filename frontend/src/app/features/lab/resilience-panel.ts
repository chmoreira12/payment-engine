import { Component } from '@angular/core';
import { EVIDENCE_RUN, RESILIENCE_EVIDENCE } from './resilience-evidence';

@Component({
  selector: 'pe-resilience-panel',
  template: `
    <section class="panel" aria-labelledby="resilience-heading">
      <p class="eyebrow">EXTERNAL ACCEPTANCE / HISTORICAL EVIDENCE</p>
      <h2 id="resilience-heading">Resilience &amp; recovery</h2>
      <p class="muted">Archived, manually verified evidence from End-to-End CI #{{ run.number }} on {{ run.date }} UTC.
        These scenarios ran on a disposable GitHub Actions stack. They are not current runtime status,
        live experiment results or infrastructure controls.</p>
      <div class="provenance">
        <a [href]="run.url" target="_blank" rel="noopener noreferrer">View original CI job</a>
        <a [href]="run.sourceUrl" target="_blank" rel="noopener noreferrer">View pinned acceptance source</a>
        <code>{{ run.commit }}</code>
      </div>
      <div class="scenarios">
        @for (item of evidence; track item.id) {
          <article>
            <div class="heading"><h3>{{ item.title }}</h3><span class="state">VERIFIED IN RUN #{{ run.number }}</span></div>
            <dl>
              <dt>Interruption</dt><dd>{{ item.interruption }}</dd>
              <dt>Durable state</dt><dd>{{ item.durableState }}</dd>
              <dt>Recovery evidence</dt><dd>{{ item.recovery }}</dd>
            </dl>
            <details>
              <summary>Recorded CI log lines</summary>
              @for (line of item.logLines; track line) { <pre>{{ line }}</pre> }
            </details>
            <p class="muted">{{ item.limitation }}</p>
            <a [href]="item.sourceUrl" target="_blank" rel="noopener noreferrer">Scenario source at verified commit</a>
          </article>
        }
      </div>
      <p class="muted">For newer evidence, inspect the original Actions runs. This historical snapshot is not automatically refreshed.
        No fault injection, database reset, replay or broker control is exposed by the console.</p>
    </section>
  `,
  styles: `
    :host { display: block; }
    .panel { padding: 1.2rem; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
    .eyebrow { color: var(--accent); letter-spacing: .12em; font-size: .7rem; font-weight: 700; }
    h2 { font-size: 1.1rem; } h3 { font-size: .9rem; margin: 0; }
    .muted { color: var(--muted); font-size: .8rem; line-height: 1.6; }
    .provenance,.heading { display: flex; align-items: center; gap: .65rem; flex-wrap: wrap; }
    .heading { justify-content: space-between; }
    .provenance code { overflow-wrap: anywhere; font-size: .72rem; }
    a { color: var(--accent); font-size: .8rem; }
    .scenarios { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,320px),1fr)); gap: .9rem; margin: 1rem 0; }
    article { min-width: 0; border: 1px solid var(--border); border-radius: 9px; padding: 1rem; }
    .state { color: var(--accent); font-size: .65rem; }
    dl { display: grid; gap: .3rem; font-size: .78rem; }
    dt { color: var(--muted); } dd { margin: 0 0 .5rem; line-height: 1.5; }
    summary { cursor: pointer; font-size: .8rem; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: .72rem; color: var(--muted); }
  `,
})
export class ResiliencePanel {
  readonly run = EVIDENCE_RUN;
  readonly evidence = RESILIENCE_EVIDENCE;
}
