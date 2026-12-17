import { TestBed } from '@angular/core/testing';
import { ResiliencePanel } from './resilience-panel';
import { EVIDENCE_RUN, RESILIENCE_EVIDENCE } from './resilience-evidence';

describe('Resilience evidence', () => {
  it('shows provenance and labels historical evidence without live controls', async () => {
    const fixture = TestBed.createComponent(ResiliencePanel);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Não representam o estado atual');
    expect(root.textContent).toContain('2026-12-16');
    expect(root.textContent).toContain('DLT não significa rejeição financeira');
    expect(root.textContent).toContain('não entrega exatamente uma vez pelo Kafka');
    expect(root.querySelectorAll('article')).toHaveLength(5);
    expect(root.querySelectorAll('button, form, input')).toHaveLength(0);
    expect(root.querySelector('a')?.getAttribute('href')).toBe(EVIDENCE_RUN.url);
  });

  it('pins every scenario to the verified revision and displays actual PASS lines', () => {
    expect(new Set(RESILIENCE_EVIDENCE.map(e => e.id)).size).toBe(5);
    for (const evidence of RESILIENCE_EVIDENCE) {
      expect(evidence.sourceUrl).toContain('/blob/' + EVIDENCE_RUN.commit + '/');
      expect(evidence.logLines.length).toBeGreaterThan(0);
      expect(evidence.logLines.every(line => line.startsWith('PASS: '))).toBe(true);
    }
  });
});
