import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Fit the overview into the space left by the title and controls. Paging is local
// to this display. It never changes slide numbers or what the presenter broadcasts.
export function OverviewGrid({
  children,
  full,
  ja = false,
  content,
}: {
  children: ReactElement[];
  full: boolean;
  ja?: boolean;
  content: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(4);
  const [offset, setOffset] = useState(0);
  const count = children.length;
  const start = full && offset < count ? Math.floor(offset / size) * size : 0;
  const end = full ? Math.min(start + size, count) : count;
  useLayoutEffect(() => {
    const area = viewport.current!;
    if (!full) {
      area.classList.remove('compact');
      setOffset(0);
      setSize(4);
      return;
    }
    function fit() {
      const grid = area.firstElementChild as HTMLElement;
      const cells = Array.from(grid.children) as HTMLElement[];
      const height = area.clientHeight;
      if (!height || !cells.length) return;
      area.classList.add('measuring');
      area.classList.remove('compact');
      if (grid.offsetHeight > height) area.classList.add('compact');
      let capacity = 4;
      if (grid.offsetHeight > height) {
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        const gap = parseFloat(getComputedStyle(grid).rowGap);
        const heights = cells.map((cell) => cell.offsetHeight);
        const fitsPair =
          columns > 1
            ? Math.max(...heights) + 46 <= height
            : Math.max((heights[0] || 0) + (heights[1] || 0), (heights[2] || 0) + (heights[3] || 0)) +
                gap +
                46 <=
              height;
        capacity = fitsPair ? 2 : 1;
      }
      area.classList.remove('measuring');
      setSize(capacity);
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    return () => observer.disconnect();
  }, [full, content, count]);
  return (
    <div className="topic-area" ref={viewport}>
      <div className="theme-grid" data-solo={end - start === 1}>
        {children.map((child, i) => (
          <div className="topic-cell" key={child.key ?? i} hidden={i < start || i >= end}>
            {child}
          </div>
        ))}
      </div>
      {full && size < count && (
        <div className="topic-pages">
          <button
            aria-label={ja ? '前の質問' : 'Previous questions'}
            disabled={!start}
            onClick={() => setOffset(start - size)}
          >
            <ChevronLeft size={16} />
          </button>
          <span aria-live="polite">
            {ja ? '質問' : 'Questions'} {start + 1}
            {end > start + 1 ? '–' + end : ''} / {count}
          </span>
          <button
            aria-label={ja ? '次の質問' : 'More questions'}
            disabled={end >= count}
            onClick={() => setOffset(end)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
