'use client';

// SP-16 preview: a value that changes many times a second (a slot drag, a list scroll) kept outside Sp16Preview's state, so a change re-renders only
// the component that draws it, not the whole unit. Sp16Preview owns the store (it outlives screen changes, like the state it replaces); the drawing
// component reads it with useSp16StoreValue.
import { useLayoutEffect, useState } from 'react';

/** { get, set, subscribe }. `set` takes the same forms as a React state setter: a value or (prev) => next. */
export function createValueStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) {
      const v = typeof next === 'function' ? next(value) : next;
      if (Object.is(v, value)) return;
      value = v;
      listeners.forEach((l) => l(v));
    },
    subscribe(l) {
      listeners.add(l);
      return () => { listeners.delete(l); };
    },
  };
}

/**
 * The store's current value. A change is a state update in the calling component, so it is batched with the other updates of the same event (as the
 * Sp16Preview state it replaces was). The value must not be a function (it is handed to a state setter).
 */
export function useSp16StoreValue(store) {
  const [value, setValue] = useState(store.get);
  useLayoutEffect(() => {
    setValue(store.get()); // a change between the render and this subscription
    return store.subscribe(setValue);
  }, [store]);
  return value;
}
