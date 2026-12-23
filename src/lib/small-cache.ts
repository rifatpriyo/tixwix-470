/** Keeps what was worked out most recently, up to a total weight. People who ask
    for the same thing at the same moment share one piece of work. A failure is
    never kept, so the next person tries again. */
export function smallCache<T>(limit: number, weigh: (value: T) => number) {
  // A Map remembers the order things were put in, so the oldest comes first.
  const kept = new Map<string, T>();
  const working = new Map<string, Promise<T>>();
  let weight = 0;
  function keep(key: string, value: T) {
    if (weigh(value) > limit) return;
    kept.set(key, value);
    weight += weigh(value);
    for (const [oldest, old] of kept) {
      if (weight <= limit) return;
      kept.delete(oldest);
      weight -= weigh(old);
    }
  }
  return async (key: string, work: () => Promise<T>): Promise<T> => {
    const found = kept.get(key);
    if (found !== undefined) {
      kept.delete(key);
      kept.set(key, found);
      return found;
    }
    let job = working.get(key);
    if (!job) {
      job = work()
        .then((value) => {
          keep(key, value);
          return value;
        })
        .finally(() => working.delete(key));
      working.set(key, job);
    }
    return job;
  };
}
