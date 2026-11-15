// Explorer mode: three short "Why?" notes for the public. Every number below comes from the
// engine over the 13 months of data (checked by tests/app/whyNotes.test.ts) or from a source
// listed in docs/SOURCES.md. Planner mode simply hides them.

const STORAGE_KEY = 'lunar-compass.why-notes';

export interface WhyNote {
  key: 'low-sun' | 'lunar-day' | 'small-changes';
  title: string;
  text: string;
}

export const WHY_NOTES: WhyNote[] = [
  {
    key: 'low-sun',
    title: 'Why is the Sun so low?',
    text: 'The Sun barely rises here. At 7 of these sites it never climbs higher than 2.8°–7.9°; exactly at the pole the limit is about 1.5°. Low Sun means long shadows and fragile solar power.',
  },
  {
    key: 'lunar-day',
    title: 'Why are nights so long?',
    text: 'A lunar day lasts about 29.5 Earth days — the time the Sun takes to circle the horizon. How long a site stays dark depends on its terrain: the longest darkness at these 8 sites ranges from 16.7 to 27.5 days.',
  },
  {
    key: 'small-changes',
    title: 'Why compare sites and dates?',
    text: 'Small changes matter. The IM-2 target and Nobile Rim 1 are 25 km apart, yet over 14 days from 15 Nov 2026 one gets 336 h of sunlight and the other 116 h. A one-week delay at IM-2 cuts sunlight from 336 h to 198 h.',
  },
];

type Store = Pick<Storage, 'getItem' | 'setItem'> | null;

/** Explorer (notes on) or Planner (notes off, the default). */
export function readWhyNotes(storage: Store): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function writeWhyNotes(storage: Store, on: boolean): void {
  try {
    storage?.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // The choice still applies for this visit.
  }
}
