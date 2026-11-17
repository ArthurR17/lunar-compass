import { formatDateTime } from '../app/format';
import { onLanguageChange, t } from '../app/i18n';
import { buildReport, serializeReport, type ReportSnapshot, type ReportFormat, type ReportSection } from '../app/report';
import type { MissionLength } from '../app/scenarios';

const FORMAT_COPY: Record<ReportFormat, string> = {
  html: 'Open the report in a browser to print it or save it as a PDF.',
  csv: 'Use the section, record and field columns to filter the report in a spreadsheet. Times are in UTC.',
  json: 'Use the structured sections for scripts and analysis. Times are in UTC.',
};

export function mountReport(app: HTMLElement, capture: () => ReportSnapshot) {
  const dialog = app.querySelector<HTMLDialogElement>('#app-report')!;
  const content = dialog.querySelector<HTMLElement>('.report-content')!;
  const form = dialog.querySelector<HTMLFormElement>('#report-form')!;
  const title = form.querySelector<HTMLInputElement>('#report-name')!;
  const format = form.querySelector<HTMLSelectElement>('#report-format')!;
  const mission = form.querySelector<HTMLSelectElement>('#report-mission')!;
  const compare = form.querySelector<HTMLInputElement>('#report-compare')!;
  const sections = [...form.querySelectorAll<HTMLInputElement>('[data-report-section]')];
  const scenarioList = form.querySelector<HTMLElement>('#report-scenarios')!;
  const formatDescription = form.querySelector<HTMLElement>('#report-format-description')!;
  const status = form.querySelector<HTMLElement>('#report-status')!;
  let snapshot: ReportSnapshot;

  function updateContext(): void {
    compare.disabled = snapshot.scenarios.length < 2;
    const included = compare.disabled || !compare.checked ? snapshot.scenarios.slice(0, 1) : snapshot.scenarios;
    scenarioList.replaceChildren(...included.map(({ key, site, sky, landingMs, terrainNote }) => {
      const scenario = document.createElement('section');
      const heading = document.createElement('h4');
      heading.textContent = snapshot.scenarios.length > 1 ? `${key} · ${site.name}` : site.name;
      const details = document.createElement('dl');
      const addDetail = (label: string, value: string) => {
        const term = document.createElement('dt');
        term.textContent = t(label);
        const description = document.createElement('dd');
        description.textContent = value;
        details.append(term, description);
      };
      addDetail('Observation time', formatDateTime(sky.tMs, true, snapshot.zone));
      if (landingMs !== undefined) addDetail('Fixed landing time', formatDateTime(landingMs, true, snapshot.zone));
      if (site.kind === 'custom' && terrainNote) addDetail('Terrain', terrainNote);
      scenario.append(heading, details);
      return scenario;
    }));
  }

  function refresh(): void {
    snapshot = capture();
    updateContext();
    status.textContent = '';
  }

  function updateOptions(): void {
    formatDescription.textContent = t(FORMAT_COPY[format.value as ReportFormat]);
    mission.disabled = !sections.some((field) => field.checked && (field.value === 'planning' || field.value === 'windows'));
  }

  form.addEventListener('change', () => { updateOptions(); status.textContent = ''; });
  compare.addEventListener('change', updateContext);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const report = buildReport(snapshot, {
      title: title.value,
      mission: mission.value as MissionLength,
      includeComparison: !compare.disabled && compare.checked,
      sections: sections.filter((field) => field.checked).map((field) => field.value as ReportSection),
    });
    const file = serializeReport(report, format.value as ReportFormat);
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([file.content], { type: file.type }));
    link.href = url;
    link.download = file.filename;
    dialog.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    status.textContent = t('Download started.');
  });
  form.querySelector('#report-refresh')!.addEventListener('click', refresh);
  dialog.addEventListener('toggle', () => { if (dialog.open) content.scrollTop = 0; });
  onLanguageChange(() => {
    if (snapshot) updateContext();
    updateOptions();
  });

  return {
    prepareOpening(): void {
      refresh();
      mission.value = snapshot.mission;
      updateOptions();
    },
  };
}
