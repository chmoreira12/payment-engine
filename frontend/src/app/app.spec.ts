import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('renders the console name', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Payment Engine');
  });
});
