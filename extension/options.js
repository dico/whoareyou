const DEFAULT_APP = 'https://whoareyou.krokenlab.no';

const input = document.getElementById('app');
const saved = document.getElementById('saved');

chrome.storage.sync.get({ appUrl: DEFAULT_APP }).then(({ appUrl }) => {
  input.value = appUrl;
});

document.getElementById('save').addEventListener('click', async () => {
  let value = input.value.trim() || DEFAULT_APP;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol');
    value = url.origin;
  } catch {
    input.setCustomValidity('Skriv en hel adresse, for eksempel https://whoareyou.krokenlab.no');
    input.reportValidity();
    return;
  }
  input.setCustomValidity('');
  input.value = value;
  await chrome.storage.sync.set({ appUrl: value });
  saved.hidden = false;
  setTimeout(() => (saved.hidden = true), 1500);
});
