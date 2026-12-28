import { vecLength } from '../core/math';
import type { PlayerBodyRig } from '../entityBuilder';
import type { PlayerState } from '../types';

/**
 * Presentation Animator for the articulated 2-segment exo-suit humanoid player body.
 */
export class BodyAnimator {
  private readonly body: PlayerBodyRig;

  constructor(body: PlayerBodyRig) {
    this.body = body;
  }

  public update(player: Readonly<PlayerState>, x: number, y: number, z: number, dt: number): void {
    this.body.root.position.set(x, y, z);
    this.body.root.rotation.y = player.yaw;

    const damp = 1 - Math.exp(-16 * dt);
    if (player.sliding) {
      this.body.torso.position.y += (0.55 - this.body.torso.position.y) * damp;
      this.body.torso.rotation.x += (-0.65 - this.body.torso.rotation.x) * damp;
      this.body.leftLeg.rotation.x += (1.35 - this.body.leftLeg.rotation.x) * damp;
      this.body.rightLeg.rotation.x += (0.55 - this.body.rightLeg.rotation.x) * damp;
      this.body.leftKnee.rotation.x += (-0.18 - this.body.leftKnee.rotation.x) * damp;
      this.body.rightKnee.rotation.x += (-1.35 - this.body.rightKnee.rotation.x) * damp;
    } else if (!player.grounded) {
      this.body.torso.position.y += (1.04 - this.body.torso.position.y) * damp;
      this.body.torso.rotation.x += (0.14 - this.body.torso.rotation.x) * damp;
      this.body.leftLeg.rotation.x += (0.62 - this.body.leftLeg.rotation.x) * damp;
      this.body.rightLeg.rotation.x += (-0.25 - this.body.rightLeg.rotation.x) * damp;
      this.body.leftKnee.rotation.x += (-0.85 - this.body.leftKnee.rotation.x) * damp;
      this.body.rightKnee.rotation.x += (-0.52 - this.body.rightKnee.rotation.x) * damp;
    } else {
      const strideAmp = Math.min(0.62, vecLength(player.velocity) * 0.042);
      const phaseSin = Math.sin(player.stridePhase);
      const targetL = phaseSin * strideAmp;
      const targetR = -targetL;
      const kneeL = Math.min(0, -Math.max(0, -phaseSin) * strideAmp * 1.15);
      const kneeR = Math.min(0, -Math.max(0, phaseSin) * strideAmp * 1.15);
      this.body.torso.position.y += (1.04 - this.body.torso.position.y) * damp;
      this.body.torso.rotation.x += (0 - this.body.torso.rotation.x) * damp;
      this.body.leftLeg.rotation.x += (targetL - this.body.leftLeg.rotation.x) * damp;
      this.body.rightLeg.rotation.x += (targetR - this.body.rightLeg.rotation.x) * damp;
      this.body.leftKnee.rotation.x += (kneeL - this.body.leftKnee.rotation.x) * damp;
      this.body.rightKnee.rotation.x += (kneeR - this.body.rightKnee.rotation.x) * damp;
    }
  }
}
