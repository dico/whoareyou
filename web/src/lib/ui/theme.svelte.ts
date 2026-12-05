// Light, dark or follow the device. app.html applies the saved choice before first paint;
// this keeps it in step afterwards. Stored in localStorage 'way2-theme' (missing = auto).
export type Theme = 'light' | 'dark' | 'auto';

const KEY = 'way2-theme';

export const theme = $state<{ choice: Theme }>({ choice: 'auto' });

const media = () => matchMedia('(prefers-color-scheme: dark)');

function apply(): void {
  const dark = theme.choice === 'dark' || (theme.choice === 'auto' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function setTheme(choice: Theme): void {
  theme.choice = choice;
  if (choice === 'auto') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, choice);
  apply();
}

/** Reads the saved choice and follows the device while on auto. Returns the stop function. */
export function watchTheme(): () => void {
  const saved = localStorage.getItem(KEY);
  theme.choice = saved === 'light' || saved === 'dark' ? saved : 'auto';
  const onChange = () => {
    if (theme.choice === 'auto') apply();
  };
  media().addEventListener('change', onChange);
  return () => media().removeEventListener('change', onChange);
}
