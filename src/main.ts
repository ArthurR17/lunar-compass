// Stage 2 check page: proves the engine and the data load in a browser. Replaced by the real interface in stage 3.
import { loadEngine, type Body, type Engine } from './engine';

function duration(ms: number | null): string {
  if (ms === null) return 'more than the data covers';
  const minutes = Math.round(ms / 60_000);
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  return `${d}d ${h}h ${m}m`;
}

function bodyCells(engine: Engine, siteId: string, body: Body, tMs: number): string {
  const state = engine.skyAt(siteId, tMs)[body];
  const c = engine.countdown(siteId, body, tMs);
  const cls = state.visible ? (body === 'sun' ? 'up' : 'earth') : 'down';
  const next = c.visible ? `sets in ${duration(c.msUntilSet)}` : `rises in ${duration(c.msUntilRise)}`;
  return (
    `<td class="${cls}">${state.visible ? 'visible' : 'hidden'} (${Math.round(state.visibleFraction * 100)}% of disc)</td>` +
    `<td>${state.elDeg.toFixed(2)}° / ${state.azDeg.toFixed(1)}°</td>` +
    `<td>${state.horizonDeg.toFixed(2)}°</td>` +
    `<td>${next}</td>`
  );
}

function render(engine: Engine, tMs: number): void {
  const head =
    '<tr><th>Site</th><th>Lat, Lon</th><th>Sun</th><th>Sun elev / az</th><th>Terrain there</th><th>Sun countdown</th>' +
    '<th>Earth</th><th>Earth elev / az</th><th>Terrain there</th><th>Earth countdown</th></tr>';
  const rows = engine.sites.map(
    (s) =>
      `<tr><td>${s.name}</td><td>${s.latDeg}, ${s.lonDeg}</td>` +
      bodyCells(engine, s.id, 'sun', tMs) +
      bodyCells(engine, s.id, 'earth', tMs) +
      '</tr>',
  );
  document.querySelector('#out')!.innerHTML = head + rows.join('');
}

const engine = await loadEngine();
const input = document.querySelector<HTMLInputElement>('#when')!;
const { startMs, endMs } = engine.coverage;
const toInput = (ms: number) => new Date(ms).toISOString().slice(0, 16);
input.min = toInput(startMs);
input.max = toInput(endMs);
input.value = toInput(Math.min(Math.max(Date.now(), startMs), endMs));
document.querySelector('#note')!.textContent =
  `Data covers ${toInput(startMs)} to ${toInput(endMs)} UTC. ` +
  'Rule: a body is "visible" when the center of its disc is above the real terrain (LOLA), observer 2 m above ground.';

const update = () => {
  const tMs = Date.parse(`${input.value}:00Z`);
  if (Number.isFinite(tMs) && tMs >= startMs && tMs <= endMs) render(engine, tMs);
};
input.addEventListener('input', update);
update();
