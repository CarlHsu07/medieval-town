/**
 * Preserves the vertical scroll offset of `.modal-scroll-body` (and any secondary
 * scroll containers) across synchronous or asynchronous modal re-renders so
 * interactive controls inside scrolled panes never snap back to the top.
 */
export function preserveModalScroll(
  content: HTMLElement,
  renderFn: () => void,
  scrollSelector = '.modal-scroll-body'
): void {
  const scroller = content.querySelector(scrollSelector) as HTMLElement | null;
  const savedTop = scroller ? scroller.scrollTop : 0;
  renderFn();
  if (savedTop > 0) {
    const nextScroller = content.querySelector(scrollSelector) as HTMLElement | null;
    if (nextScroller) {
      nextScroller.scrollTop = savedTop;
    }
  }
}

export async function preserveModalScrollAsync(
  content: HTMLElement,
  renderFn: () => Promise<void>,
  scrollSelector = '.modal-scroll-body'
): Promise<void> {
  const scroller = content.querySelector(scrollSelector) as HTMLElement | null;
  const savedTop = scroller ? scroller.scrollTop : 0;
  await renderFn();
  if (savedTop > 0) {
    const nextScroller = content.querySelector(scrollSelector) as HTMLElement | null;
    if (nextScroller) {
      nextScroller.scrollTop = savedTop;
    }
  }
}
