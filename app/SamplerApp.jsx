'use client';
// The page host: the sampler fills the window. The sampler makes no server request (see src/sampler/sp16-edition.js). The chassis look is passed in as `theme`, as the tool expects.
import { useEffect, useState } from 'react';
import Sp16StudioTool from '../src/sampler/Sp16StudioTool.jsx';

const NARROW_QUERY = '(max-width: 820px)';
const THEME = {
  chassisBg: 'repeating-linear-gradient(90deg, var(--chassis-grain) 0 1px, transparent 1px 3px), linear-gradient(180deg, var(--chassis-hi), var(--chassis-lo))',
  chassisEdge: 'inset 0 1px 0 var(--bevel), inset -1px 0 0 var(--seam)',
};

export default function SamplerApp() {
  const [isNarrow, setIsNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const apply = () => setIsNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return (
    <main id="sampler-page-shell" data-section="sampler-page">
      <Sp16StudioTool isNarrow={isNarrow} top={0} theme={THEME} />
    </main>
  );
}
