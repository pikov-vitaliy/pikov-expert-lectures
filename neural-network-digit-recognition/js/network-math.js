/** Everything that enters one neuron: a signed addend for every link, in the order of the sources. */
export function explainNeuron(network, result, { layer, index }) {
  const signals = result.activations[layer - 1];
  const { weights, biases } = network.layers[layer - 1];
  const links = Array.from(signals, (signal, source) => {
    const weight = weights[index * signals.length + source];
    return { source, signal, weight, addend: weight * signal };
  });
  return {
    layer, index, links, bias: biases[index],
    z: result.sums[layer - 1][index], activation: result.activations[layer][index],
  };
}

/** The addends that weigh the most, whatever their sign. */
export function strongest(links, count) {
  return links.filter(({ addend }) => addend !== 0)
    .sort((a, b) => Math.abs(b.addend) - Math.abs(a.addend) || a.source - b.source)
    .slice(0, count);
}

/** The five largest addends of a sum and everything else in one line, as on paper. `keep` stays in sight whatever its size. */
export function writeSum(links, { count = 5, keep = null } = {}) {
  let main = strongest(links, count);
  const kept = links.find(({ source }) => source === keep);
  if (kept && !main.includes(kept)) main = [...main.slice(0, count - 1), kept];
  const shown = new Set(main);
  let others = 0;
  for (const link of links) if (!shown.has(link)) others += link.addend;
  return { main, others, othersCount: links.length - main.length };
}

/** How many of the strongest links are followed from a neuron of the layer, and how many neurons go on. */
const FOLLOW = {
  3: [{ links: 12, neurons: 3 }, { links: 5, neurons: 4 }, { links: 14 }],
  2: [{ links: 16, neurons: 4 }, { links: 14 }],
  1: [{ links: 28 }],
};

/**
 * The way back from the chosen neuron to the pixels along the largest addends. Every neuron on the way
 * chooses its own ones, so the way never breaks off.
 */
export function tracePath(network, result, selection) {
  const edges = [];
  let targets = [selection.index];
  for (const [step, { links: count, neurons }] of FOLLOW[selection.layer].entries()) {
    const layer = selection.layer - step;
    const weightOf = new Map();
    for (const target of targets) {
      const links = strongest(explainNeuron(network, result, { layer, index: target }).links, count);
      for (const { source, addend } of links) {
        edges.push({ layer, source, target, addend, share: Math.abs(addend) / Math.abs(links[0].addend) });
        weightOf.set(source, (weightOf.get(source) ?? 0) + Math.abs(addend));
      }
    }
    targets = [...weightOf].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, neurons).map(([source]) => source);
  }
  return edges;
}
