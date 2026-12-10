  /* Appearance: apply the dark theme (and its saved stylesheet) before the
     first paint, so there is no white flash. */
  (function() {
    try {
      var st = JSON.parse(localStorage.getItem('notesino_settings_v1') || '{}') || {};
      var t = st.appearance && st.appearance.theme;
      var dark = t === 'dark' || (t === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      if (dark) {
        var c = JSON.parse(localStorage.getItem('notesino_dark_css_v1') || 'null');
        if (c && c.css) { var s = document.createElement('style'); s.id = 'darkCss'; s.setAttribute('data-id', c.id); s.textContent = c.css; document.head.appendChild(s); }
      }
      var acc = st.appearance && st.appearance.accent;
      if (acc && acc !== 'violet') {
        document.documentElement.setAttribute('data-accent', acc);
        var ac = JSON.parse(localStorage.getItem('notesino_accent_css_v1') || 'null');
        if (ac && ac.css && ac.accent === acc && /\|[01]$/.test(ac.key) && ac.key.slice(-1) === (dark ? '1' : '0')) { var s2 = document.createElement('style'); s2.id = 'accentCss'; s2.setAttribute('data-key', ac.key); s2.textContent = ac.css; document.head.appendChild(s2); }
      }
    } catch (e) {}
  })();
  /* Registered as early as possible (but after load, so it never competes
     with the page's own first paint) so the app shell is cached on the
     very first visit — every visit after that works offline, including
     when installed to the home screen on iOS/Android/desktop via the
     manifest below. */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function() {
      var swReg = null, swChecked = Date.now();
      navigator.serviceWorker.register('service-worker.js').then(function(reg) { swReg = reg; if (reg && reg.update) reg.update().catch(function() {}); }).catch(function() {});
      /* A home-screen app on iPhone is usually resumed, not restarted, so the
         check on load alone can miss updates for days: look again whenever
         the app comes back to the screen (at most every 10 minutes). */
      document.addEventListener('visibilitychange', function() {
        if (document.visibilityState !== 'visible' || !swReg || !swReg.update || Date.now() - swChecked < 600000) return;
        swChecked = Date.now(); swReg.update().catch(function() {});
      });
      /* a new release took over: load it once, so nobody stays on an old copy
         (a reload loop is impossible: at most one reload a minute) */
      var hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', function() {
        if (!hadController) return;
        try { var last = +sessionStorage.getItem('notesino_sw_reloaded') || 0; if (Date.now() - last < 60000) return; sessionStorage.setItem('notesino_sw_reloaded', String(Date.now())); } catch (e) {}
        location.reload();
      });
    });
  }
