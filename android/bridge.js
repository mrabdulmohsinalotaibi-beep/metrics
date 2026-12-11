(() => {
  if (location.origin !== 'https://metrics.athat.app' || window !== top ||
      location.pathname !== '/' || window.__athatNativeReady) return false;
  window.__athatNativeReady = true;
  let port;
  window.addEventListener('message', function attach(event) {
    if (event.data === 'athat-native-v1' && event.ports.length === 1 && !port) {
      port = event.ports[0];
      window.removeEventListener('message', attach);
    }
  });
  const summaryBlobs = new Map();
  const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = blob => {
    const url = create(blob);
    if (blob instanceof Blob && /^text\/csv(?:;|$)/i.test(blob.type)) summaryBlobs.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = url => { summaryBlobs.delete(url); revoke(url); };
  document.addEventListener('click', event => {
    const a = event.target.closest?.('a[download="athat-metrics-summary.csv"]');
    if (!a || !port || !summaryBlobs.has(a.href)) return;
    event.preventDefault();
    const blob = summaryBlobs.get(a.href);
    if (blob.size > 2 * 1024 * 1024) { port.postMessage('csv-too-big'); return; }
    const reader = new FileReader();
    reader.onload = () => port.postMessage('csv:' + String(reader.result).split(',')[1]);
    reader.onerror = () => port.postMessage('csv-error');
    reader.readAsDataURL(blob);
  }, true);
  const nativeFallback = window.print.bind(window);
  window.print = () => {
    if (!port) { nativeFallback(); return; }
    if (document.fonts) {
      Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))])
        .then(() => port.postMessage('print'));
    } else port.postMessage('print');
  };
  return true;
})();
