(() => {
  let appearance = 'system';
  try {
    const stored = localStorage.getItem('diksha.appearance');
    if (stored === 'light' || stored === 'dark') appearance = stored;
  } catch { /* storage is optional */ }
  const dark = appearance === 'dark' || (appearance === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.appearance = appearance;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#121212' : '#f7f7f7';
})();
