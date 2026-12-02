const tabs = [...document.querySelectorAll('[data-workspace]')];
const panels = {
  chat: document.getElementById('chatWorkspace'),
  research: document.getElementById('researchWorkspace')
};
function showWorkspace(name) {
  for (const tab of tabs) {
    const active = tab.dataset.workspace === name;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', String(active));
  }
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
}
tabs.forEach(tab => tab.addEventListener('click', () => showWorkspace(tab.dataset.workspace)));
const form = document.getElementById('researchForm');
form.addEventListener('submit', event => {
  event.preventDefault();
  const query = document.getElementById('researchQuery').value.trim();
  if (!query) return;
  const googleUrl = new URL('https://www.google.com/search');
  googleUrl.searchParams.set('q', query);
  const opened = window.open(googleUrl.toString(), '_blank', 'noopener,noreferrer');
  const status = document.getElementById('researchStatus');
  status.textContent = opened
    ? 'Google Search opened in a new tab. Browse the results and open the sources you trust.'
    : 'Your browser blocked the new tab. Allow pop-ups for this site, or use this Google Search link:';
  const results = document.getElementById('researchResults');
  results.replaceChildren();
  if (!opened) {
    const link = document.createElement('a');
    link.href = googleUrl.toString();
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open Google Search results';
    results.append(link);
  }
});
showWorkspace('chat');
