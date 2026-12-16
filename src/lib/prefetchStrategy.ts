export interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

export interface IdlePrefetchPlan {
  routeCount: number;
  imageCount: number;
  staggerMs: number;
  allowIntentImagePrewarm: boolean;
}

/**
 * Chooses a conservative prefetch budget based on the browser's Network Information API.
 * On slow or data-saver links, avoid competing with the article the user actually taps.
 */
export function getIdlePrefetchPlan(
  connection?: NetworkInformationLike | null
): IdlePrefetchPlan {
  if (connection?.saveData) {
    return {
      routeCount: 0,
      imageCount: 0,
      staggerMs: 0,
      allowIntentImagePrewarm: false,
    };
  }

  const effectiveType = connection?.effectiveType?.toLowerCase();
  if (effectiveType === "slow-2g" || effectiveType === "2g") {
    return {
      routeCount: 0,
      imageCount: 0,
      staggerMs: 0,
      allowIntentImagePrewarm: false,
    };
  }

  if (effectiveType === "3g") {
    return {
      routeCount: 3,
      imageCount: 0,
      staggerMs: 150,
      allowIntentImagePrewarm: false,
    };
  }

  return {
    routeCount: 6,
    imageCount: 2,
    staggerMs: 80,
    allowIntentImagePrewarm: true,
  };
}
