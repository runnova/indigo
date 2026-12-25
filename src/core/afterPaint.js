export function afterPaint(fn, timeout = 250) {
  let cancelInner = () => {};
  const raf = requestAnimationFrame(() => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(fn, { timeout });
      cancelInner = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(fn, 0);
      cancelInner = () => clearTimeout(id);
    }
  });
  return () => {
    cancelAnimationFrame(raf);
    cancelInner();
  };
}
