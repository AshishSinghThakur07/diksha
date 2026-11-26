// client/src/hooks/useDebouncedValue.js
// A value that follows its input only after it has been still for `delay` ms — so typing in a search box asks the server once, not on every key.

import { useEffect, useState } from 'react';

export const useDebouncedValue = (value, delay = 300) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};

export default useDebouncedValue;
