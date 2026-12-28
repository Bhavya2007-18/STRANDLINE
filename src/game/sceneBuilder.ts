// Re-export barrel preserving backwards compatibility after modularizing world vs entity builders.
export {
  type ArenaSceneObjects,
  type SkyVessel,
  type TrafficVisualSlot,
  type TrafficVisualSlot as TrafficVehicle,
  buildArenaScene,
  buildRealisticSky,
} from './worldBuilder';

export {
  type EnemyMeshRig,
  type PlayerBodyRig,
  type PortalMeshRig,
  type ViewModelRig,
  buildEnemyModel,
  buildPlayerHumanoid,
  buildPortalMesh,
  buildViewModel,
} from './entityBuilder';
