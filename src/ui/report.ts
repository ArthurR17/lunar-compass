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
  const sites = form.querySelector<HTMLElement>('#report-sites')!;
  const time = form.querySelector<HTMLElement>('#report-time')!;
  const formatDescription = form.querySelector<HTMLElement>('#report-format-description')!;
  const status = form.querySelector<HTMLElement>('#report-status')!;
  let snapshot: ReportSnapshot;

  function updateContext(): void {
    sites.textContent = snapshot.scenarios.map(({ key, site }) => `${snapshot.scenarios.length > 1 ? key + ' · ' : ''}${site.name}`).join(' / ');
    time.textContent = formatDateTime(snapshot.scenarios[0].sky.tMs, true, snapshot.zone);
    compare.disabled = snapshot.scenarios.length < 2;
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
