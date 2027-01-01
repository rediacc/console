const FALLBACK_NAV_HEIGHT = 80;

document.addEventListener('DOMContentLoaded', initSmoothScrolling);

// Smooth scrolling for navigation links
function initSmoothScrolling() {
  const navLinks = document.querySelectorAll('a[href^="#"]');

  navLinks.forEach((link) => {
    link.addEventListener('click', function (e) {
      // Let docs/blog anchor links use native browser behavior.
      if (this.classList.contains('toc-link') || this.closest('.article-content, .docs-sidebar')) {
        return;
      }

      const targetHash = this.getAttribute('href');
      if (!targetHash || targetHash.length <= 1) return;
      const targetId = decodeURIComponent(targetHash.slice(1));
      const targetElement = document.getElementById(targetId);

      if (targetElement) {
        e.preventDefault();
        const navEl = document.getElementById('navigation') ?? document.querySelector('.nav');
        const parsedNavHeight = Number.parseInt(
          getComputedStyle(document.documentElement).getPropertyValue('--nav-height'),
          10
        );
        const cssNavHeight = Number.isNaN(parsedNavHeight) ? undefined : parsedNavHeight;
        let headerHeight = navEl?.getBoundingClientRect().bottom ?? cssNavHeight;
        headerHeight ??= FALLBACK_NAV_HEIGHT;
        const targetPosition =
          targetElement.getBoundingClientRect().top + window.scrollY - headerHeight - 20;

        window.scrollTo({
          top: targetPosition,
          behavior: 'smooth',
        });

        if (window.location.hash !== targetHash) {
          history.pushState(null, '', targetHash);
        }
      }
    });
  });
}
