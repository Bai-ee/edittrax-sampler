// A tiny hook runner for unit tests (no DOM, no test renderer in this repo): runs a hook function like a component, keeps its state and refs between
// renders, runs effects (with their dependency check) and their cleanups, and re-renders after a state change. Fakes only; no React reconciler.
// It sets React's dispatcher through a React internal on purpose (no test-renderer dependency): update it on a React upgrade.
import React from 'react';

const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const sameDeps = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/** renderHook(fn) -> { result (latest return value), rerender(), unmount(), renders }. fn takes the props given to rerender(props). */
export function renderHook(fn, initialProps) {
  const slots = [];
  const run = { props: initialProps, result: undefined, renders: 0, unmounted: false };
  let cursor = 0;
  let pending = [];
  const dispatcher = {
    useState(init) {
      const i = cursor++;
      if (!slots[i]) {
        slots[i] = { value: typeof init === 'function' ? init() : init };
        slots[i].set = (next) => {
          const v = typeof next === 'function' ? next(slots[i].value) : next;
          if (Object.is(v, slots[i].value) || run.unmounted) return;
          slots[i].value = v;
          render();
        };
      }
      return [slots[i].value, slots[i].set];
    },
    useRef(init) { const i = cursor++; if (!slots[i]) slots[i] = { ref: { current: init } }; return slots[i].ref; },
    useMemo(factory, deps) {
      const i = cursor++;
      if (!slots[i] || !sameDeps(slots[i].deps, deps)) slots[i] = { deps, value: factory() };
      return slots[i].value;
    },
    useCallback(cb, deps) { return dispatcher.useMemo(() => cb, deps); },
    useEffect(effect, deps) {
      const i = cursor++;
      if (slots[i] && deps && sameDeps(slots[i].deps, deps)) return;
      const prev = slots[i];
      slots[i] = { deps, effect, cleanup: prev?.cleanup };
      pending.push(() => {
        slots[i].cleanup?.();
        slots[i].cleanup = effect() || undefined;
      });
    },
  };
  dispatcher.useLayoutEffect = dispatcher.useEffect;
  dispatcher.useReducer = undefined;
  function render() {
    const prevH = internals.H;
    internals.H = dispatcher;
    cursor = 0;
    pending = [];
    try { run.result = fn(run.props); run.renders += 1; } finally { internals.H = prevH; }
    const todo = pending;
    pending = [];
    todo.forEach((e) => e());
  }
  render();
  return {
    get result() { return run.result; },
    get renders() { return run.renders; },
    rerender(props) { if (props !== undefined) run.props = props; render(); },
    /** React StrictMode in dev: every effect's cleanup runs, then every effect runs again. */
    strictRemount() { slots.forEach((x) => { if (x?.effect) { x.cleanup?.(); x.cleanup = x.effect() || undefined; } }); },
    unmount() { run.unmounted = true; slots.forEach((s) => s?.cleanup?.()); },
  };
}
