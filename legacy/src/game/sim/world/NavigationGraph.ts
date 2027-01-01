import type { SectorId, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import { vecDist } from '../../core/math';
import type { SpatialIndex } from './SpatialIndex';
import { type WorldDefinition, inferSectorAt } from './WorldDefinition';

export type NavNodeKind = 'walk' | 'anchor' | 'pad' | 'air';
export type NavEdgeKind = 'walk' | 'bridge' | 'jump_pad' | 'grapple' | 'fly';

export interface NavNode {
  readonly id: number;
  readonly kind: NavNodeKind;
  readonly position: Vec3;
  readonly sectorId: SectorId;
  readonly solidId?: string;
}

export interface NavEdge {
  readonly from: number;
  readonly to: number;
  readonly kind: NavEdgeKind;
  readonly cost: number;
}

export interface NavGraphValidationReport {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly allSpawnsSnapped: boolean;
  readonly allSectorsReachableFromSpawn: boolean;
  readonly unreachableSectors: SectorId[];
}

/**
 * Authoritative vertical NavigationGraph derived from WorldDefinition + SpatialIndex.
 * Used by flying/ground enemy navigation, spawn reachability validation, and tactical map markers.
 */
export class NavigationGraph {
  public readonly nodes: NavNode[] = [];
  public readonly edges: NavEdge[] = [];
  private readonly adjacency = new Map<number, NavEdge[]>();
  private readonly pathCache = new Map<string, Vec3[]>();
  private readonly maxCacheEntries = 64;

  constructor(world: WorldDefinition, spatial: SpatialIndex) {
    this.buildNodes(world, spatial);
    this.buildEdges(world, spatial);
  }

  private addNode(kind: NavNodeKind, position: Vec3, solidId?: string): NavNode {
    const node: NavNode = {
      id: this.nodes.length,
      kind,
      position: { ...position },
      sectorId: inferSectorAt(position.x, position.z),
      solidId,
    };
    this.nodes.push(node);
    this.adjacency.set(node.id, []);
    return node;
  }

  private addEdge(from: number, to: number, kind: NavEdgeKind, cost: number): void {
    const edge: NavEdge = { from, to, kind, cost };
    this.edges.push(edge);
    this.adjacency.get(from)?.push(edge);
  }

  private buildNodes(world: WorldDefinition, spatial: SpatialIndex): void {
    // 1. Walk nodes on walkable top surfaces (bridges, decks, plazas, roads)
    for (let i = 0; i < world.solids.length; i++) {
      const s = world.solids[i];
      if (
        s.material === 'wallrun' ||
        s.material === 'portalPanel' ||
        s.material === 'trim' ||
        s.id.startsWith('perimeter_wall_')
      ) {
        continue;
      }
      const w = s.maxX - s.minX;
      const d = s.maxZ - s.minZ;
      if (w < 4 || d < 4) continue;
      // Only include walkable horizontal slabs & rooftop crowns
      if (s.material === 'skyscraper' && s.maxY > 125) continue;

      const cx = (s.minX + s.maxX) * 0.5;
      const cz = (s.minZ + s.maxZ) * 0.5;
      const topY = s.maxY + 0.1;
      const centerPos = { x: cx, y: topY, z: cz };
      if (!spatial.isPointInsideSolid({ x: cx, y: topY + 0.9, z: cz }, 0.35)) {
        this.addNode('walk', centerPos, s.id);
      }

      // Sample endpoints for long avenues/bridges so adjacent decks link cleanly
      if (d >= 40) {
        for (const zOff of [-d * 0.42, d * 0.42]) {
          const p = { x: cx, y: topY, z: cz + zOff };
          if (!spatial.isPointInsideSolid({ x: p.x, y: p.y + 0.9, z: p.z }, 0.35)) {
            this.addNode('walk', p, s.id);
          }
        }
      }
      if (w >= 40) {
        for (const xOff of [-w * 0.42, w * 0.42]) {
          const p = { x: cx + xOff, y: topY, z: cz };
          if (!spatial.isPointInsideSolid({ x: p.x, y: p.y + 0.9, z: p.z }, 0.35)) {
            this.addNode('walk', p, s.id);
          }
        }
      }
    }

    // Ensure player spawn and ground/sniper spawns have explicit walk nodes
    this.addNode('walk', { ...world.playerSpawn }, 'south_deck');
    for (const sp of world.spawnPoints) {
      if (sp.kind === 'ground' || sp.kind === 'sniper') {
        this.addNode('walk', sp.position);
      } else {
        this.addNode('air', sp.position);
      }
    }

    // 2. Pad nodes at jump pads
    for (const jp of world.jumpPads) {
      this.addNode('pad', { x: jp.x, y: jp.y + 0.2, z: jp.z });
    }

    // 3. Anchor nodes at swing cranes
    for (const a of world.anchors) {
      this.addNode('anchor', { x: a.x, y: a.y, z: a.z });
    }

    // 4. Open-airway flight lattice nodes along corridors and rings (culled by SpatialIndex)
    const airCoords: [number, number, number][] = [];
    for (let v = -360; v <= 360; v += 90) {
      airCoords.push([0, 24, v], [v, 28, 2]);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        airCoords.push([sx * 124, 58, sz * 124], [sx * 248, 44, sz * 248]);
      }
    }
    for (const [x, y, z] of airCoords) {
      if (!spatial.isPointInsideSolid({ x, y, z }, 1.6)) {
        this.addNode('air', { x, y, z });
      }
    }
  }

  private buildEdges(world: WorldDefinition, spatial: SpatialIndex): void {
    const walkAndPad = this.nodes.filter((n) => n.kind === 'walk' || n.kind === 'pad');
    const anchors = this.nodes.filter((n) => n.kind === 'anchor');
    const airNodes = this.nodes.filter((n) => n.kind === 'air' || n.kind === 'anchor');

    // Walk & bridge connections between walkable/pad nodes
    for (let i = 0; i < walkAndPad.length; i++) {
      const a = walkAndPad[i];
      for (let j = i + 1; j < walkAndPad.length; j++) {
        const b = walkAndPad[j];
        const horiz = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
        const dy = Math.abs(a.position.y - b.position.y);
        if (horiz > 96 || dy > 6.5) continue;

        const pA = { x: a.position.x, y: a.position.y + 1.2, z: a.position.z };
        const pB = { x: b.position.x, y: b.position.y + 1.2, z: b.position.z };
        if (!spatial.hasLineOfSight(pA, pB)) continue;

        const kind: NavEdgeKind = a.sectorId !== b.sectorId ? 'bridge' : 'walk';
        const cost = vecDist(a.position, b.position);
        this.addEdge(a.id, b.id, kind, cost);
        this.addEdge(b.id, a.id, kind, cost);
      }
    }

    // Directed jump-pad ballistic edges
    for (const jp of world.jumpPads) {
      const padNode = this.nearestNode({ x: jp.x, y: jp.y, z: jp.z }, 'pad');
      if (!padNode) continue;
      // Estimate ballistic apex landing point
      const flightT = (2 * jp.boostY) / BALANCE.movement.gravity;
      const landX = jp.x + jp.boostDirX * flightT * 0.55;
      const landZ = jp.z + jp.boostDirZ * flightT * 0.55;
      const landY = jp.y + jp.boostY * 0.35;
      const target = this.nearestNode({ x: landX, y: landY, z: landZ }, 'walk');
      if (target && target.id !== padNode.id) {
        this.addEdge(padNode.id, target.id, 'jump_pad', vecDist(padNode.position, target.position) * 0.65);
      }
    }

    // Grapple edges from walk nodes to reachable cranes in range with LOS
    for (const wn of walkAndPad) {
      const eye = { x: wn.position.x, y: wn.position.y + 1.7, z: wn.position.z };
      for (const an of anchors) {
        const d = vecDist(eye, an.position);
        if (d < 8 || d > BALANCE.swing.maxRange * 0.85) continue;
        if (an.position.y < eye.y + 4) continue;
        if (spatial.hasLineOfSight(eye, an.position)) {
          this.addEdge(wn.id, an.id, 'grapple', d * 0.75);
          this.addEdge(an.id, wn.id, 'grapple', d * 0.75);
        }
      }
    }

    // Fly edges between aerial & anchor nodes with clear flight corridor
    for (let i = 0; i < airNodes.length; i++) {
      const a = airNodes[i];
      for (let j = i + 1; j < airNodes.length; j++) {
        const b = airNodes[j];
        const d = vecDist(a.position, b.position);
        if (d > 145) continue;
        if (!spatial.hasLineOfSight(a.position, b.position)) continue;
        this.addEdge(a.id, b.id, 'fly', d);
        this.addEdge(b.id, a.id, 'fly', d);
      }
    }
  }

  public nearestNode(pos: Readonly<Vec3>, kind?: NavNodeKind): NavNode | null {
    let best: NavNode | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (kind && n.kind !== kind) continue;
      const dx = n.position.x - pos.x;
      const dy = n.position.y - pos.y;
      const dz = n.position.z - pos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = n;
      }
    }
    return best;
  }

  /**
   * Bounded A* path search supporting 'ground' (walk/bridge/pad) and 'air' (fly/grapple/all) capabilities.
   */
  public findPath(
    fromPos: Readonly<Vec3>,
    toPos: Readonly<Vec3>,
    capability: 'ground' | 'air' | 'player',
  ): Vec3[] {
    const start = this.nearestNode(fromPos, capability === 'air' ? 'air' : 'walk') ?? this.nearestNode(fromPos);
    const goal = this.nearestNode(toPos, capability === 'air' ? 'air' : 'walk') ?? this.nearestNode(toPos);
    if (!start || !goal) return [{ ...toPos }];
    if (start.id === goal.id) return [{ ...toPos }];

    const cacheKey = `${capability}:${start.id}:${goal.id}`;
    const cached = this.pathCache.get(cacheKey);
    if (cached) return cached;

    const gScore = new Map<number, number>([[start.id, 0]]);
    const fScore = new Map<number, number>([[start.id, vecDist(start.position, goal.position)]]);
    const cameFrom = new Map<number, number>();
    const open = new Set<number>([start.id]);
    const closed = new Set<number>();

    let iterations = 0;
    const maxIterations = 240;

    while (open.size > 0 && iterations++ < maxIterations) {
      let current = -1;
      let lowestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          current = id;
        }
      }
      if (current === -1) break;
      if (current === goal.id) {
        const waypoints: Vec3[] = [];
        let cur: number | undefined = current;
        while (cur !== undefined) {
          waypoints.push({ ...this.nodes[cur].position });
          cur = cameFrom.get(cur);
        }
        waypoints.reverse();
        if (this.pathCache.size >= this.maxCacheEntries) {
          const firstKey = this.pathCache.keys().next().value;
          if (firstKey !== undefined) this.pathCache.delete(firstKey);
        }
        this.pathCache.set(cacheKey, waypoints);
        return waypoints;
      }

      open.delete(current);
      closed.add(current);

      const edges = this.adjacency.get(current) ?? [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (closed.has(e.to)) continue;
        if (capability === 'ground' && (e.kind === 'fly' || e.kind === 'grapple')) continue;
        if (capability === 'air' && (e.kind === 'walk' || e.kind === 'bridge' || e.kind === 'jump_pad')) continue;

        const tentativeG = (gScore.get(current) ?? Infinity) + e.cost;
        if (tentativeG < (gScore.get(e.to) ?? Infinity)) {
          cameFrom.set(e.to, current);
          gScore.set(e.to, tentativeG);
          fScore.set(e.to, tentativeG + vecDist(this.nodes[e.to].position, goal.position));
          open.add(e.to);
        }
      }
    }

    return [{ ...toPos }];
  }

  /** Checks whether a target position is reachable from a sector using player traversal or air edges. */
  public isReachableFrom(fromPos: Readonly<Vec3>, toPos: Readonly<Vec3>): boolean {
    const start = this.nearestNode(fromPos, 'walk') ?? this.nearestNode(fromPos);
    const goal = this.nearestNode(toPos);
    if (!start || !goal) return false;
    if (start.id === goal.id) return true;

    const visited = new Set<number>([start.id]);
    const queue: number[] = [start.id];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === goal.id) return true;
      const edges = this.adjacency.get(cur) ?? [];
      for (let i = 0; i < edges.length; i++) {
        const nxt = edges[i].to;
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    return false;
  }

  /** Automated validation helper for unit/integration tests. */
  public validate(world: WorldDefinition): NavGraphValidationReport {
    let allSpawnsSnapped = true;
    for (const sp of world.spawnPoints) {
      const n = this.nearestNode(sp.position, sp.kind === 'air' ? 'air' : 'walk');
      if (!n || vecDist(n.position, sp.position) > 6) {
        allSpawnsSnapped = false;
        break;
      }
    }

    const start = this.nearestNode(world.playerSpawn, 'walk') ?? this.nodes[0];
    const reachableSectors = new Set<SectorId>();
    if (start) {
      const visited = new Set<number>([start.id]);
      const queue = [start.id];
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        reachableSectors.add(this.nodes[cur].sectorId);
        const edges = this.adjacency.get(cur) ?? [];
        for (let i = 0; i < edges.length; i++) {
          const nxt = edges[i].to;
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }
    }

    const unreachableSectors = world.sectors
      .map((s) => s.id)
      .filter((id) => !reachableSectors.has(id));

    return {
      nodeCount: this.nodes.length,
      edgeCount: this.edges.length,
      allSpawnsSnapped,
      allSectorsReachableFromSpawn: unreachableSectors.length === 0,
      unreachableSectors,
    };
  }
}
