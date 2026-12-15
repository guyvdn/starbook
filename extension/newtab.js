// The page only hosts the space in an iframe. It must not navigate the tab away or focus anything:
// Chrome gives the address bar focus on a new tab, and a redirect or a focus() call would lose it.
const api = globalThis.browser ?? chrome; // Firefox exposes browser.*, Chrome chrome.*
const { url } = await api.storage.sync.get('url');

if (url) {
  document.getElementById('frame').src = url;
} else {
  document.getElementById('frame').hidden = true;
  document.getElementById('setup').style.display = 'block';
  document.getElementById('open-options').addEventListener('click', () => api.runtime.openOptionsPage());
}
