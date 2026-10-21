// Applies a saved theme before first paint so the page never flashes the wrong colours. This
// runs as a classic script in <head>, ahead of the stylesheet's first use.
try {
  const theme = localStorage.getItem('shushot:theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // Storage is blocked; the system theme applies.
}
