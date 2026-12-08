(function() {
  // Тему по времени суток и кнопку ☾/☀ обслуживает assets/theme-init.js.

  document.getElementById('year').textContent = new Date().getFullYear();

  const progressBar = document.getElementById('progressBar');
  const backToTop = document.getElementById('backToTop');
  function updateProgress() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    progressBar.style.width = pct + '%';
    if (scrollTop > 600) backToTop.classList.add('visible');
    else backToTop.classList.remove('visible');
  }
  window.addEventListener('scroll', updateProgress, { passive: true });
  updateProgress();

  backToTop.addEventListener('click', function() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const tocLinks = document.querySelectorAll('.toc-list a');
  const sections = document.querySelectorAll('.section, .hero');
  const linkBySection = Object.create(null);
  tocLinks.forEach(a => {
    const id = a.getAttribute('data-section');
    if (id) linkBySection[id] = a;
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          tocLinks.forEach(a => a.classList.remove('active'));
          if (linkBySection[id]) linkBySection[id].classList.add('active');
        }
      });
    }, { rootMargin: '-30% 0px -65% 0px', threshold: 0 });
    sections.forEach(s => { if (s.id) observer.observe(s); });
  }

  const tocToggle = document.getElementById('tocToggle');
  const toc = document.getElementById('toc');
  // До 900 px оглавление – выезжающая панель. Закрытая панель получает
  // inert: её ссылки не попадают в порядок Tab и в дерево доступности.
  const mobileLayout = window.matchMedia('(max-width: 900px)');
  function syncTocInert() {
    toc.toggleAttribute('inert', mobileLayout.matches && !toc.classList.contains('open'));
  }
  function setTocOpen(open) {
    toc.classList.toggle('open', open);
    tocToggle.setAttribute('aria-expanded', String(open));
    syncTocInert();
  }
  tocToggle.addEventListener('click', function() {
    setTocOpen(!toc.classList.contains('open'));
  });
  tocLinks.forEach(a => {
    a.addEventListener('click', function() {
      // Закрыть после перехода по ссылке, а не во время него.
      if (mobileLayout.matches) setTimeout(function() { setTocOpen(false); }, 0);
    });
  });
  document.addEventListener('keydown', function(event) {
    if (event.key !== 'Escape' || !toc.classList.contains('open')) return;
    setTocOpen(false);
    if (mobileLayout.matches) tocToggle.focus();
  });
  if (mobileLayout.addEventListener) mobileLayout.addEventListener('change', syncTocInert);
  else if (mobileLayout.addListener) mobileLayout.addListener(syncTocInert);
  syncTocInert();
})();
