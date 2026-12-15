import { useEffect, useState } from "react";

/**
 * Returns true once `isLoading` has stayed true for `thresholdMs`.
 * Used to show the "Waking up the server..." hint when there is no cached data.
 */
export function useSlowLoading(isLoading: boolean, thresholdMs = 5_000): boolean {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setIsSlow(false);
      return;
    }

    const timer = setTimeout(() => setIsSlow(true), thresholdMs);
    return () => clearTimeout(timer);
  }, [isLoading, thresholdMs]);

  return isSlow;
}
