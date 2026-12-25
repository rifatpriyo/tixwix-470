/** What a promise gives when it is there in time, and null when it is not. For
    something that a page can do without. */
export function soon<T>(
  promise: Promise<T>,
  wait: number,
): Promise<{ value: T } | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), wait);
    promise
      .then((value) => resolve({ value }), reject)
      .finally(() => clearTimeout(timer));
  });
}
