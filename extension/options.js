const input = document.getElementById('url');
const status = document.getElementById('status');

const api = globalThis.browser ?? chrome;
const { url } = await api.storage.sync.get('url');
if (url) input.value = url;

document.getElementById('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = input.value.trim();
  if (!/^https?:\/\//i.test(value)) {
    status.textContent = 'The URL must start with http:// or https://';
    return;
  }
  await api.storage.sync.set({ url: value });
  status.textContent = 'Saved. Open a new tab.';
});
