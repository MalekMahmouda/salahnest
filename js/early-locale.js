'use strict';
try {
  var lg = localStorage.getItem('ptlg');
  // Saved choice wins; otherwise follow the browser language so Arabic
  // speakers get an Arabic first paint instead of English chrome.
  var ar = lg === 'ar' || (!lg && typeof navigator !== 'undefined' && /^ar/i.test(navigator.language || ''));
  if (ar) {
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
  }
} catch (e) {
  // Storage can be unavailable in restricted webviews; the app sets locale again after startup.
}
