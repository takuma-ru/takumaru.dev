const outline = document.querySelector('.note-outline');
if (outline) {
  const disclosure = outline.querySelector('details');
  const wide = matchMedia('(min-width: 64rem)');
  const setLayout = () => { disclosure.open = wide.matches; };
  setLayout();
  wide.addEventListener('change', setLayout);

  const links = [...outline.querySelectorAll('a')];
  const headings = links.map(link => document.getElementById(link.getAttribute('href').slice(1)));
  outline.addEventListener('click', event => {
    if (!wide.matches && event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      disclosure.open = false;
    }
  });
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
