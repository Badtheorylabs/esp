function regionId(path) {
  return path.length ? `region:${path.join("/")}` : "region:root";
}

export function buildRegionHierarchy(nodes) {
  const regions = new Map();
  const ensureRegion = (path) => {
    const id = regionId(path);
    if (!regions.has(id)) {
      regions.set(id, {
        id,
        parentId: path.length ? regionId(path.slice(0, -1)) : null,
        childRegionIds: new Set(),
        nodeIds: [],
      });
    }
    return regions.get(id);
  };

  ensureRegion([]);
  const deliveredNodes = nodes.map((node) => {
    const path = [...(node.regionPath ?? [])];
    for (let depth = 1; depth <= path.length; depth++) {
      const region = ensureRegion(path.slice(0, depth));
      ensureRegion(path.slice(0, depth - 1)).childRegionIds.add(region.id);
    }
    const parentId = regionId(path);
    ensureRegion(path).nodeIds.push(node.id);
    return { ...node, parentId };
  });

  const deliveredRegions = [...regions.values()]
    .sort((left, right) => {
      const leftDepth = left.id === "region:root" ? 0 : left.id.split("/").length;
      const rightDepth = right.id === "region:root" ? 0 : right.id.split("/").length;
      return leftDepth - rightDepth || left.id.localeCompare(right.id);
    })
    .map((region) => ({
      ...region,
      childRegionIds: [...region.childRegionIds].sort(),
      nodeIds: [...region.nodeIds].sort((a, b) => a - b),
    }));

  return { regions: deliveredRegions, nodes: deliveredNodes };
}

export { regionId };
