/**
 * Pure, DOM-free UPGMA (average-linkage) agglomerative hierarchical clustering.
 *
 * Used by both the interactive Heatmap component and the standalone CLI/MCP SVG renderer
 * to order gene sets by pairwise Jaccard distance (`1 - J`) and draw dendrogram branches.
 */

/** Node in a binary UPGMA dendrogram tree. */
export interface DendrogramNode {
  id: number;
  leafIndex?: number;
  left?: DendrogramNode;
  right?: DendrogramNode;
  height: number;
  leafOrder: number[];
  /** Visual position in leaf index coordinates (`0 .. n-1`). */
  pos: number;
}

/** Ordered leaf indices, dendrogram root, and normalized maximum merge height. */
export interface ClusteringResult {
  order: number[];
  root: DendrogramNode | null;
  maxHeight: number;
}

/**
 * Agglomerative hierarchical clustering (UPGMA / unweighted pair-group average linkage)
 * on a symmetric `n × n` distance matrix with entries in `[0, 1]`.
 */
export function hierarchicalCluster(distanceMatrix: number[][]): ClusteringResult {
  const n = distanceMatrix.length;
  if (n === 0) return { order: [], root: null, maxHeight: 0 };
  if (n === 1) {
    return {
      order: [0],
      root: { id: 0, leafIndex: 0, height: 0, leafOrder: [0], pos: 0 },
      maxHeight: 0,
    };
  }

  interface Cluster {
    node: DendrogramNode;
    members: number[];
  }

  let nextId = n;
  const clusters: Cluster[] = Array.from({ length: n }, (_, i) => ({
    node: { id: i, leafIndex: i, height: 0, leafOrder: [i], pos: i },
    members: [i],
  }));

  const clusterDistance = (a: Cluster, b: Cluster): number => {
    let sum = 0;
    let count = 0;
    for (const i of a.members) {
      for (const j of b.members) {
        sum += distanceMatrix[i][j];
        count++;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  while (clusters.length > 1) {
    let bestI = 0;
    let bestJ = 1;
    let bestDist = Infinity;

    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = clusterDistance(clusters[i], clusters[j]);
        if (d < bestDist) {
          bestDist = d;
          bestI = i;
          bestJ = j;
        }
      }
    }

    const left = clusters[bestI];
    const right = clusters[bestJ];
    const mergedMembers = [...left.members, ...right.members];
    const height = Math.max(bestDist, left.node.height, right.node.height, 0.001);

    const mergedNode: DendrogramNode = {
      id: nextId++,
      left: left.node,
      right: right.node,
      height,
      leafOrder: [...left.node.leafOrder, ...right.node.leafOrder],
      pos: 0,
    };

    clusters.splice(bestJ, 1);
    clusters.splice(bestI, 1, { node: mergedNode, members: mergedMembers });
  }

  const root = clusters[0].node;
  const order = root.leafOrder;

  // Assign final leaf positions (0..n-1) according to leafOrder
  const posByLeaf = new Map<number, number>();
  order.forEach((leafIdx, visualPos) => posByLeaf.set(leafIdx, visualPos));

  const assignPositions = (node: DendrogramNode): number => {
    if (node.leafIndex !== undefined) {
      node.pos = posByLeaf.get(node.leafIndex) ?? 0;
      return node.pos;
    }
    const leftPos = node.left ? assignPositions(node.left) : 0;
    const rightPos = node.right ? assignPositions(node.right) : leftPos;
    node.pos = (leftPos + rightPos) / 2;
    return node.pos;
  };
  assignPositions(root);

  return {
    order,
    root,
    maxHeight: Math.max(root.height, 0.01),
  };
}
