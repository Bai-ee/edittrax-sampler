// SP-16 preview, EMBER view: the stylesheet of the icon set (stroke looks chosen by data-ico on #sp16-ember-screen). Injected by Sp16LcdEmber.

// Looks. Strokes are set per style on the screen root; `vector-effect` keeps the width when the svg is scaled.
export const EMBER_ICONS_CSS = `
.sp16-ember-ico{width:1em;height:1em;flex:none;display:block;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.5;overflow:visible}
.sp16-ember-ico *{vector-effect:none}
.sp16-ember-ico .f{fill:none}
.sp16-ember-ico circle.f{fill:currentColor;stroke:none}
#sp16-ember-screen[data-ico="thin"] .sp16-ember-ico{stroke-width:1.25}
#sp16-ember-screen[data-ico="bold"] .sp16-ember-ico{stroke-width:2.25}
#sp16-ember-screen[data-ico="lcd"] .sp16-ember-ico{stroke-width:2.25;stroke-linecap:square;stroke-linejoin:miter;shape-rendering:crispEdges}
#sp16-ember-screen[data-ico="lcd"] .sp16-ember-ico .f{fill:currentColor;fill-opacity:.32}
#sp16-ember-screen[data-ico="lcd"] .sp16-ember-ico circle.f{fill-opacity:1}
`;
