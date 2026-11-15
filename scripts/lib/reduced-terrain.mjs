// Reduce a LOLA polar grid by averaging blocks of factor x factor pixels.
// The result keeps the same polar stereographic layout, just coarser.

/** In-memory grid with the same shape as loadLolaGrid's, backed by 16-bit half-meter heights. */
export function downsampleGrid(grid, factor) {
  const lines = Math.floor(grid.lines / factor);
  const samples = Math.floor(grid.samples / factor);
  const heights = new Int16Array(lines * samples); // (radius - 1737400 m) * 2, like LOLA
  for (let l = 0; l < lines; l++) {
    for (let s = 0; s < samples; s++) {
      let sum = 0;
      for (let dl = 0; dl < factor; dl++) {
        const row = (l * factor + dl) * grid.samples + s * factor;
        for (let ds = 0; ds < factor; ds++) sum += grid.radiusAt(row + ds);
      }
      heights[l * samples + s] = Math.round((sum / (factor * factor) - 1_737_400) * 2);
    }
  }
  return {
    name: `${grid.name}_x${factor}`,
    lines,
    samples,
    scaleM: grid.scaleM * factor,
    // The center of new pixel j sits at old pixel factor*j + (factor-1)/2.
    lineOffset: (grid.lineOffset - (factor - 1) / 2) / factor,
    sampleOffset: (grid.sampleOffset - (factor - 1) / 2) / factor,
    heights,
    radiusAt: (i) => heights[i] / 2 + 1_737_400,
  };
}
