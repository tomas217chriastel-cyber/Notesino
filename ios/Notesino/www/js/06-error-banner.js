  function showDebugError(prefix, msg, loc) {
    var banner = document.getElementById('debugErrorBanner');
    if (!banner) return;
    banner.style.display = 'block';
    banner.textContent += '[' + prefix + '] ' + msg + (loc ? ('  @ ' + loc) : '') + '\n';
  }
  window.addEventListener('error', function(e) {
    var msg = e.message || 'Unknown error';
    var loc = (e.filename ? e.filename.split('/').pop() : '?') + ':' + (e.lineno || '?') + ':' + (e.colno || '?');
    showDebugError('ERROR', msg, loc);
  });
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e.reason;
    var msg = (reason && (reason.message || reason.toString())) || 'Unhandled promise rejection';
    showDebugError('PROMISE', msg, '');
  });
