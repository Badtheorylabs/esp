import { intersectionOverUnion, boxCenter } from "./geometry.mjs";

function normalizedLabel(label) {
  return String(label ?? "").replace(/\s+/g, " ").trim();
}

function centerSimilarity(a, b) {
  const ac = boxCenter(a);
  const bc = boxCenter(b);
  const distance = Math.hypot(ac.x - bc.x, ac.y - bc.y);
  const diagonal = Math.max(1, Math.hypot(a.x1 - a.x0, a.y1 - a.y0));
  return Math.max(0, 1 - distance / (diagonal * 2));
}

function matchScore(node, candidate) {
  const overlap = intersectionOverUnion(node.box, candidate.box);
  const position = centerSimilarity(node.box, candidate.box);
  const sameLabel = normalizedLabel(node.label)
    && normalizedLabel(node.label).toLowerCase() === normalizedLabel(candidate.label).toLowerCase();
  return overlap * 0.7 + position * 0.2 + (sameLabel ? 0.1 : 0);
}

function publicNode(candidate, id, timestamp) {
  return {
    id,
    parentId: candidate.parentId ?? null,
    box: { ...candidate.box },
    label: normalizedLabel(candidate.label),
    affordance: candidate.affordance ?? "inert",
    confidence: Number.isFinite(candidate.confidence) ? candidate.confidence : 1,
    role: candidate.role ?? null,
    targetKey: candidate.targetKey ?? null,
    regionPath: [...(candidate.regionPath ?? [])],
    scrollable: candidate.scrollable === true,
    firstSeenAt: timestamp,
    lastSeenAt: timestamp,
    missingFrames: 0,
  };
}

export class PersistentSkeleton {
  constructor({ matchThreshold = 0.3, vanishAfter = 2 } = {}) {
    this.matchThreshold = matchThreshold;
    this.vanishAfter = Math.max(1, vanishAfter);
    this.nodes = [];
    this.nextId = 1;
  }

  getNode(id) {
    return this.nodes.find((node) => node.id === id) ?? null;
  }

  reconcile(candidates, { timestamp = Date.now() } = {}) {
    const events = [];
    const available = new Set(this.nodes.map((node) => node.id));
    const matches = [];

    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
      for (const node of this.nodes) {
        if (!available.has(node.id)) continue;
        const score = matchScore(node, candidates[candidateIndex]);
        if (score >= this.matchThreshold) matches.push({ candidateIndex, nodeId: node.id, score });
      }
    }

    matches.sort((a, b) => b.score - a.score || a.nodeId - b.nodeId || a.candidateIndex - b.candidateIndex);
    const candidateMatches = new Map();
    for (const match of matches) {
      if (candidateMatches.has(match.candidateIndex) || !available.has(match.nodeId)) continue;
      candidateMatches.set(match.candidateIndex, match.nodeId);
      available.delete(match.nodeId);
    }

    const seen = new Set();
    candidates.forEach((candidate, index) => {
      const matchedId = candidateMatches.get(index);
      if (matchedId == null) {
        const node = publicNode(candidate, this.nextId++, timestamp);
        this.nodes.push(node);
        seen.add(node.id);
        events.push({ type: "appeared", nodeId: node.id, timestamp, node: { ...node, box: { ...node.box } } });
        return;
      }

      const node = this.getNode(matchedId);
      seen.add(node.id);
      const changes = {};
      const label = normalizedLabel(candidate.label);
      const affordance = candidate.affordance ?? "inert";
      if (label !== node.label) changes.label = { from: node.label, to: label };
      if (affordance !== node.affordance) changes.affordance = { from: node.affordance, to: affordance };
      if (["x0", "y0", "x1", "y1"].some((key) => candidate.box[key] !== node.box[key])) {
        changes.box = { from: { ...node.box }, to: { ...candidate.box } };
      }
      if ((candidate.role ?? null) !== node.role) changes.role = { from: node.role, to: candidate.role ?? null };
      if ((candidate.targetKey ?? null) !== node.targetKey) changes.targetKey = { from: node.targetKey, to: candidate.targetKey ?? null };
      if ((candidate.scrollable === true) !== node.scrollable) changes.scrollable = { from: node.scrollable, to: candidate.scrollable === true };

      node.box = { ...candidate.box };
      node.label = label;
      node.affordance = affordance;
      node.role = candidate.role ?? null;
      node.targetKey = candidate.targetKey ?? null;
      node.regionPath = [...(candidate.regionPath ?? node.regionPath ?? [])];
      node.scrollable = candidate.scrollable === true;
      node.confidence = Number.isFinite(candidate.confidence) ? candidate.confidence : node.confidence;
      node.parentId = candidate.parentId ?? node.parentId;
      node.lastSeenAt = timestamp;
      node.missingFrames = 0;
      if (Object.keys(changes).length) events.push({ type: "changed", nodeId: node.id, timestamp, changes });
    });

    const survivors = [];
    for (const node of this.nodes) {
      if (!seen.has(node.id)) node.missingFrames += 1;
      if (node.missingFrames >= this.vanishAfter) {
        events.push({ type: "vanished", nodeId: node.id, timestamp });
      } else {
        survivors.push(node);
      }
    }
    this.nodes = survivors.sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0 || a.id - b.id);
    return events;
  }

  snapshot() {
    return this.nodes.map((node) => ({ ...node, box: { ...node.box }, regionPath: [...node.regionPath] }));
  }
}
