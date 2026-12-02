const $ = id => document.getElementById(id);
const API_BASE = window.location.hostname.endsWith('github.io') ? 'https://jarvisreply-dvh8yfjn.manus.space' : '';
const tabs = [...document.querySelectorAll('[data-workspace]')];
const panels = { chat: $('chatWorkspace'), research: $('researchWorkspace'), plugins: $('pluginsWorkspace') };
function showWorkspace(name) {
  for (const tab of tabs) { const active = tab.dataset.workspace === name; tab.classList.toggle('active', active); tab.setAttribute('aria-pressed', String(active)); }
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
}
tabs.forEach(tab => tab.addEventListener('click', () => showWorkspace(tab.dataset.workspace)));
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const githubTokenKey = 'jarvis-github-token';
const tokenInput = $('githubToken');
try { tokenInput.value = sessionStorage.getItem(githubTokenKey) || ''; } catch {}
function githubToken() { return tokenInput.value.trim(); }
async function api(path, options = {}) {
  const response = await fetch(API_BASE + path, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) throw new Error(payload.error || `Request failed (HTTP ${response.status}).`);
  return payload;
}
async function github(action, extra = {}) {
  const token = githubToken();
  if (!token) throw new Error('Connect a GitHub token first.');
  return api('/api/github', { method: 'POST', body: JSON.stringify({ token, action, ...extra }) });
}
$('saveGithubToken').addEventListener('click', () => {
  try { sessionStorage.setItem(githubTokenKey, githubToken()); $('githubStatus').textContent = 'Token saved for this browser session.'; }
  catch { $('githubStatus').textContent = 'Session storage is unavailable. Keep this tab open.'; }
});
$('loadGithubRepos').addEventListener('click', async () => {
  $('githubStatus').textContent = 'Loading repositories…';
  try {
    const data = await github('repos');
    $('githubRepos').innerHTML = (data.repositories || []).map(repo => `<button type="button" class="repo-item" data-owner="${escapeHtml(repo.owner.login)}" data-repo="${escapeHtml(repo.name)}"><strong>${escapeHtml(repo.full_name)}</strong><span>${escapeHtml(repo.description || 'No description')}</span><small>${escapeHtml(repo.private ? 'Private' : 'Public')} · ${escapeHtml(repo.default_branch || 'main')}</small></button>`).join('') || '<p>No repositories returned.</p>';
    $('githubStatus').textContent = `${data.repositories?.length || 0} repositories loaded.`;
  } catch (error) { $('githubStatus').textContent = error.message; }
});
$('githubRepos').addEventListener('click', event => {
  const item = event.target.closest('[data-owner][data-repo]');
  if (!item) return;
  $('githubOwner').value = item.dataset.owner;
  $('githubRepo').value = item.dataset.repo;
});
$('readGithubFile').addEventListener('click', async () => {
  $('githubStatus').textContent = 'Reading file…';
  try {
    const data = await github('read', { owner: $('githubOwner').value.trim(), repo: $('githubRepo').value.trim(), path: $('githubPath').value.trim() });
    $('githubFileContent').value = data.content || '';
    $('githubStatus').textContent = `Read ${data.path} · SHA ${data.sha.slice(0, 8)}`;
    $('githubFileContent').dataset.sha = data.sha;
  } catch (error) { $('githubStatus').textContent = error.message; }
});
$('writeGithubFile').addEventListener('click', async () => {
  const owner = $('githubOwner').value.trim(), repo = $('githubRepo').value.trim(), path = $('githubPath').value.trim();
  if (!confirm(`Commit changes to ${owner}/${repo} · ${path}?`)) return;
  $('githubStatus').textContent = 'Creating commit…';
  try {
    const data = await github('write', { owner, repo, path, content: $('githubFileContent').value, sha: $('githubFileContent').dataset.sha || '', message: `Update ${path} via JARVIS` });
    $('githubFileContent').dataset.sha = data.sha;
    $('githubStatus').textContent = `Committed successfully · ${data.commitSha.slice(0, 8)}`;
  } catch (error) { $('githubStatus').textContent = error.message; }
});
$('researchForm').addEventListener('submit', async event => {
  event.preventDefault();
  const query = $('researchQuery').value.trim();
  if (!query) return;
  $('researchButton').disabled = true;
  $('researchStatus').textContent = 'Searching Google and collecting sources…';
  $('researchResults').innerHTML = '';
  try {
    const data = await api('/api/research/search', { method: 'POST', body: JSON.stringify({ query }) });
    $('researchStatus').textContent = data.results?.length ? `Found ${data.results.length} web sources.` : 'No results found.';
    $('researchResults').innerHTML = (data.results || []).map((item, i) => `<article class="research-card"><span class="eyebrow">SOURCE ${i + 1}</span><h3><a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a></h3><p>${escapeHtml(item.snippet)}</p><small>${escapeHtml(item.displayLink || new URL(item.link).hostname)}</small></article>`).join('');
  } catch (error) { $('researchStatus').textContent = error.message; }
  finally { $('researchButton').disabled = false; }
});
async function loadPluginCatalog() {
  try {
    const data = await api('/api/plugins');
    $('pluginCards').innerHTML = data.plugins.map(plugin => `<article class="plugin-card"><div><strong>${escapeHtml(plugin.name)}</strong><p>${escapeHtml(plugin.description)}</p></div><span class="plugin-state ${plugin.configured ? 'ready' : ''}">${plugin.configured ? 'Configured' : 'Needs setup'}</span></article>`).join('');
  } catch { $('pluginCards').textContent = 'Plugin status is currently unavailable.'; }
}
loadPluginCatalog();
showWorkspace('chat');
