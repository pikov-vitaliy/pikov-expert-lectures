export const EPOCH_COUNT = 12;
export const TRAINING_RATE = 0.3;
export const TRAINING_SEED = 20261114;

export function createTrainingRandom(seed = TRAINING_SEED) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The order of the examples in one epoch: a Fisher–Yates shuffle, the same on every computer. */
export function shuffled(samples, random) {
  const order = [...samples];
  for (let index = order.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [order[index], order[target]] = [order[target], order[index]];
  }
  return order;
}
