if (window.self !== window.top && new URLSearchParams(location.search).has('anteprima')) {
  document.documentElement.classList.add('is-home-preview');
}

document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.querySelector('.menu-toggle');
  const navLinks = document.querySelector('.nav-links');

  if (toggle && navLinks) {
    function setMenu(open) {
      navLinks.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Chiudi' : 'Menu';
    }

    toggle.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
    document.addEventListener('click', event => {
      if (!toggle.contains(event.target) && !navLinks.contains(event.target)) setMenu(false);
    });
    toggle.closest('.site-header').addEventListener('keydown', event => {
      if (event.key === 'Escape' && navLinks.classList.contains('open')) {
        event.stopPropagation();
        setMenu(false);
        toggle.focus();
      }
    });
  }
});
