const incomingInput = document.getElementById('incomingInput');

function clipboardFiles(clipboardData) {
  const files = [];
  const seen = new Set();
  const add = file => {
    if (!file) return;
    const key = `${file.name}:${file.size}:${file.type}`;
    if (!seen.has(key)) {
      seen.add(key);
      files.push(file);
    }
  };

  for (const item of Array.from(clipboardData?.items || [])) {
    if (item.kind === 'file') add(item.getAsFile());
  }
  for (const file of Array.from(clipboardData?.files || [])) add(file);
  return files;
}

document.addEventListener('paste', event => {
  // The composer already handles paste events that originate in its textarea.
  if (event.target === incomingInput) return;

  const files = clipboardFiles(event.clipboardData);
  if (!files.length) return;

  event.preventDefault();
  const transfer = new DataTransfer();
  files.forEach(file => transfer.items.add(file));

  // Re-dispatch to the composer so the existing attachment validation and preview
  // logic is used regardless of where the user pasted in the app.
  let forwarded;
  try {
    forwarded = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer
    });
  } catch {
    forwarded = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(forwarded, 'clipboardData', { value: transfer });
  }
  incomingInput.dispatchEvent(forwarded);
  incomingInput.focus();
});
