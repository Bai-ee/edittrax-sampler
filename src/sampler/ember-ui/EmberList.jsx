'use client';

// SP-16 preview, EMBER view: a list page (PROJECT, UTILITY, DISPLAY, APPS, TOOLS). Rows keep their place when not built yet and are drawn dim.
// Focus (white frame) is the selector position; a tap on a row focuses it, a tap on the focused row runs it (the unit's focus-then-open rule).
import React, { useEffect, useRef } from 'react';
import { Glyph } from './EmberGlyphs';
import StepScroll from '../Sp16StepScroll';

export default function EmberList({
  id, title, rows, focus, live, valueOf, onTap,
}) {
  const listRef = useRef(null);
  useEffect(() => { // keep the focused row in view (manual scrollTop: scrollIntoView could shift the clipped unit)
    const list = listRef.current;
    const row = list?.children[focus];
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [focus]);
  return (
    <div id={id} className="sp16-ember-list" data-section="sp16-ember-list">
      <div id={`${id}-title`} className="sp16-ember-list-title">{title}</div>
      <StepScroll id={`${id}-rows`} className="sp16-ember-list-rows" role="list" scrollRef={listRef} rowSelector=".sp16-ember-row">
        {rows.map((row, i) => {
          const val = valueOf ? valueOf(row) : '';
          return (
            <button
              key={row.id} id={`${id}-row-${row.id}`} type="button" className="sp16-ember-row" role="listitem"
              data-focus={focus === i ? '1' : undefined} data-live={live(row) ? '1' : '0'} aria-disabled={live(row) ? undefined : 'true'}
              onClick={() => onTap(i)}
            >
              <span>{row.label}</span>
              {val ? <span className="sp16-ember-row-val">{val}</span> : row.kind === 'go' ? <Glyph name="chevron" /> : null}
            </button>
          );
        })}
      </StepScroll>
    </div>
  );
}
