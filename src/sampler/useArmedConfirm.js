import { useEffect, useState } from 'react';

/** Two-press confirm: [armed, setArmed]. Once armed it disarms itself after `ms`. */
export default function useArmedConfirm(ms) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), ms);
    return () => clearTimeout(t);
  }, [armed, ms]);
  return [armed, setArmed];
}
