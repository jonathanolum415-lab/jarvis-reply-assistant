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
const button = document.getElementById('researchButton');
const status = document.getElementById('researchStatus');
const reportPanel = document.getElementById('researchReport');
const answer = document.getElementById('researchAnswer');
const results = document.getElementById('researchResults');
const sourceCount = document.getElementById('researchSourceCount');
const copyButton = document.getElementById('copyResearch');
const API_BASE = window.location.hostname.endsWith('github.io')
  ? 'https://jarvisreply-dvh8yfjn.manus.space'
  : '';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[character]));
}
function renderMarkdown(text) {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    .replace(/(?:<li>.*<\/li>\n?)+/gs, block => '<ul>' + block + '</ul>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');
}
let latestReport = '';
form.addEventListener('submit', async event => {
  event.preventDefault();
  const query = document.getElementById('researchQuery').value.trim();
  if (!query) return;
  button.disabled = true;
  button.textContent = 'Researching…';
  status.textContent = 'JARVIS is searching the web and analysing sources. This may take a moment…';
  reportPanel.hidden = true;
  answer.replaceChildren();
  results.replaceChildren();
  try {
    const response = await fetch(API_BASE + '/api/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) throw new Error(data.error || `Research failed (HTTP ${response.status}).`);
    latestReport = data.report || '';
    answer.innerHTML = '<p>' + renderMarkdown(latestReport) + '</p>';
    sourceCount.textContent = `${data.sources?.length || 0} references`;
    results.innerHTML = (data.sources || []).map(source => `
      <article class="research-card">
        <span class="eyebrow">SOURCE ${source.number}</span>
        <h4><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title)}</a></h4>
        <p>${escapeHtml(source.snippet)}</p>
        <small>${escapeHtml(source.site)}</small>
      </article>
    `).join('');
    reportPanel.hidden = false;
    status.textContent = `Research complete: ${data.sources?.length || 0} web sources reviewed for “${query}”.`;
    window.dispatchEvent(new CustomEvent('jarvis-task-complete', { detail: { title: 'JARVIS Research complete', body: `Your report on “${query}” is ready.` } }));
  } catch (error) {
    status.textContent = error.message || 'Something went wrong while researching. Please try again.';
    window.dispatchEvent(new CustomEvent('jarvis-task-complete', { detail: { title: 'JARVIS Research could not finish', body: error.message || 'The research request failed.' } }));
  } finally {
    button.disabled = false;
    button.textContent = 'Research';
  }
});
copyButton.addEventListener('click', async () => {
  if (!latestReport) return;
  try {
    await navigator.clipboard.writeText(latestReport);
    copyButton.textContent = 'Copied!';
    setTimeout(() => { copyButton.textContent = 'Copy report'; }, 1600);
  } catch {
    status.textContent = 'Clipboard access is unavailable in this browser.';
  }
});
showWorkspace('chat');
