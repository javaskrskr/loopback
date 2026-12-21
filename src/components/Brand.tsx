// A single continuous curve for the wordmark and the illuminated hero.
export const loopPath =
  'M500 250 C398 110 322 52 220 52 C114 52 48 139 48 250 C48 361 114 448 220 448 C322 448 398 390 500 250 C602 110 678 52 780 52 C886 52 952 139 952 250 C952 361 886 448 780 448 C678 448 602 390 500 250Z';

export function Brand() {
  return (
    <>
      <svg width="39" height="28" viewBox="-40 -60 1080 620" fill="none" aria-hidden="true">
        <path d={loopPath} stroke="currentColor" strokeWidth="138" />
      </svg>
      loopback
    </>
  );
}
