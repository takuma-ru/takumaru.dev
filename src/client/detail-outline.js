const outline = document.querySelector('.detail-outline');
if (outline) {
  const links = [...outline.querySelectorAll('a')];
  const headings = links.map(link => document.getElementById(link.getAttribute('href').slice(1)));
  let current;
  function mark(link) {
    if (current === link) return;
    current?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    current = link;
  }
  let scheduled = false;
  function update() {
    scheduled = false;
    const readingLine = Math.min(innerHeight / 4, 140);
    const atEnd = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
    const index = atEnd ? headings.length - 1 : headings.findLastIndex(
      heading => heading.getBoundingClientRect().top <= readingLine
    );
    mark(links[Math.max(0, index)]);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  }
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  addEventListener('pageshow', schedule);
  document.fonts.ready.then(schedule);
  update();
}
