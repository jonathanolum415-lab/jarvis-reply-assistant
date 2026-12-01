const incomingInput = document.getElementById('incomingInput');
const mediaFileInput = document.getElementById('mediaFileInput');

function clipboardFiles(clipboardData) {
  const files = [];
  const seen = new Set();
  const add = file => {
    if (!file || (!file.type.startsWith('image/') && !file.type.startsWith('video/'))) return;
    const key = `${file.name || 'clipboard'}:${file.size}:${file.type}`;
    if (seen.has(key)) return;
    seen.add(key);
    files.push(file);
  };

  for (const item of Array.from(clipboardData?.items || [])) {
    if (item.kind === 'file') add(item.getAsFile());
  }
  for (const file of Array.from(clipboardData?.files || [])) add(file);
  return files;
}

document.addEventListener('paste', event => {
  const files = clipboardFiles(event.clipboardData);
  if (!files.length) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  try {
    const transfer = new DataTransfer();
    for (const file of files) transfer.items.add(file);
    mediaFileInput.files = transfer.files;
    mediaFileInput.dispatchEvent(new Event('change', { bubbles: true }));
    incomingInput?.focus();
  } catch {
    document.dispatchEvent(new CustomEvent('jarvis-media-paste-error', {
      detail: { message: 'This browser cannot add pasted files. Try the attachment button or a current browser.' }
    }));
  }
}, true);
