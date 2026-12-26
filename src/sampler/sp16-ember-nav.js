// SP-16 preview, EMBER view: the navigation reducer. Pure (no React): { stack, focus, popup }.
// `stack` holds the EMBER-only pages (home, project, utility, ...). The views Sp16Preview already owns (OPEN list, FOLDERS, FAVORITES, VOX,
// ARRANGER) are not on the stack: `view` says which of them is up, and BACK leaves them through the preview's own backKey.
import { PAGE_TITLES, VIEW_TITLES, focusCount } from './sp16-ember-pages.js';

export const initialNav = () => ({
  stack: ['home'], focus: {}, popup: null,
});

export const topPage = (nav) => nav.stack[nav.stack.length - 1];
export const wrapIndex = (i, count) => (count > 0 ? ((i % count) + count) % count : 0);
export const focusOf = (nav, page = topPage(nav)) => nav.focus[page] || 0;
/** True when index is already the focus: a second tap on it opens (the manual's focus-then-open rule). */
export const isFocused = (nav, index, page = topPage(nav)) => focusOf(nav, page) === index;

/**
 * Actions: home | utility (SHIFT+HOME) | open {page} | back | turn {delta, page?} | focus {index, page?} | popup {name} | closePopup .
 */
export function navReducer(nav, action) {
  switch (action.type) {
    case 'home':
      return { ...nav, stack: ['home'], popup: null };
    case 'utility':
      return nav.stack.includes('utility') ? { ...nav, stack: ['home'], popup: null } : { ...nav, stack: ['home', 'utility'], popup: null };
    case 'open': {
      if (!PAGE_TITLES[action.page] || action.page === 'home') return nav;
      if (topPage(nav) === action.page) return nav;
      return { ...nav, stack: [...nav.stack, action.page], popup: null, focus: { ...nav.focus, [action.page]: 0 } };
    }
    case 'back':
      if (nav.popup) return { ...nav, popup: null };
      return nav.stack.length > 1 ? { ...nav, stack: nav.stack.slice(0, -1) } : nav;
    case 'turn': {
      const page = action.page || topPage(nav);
      const count = action.count ?? focusCount(page);
      return { ...nav, focus: { ...nav.focus, [page]: wrapIndex(focusOf(nav, page) + action.delta, count) } };
    }
    case 'focus': {
      const page = action.page || topPage(nav);
      const count = action.count ?? focusCount(page);
      return { ...nav, focus: { ...nav.focus, [page]: wrapIndex(action.index, count) } };
    }
    case 'popup':
      return { ...nav, popup: action.name };
    case 'closePopup':
      return { ...nav, popup: null };
    default:
      return nav;
  }
}

/** Top-line path text: "HOME > UTILITY > TOOLS", plus the open view ("HOME > PROJECT > OPEN"). `view` is Sp16Preview's view name. */
export function pathText(nav, view = 'play') {
  const parts = nav.stack.map((p) => PAGE_TITLES[p] || p.toUpperCase());
  if (view === 'arranger') return ['HOME', 'ARRANGER'].join(' > ');
  const viewTitle = VIEW_TITLES[view];
  if (viewTitle) parts.push(viewTitle);
  return parts.join(' > ');
}

/** The last `n` levels of a path (the phone top line has room for two). */
export function pathTail(text, n = 2) {
  const parts = String(text).split(' > ');
  return parts.slice(-n).join(' > ');
}

/** Which header slots show what: slot 1 is the PROJECT button on top-level pages and a back arrow below them; slot 5 swaps on the TRACK MENU. */
export function headerSlots(nav, view = 'play') {
  const top = topPage(nav);
  const topLevel = view === 'play' && top === 'home' && !nav.popup;
  return {
    slot1: topLevel ? 'project' : 'back',
    slot5: view === 'play' && top === 'trackmenu' ? 'track-menu' : 'pages',
  };
}
