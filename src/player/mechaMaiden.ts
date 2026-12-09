import * as THREE from 'three';

export class MechaMaiden {
  readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly hairStrands: THREE.Mesh[] = [];
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly wingL = new THREE.Group();
  private readonly wingR = new THREE.Group();
  private readonly haloRing: THREE.Mesh;
  private readonly saberBlade: THREE.Mesh;
  private readonly wristSeal: THREE.Mesh;
  private readonly shieldAura: THREE.Mesh;
  private readonly accentMat: THREE.MeshStandardMaterial;

  private castTimer = 0;

  constructor(scene: THREE.Scene) {
    // Shared materials (high-contrast cyber maiden palette)
    const silverArmor = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.72,
      roughness: 0.22,
    });
    const whiteSilk = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.15,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    const titaniumDark = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.88,
      roughness: 0.24,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xfce7dc,
      roughness: 0.65,
      metalness: 0.04,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0xe8eef7,
      metalness: 0.28,
      roughness: 0.32,
      emissive: 0x1e293b,
      emissiveIntensity: 0.15,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x2ee59d,
      emissiveIntensity: 1.5,
      metalness: 0.4,
      roughness: 0.15,
    });

    // Pelvis & torso
    this.bodyPivot.position.y = 0.92;
    this.root.add(this.bodyPivot);

    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.22, 10), titaniumDark);
    pelvis.castShadow = true;
    this.bodyPivot.add(pelvis);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.44, 10), silverArmor);
    torso.position.y = 0.30;
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    // Chest reactor emblem
    const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), this.accentMat);
    coreGem.position.set(0, 0.36, -0.17);
    this.bodyPivot.add(coreGem);

    // Layered white-silver tattered battle skirt (dynamic rear silhouette)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, i % 2 === 0 ? 0.54 : 0.42, 0.025),
        i % 2 === 0 ? whiteSilk : silverArmor
      );
      panel.position.set(Math.sin(a) * 0.19, -0.16, Math.cos(a) * 0.19);
      panel.rotation.y = a;
      panel.rotation.x = Math.cos(a) * -0.24;
      panel.rotation.z = Math.sin(a) * 0.22;
      panel.castShadow = true;
      this.bodyPivot.add(panel);
    }

    // Neck & head
    this.headGroup.position.set(0, 0.62, 0);
    this.bodyPivot.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 8), skinMat);
    neck.position.y = -0.05;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), skinMat);
    head.position.y = 0.08;
    head.castShadow = true;
    this.headGroup.add(head);

    // Sleek cyber visor ribbon
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.156, 0.045, 14, 1, true, Math.PI * 0.68, Math.PI * 0.64), this.accentMat);
    visor.position.y = 0.09;
    this.headGroup.add(visor);

    // Spiky metallic crystal tiara crown (signature element)
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.21, 0.01);
    const spikeConfigs: [number, number, number, number][] = [
      [0, 0.08, -0.06, 0],
      [-0.08, 0.06, -0.03, 0.38],
      [0.08, 0.06, -0.03, -0.38],
      [-0.13, 0.03, 0.02, 0.65],
      [0.13, 0.03, 0.02, -0.65],
    ];
    for (const [sx, sy, sz, rz] of spikeConfigs) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.15, 4), silverArmor);
      spike.position.set(sx, sy, sz);
      spike.rotation.z = rz;
      spike.rotation.x = -0.25;
      crownGroup.add(spike);
    }
    this.headGroup.add(crownGroup);

    // Multi-strand flowing silver-white hair (long twin-draping locks)
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairCap.position.set(0, 0.09, 0.02);
    hairCap.rotation.x = 0.22;
    this.headGroup.add(hairCap);

    for (let i = 0; i < 9; i++) {
      const t = (i / 8) - 0.5;
      const len = 0.72 - Math.abs(t) * 0.34;
      const strand = new THREE.Mesh(new THREE.ConeGeometry(0.042, len, 5), hairMat);
      strand.geometry.translate(0, -len * 0.5, 0);
      strand.position.set(t * 0.24, 0.12, 0.10 + (1 - Math.abs(t)) * 0.04);
      strand.rotation.x = 0.18;
      strand.rotation.z = t * 0.14;
      strand.castShadow = true;
      this.headGroup.add(strand);
      this.hairStrands.push(strand);
    }

    // Left arm (slender armored sleeve + spinning jade rune seal)
    this.armL.position.set(-0.24, 0.48, 0);
    this.bodyPivot.add(this.armL);
    const armLUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.32, 8), whiteSilk);
    armLUpper.position.y = -0.15;
    const armLLower = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.28, 8), silverArmor);
    armLLower.position.y = -0.41;
    this.wristSeal = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 20), this.accentMat);
    this.wristSeal.position.y = -0.54;
    this.wristSeal.rotation.x = Math.PI * 0.5;
    this.armL.add(armLUpper, armLLower, this.wristSeal);

    // Right arm (oversized dark-titanium mechanical gauntlet + energy blade)
    this.armR.position.set(0.25, 0.48, 0);
    this.bodyPivot.add(this.armR);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.22), silverArmor);
    pauldron.rotation.z = -0.22;
    const armRUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.26, 8), titaniumDark);
    armRUpper.position.y = -0.14;
    const gauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.16), titaniumDark);
    gauntlet.position.y = -0.40;
    gauntlet.castShadow = true;
    const gauntletVein = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.17), this.accentMat);
    gauntletVein.position.y = -0.40;
    this.saberBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.95, 0.07), this.accentMat);
    this.saberBlade.position.set(0, -0.55, -0.48);
    this.saberBlade.rotation.x = Math.PI * 0.46;
    this.armR.add(pauldron, armRUpper, gauntlet, gauntletVein, this.saberBlade);

    // Articulated cyber legs
    this.buildLeg(this.legL, -0.11, skinMat, titaniumDark, silverArmor);
    this.buildLeg(this.legR, 0.11, skinMat, titaniumDark, silverArmor);

    // Floating cyber wing thrusters + rotating orbital halo on back
    this.buildWing(this.wingL, -1, silverArmor, titaniumDark);
    this.buildWing(this.wingR, 1, silverArmor, titaniumDark);
    this.bodyPivot.add(this.wingL, this.wingR);

    this.haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.014, 8, 36), this.accentMat);
    this.haloRing.position.set(0, 0.44, 0.26);
    this.bodyPivot.add(this.haloRing);

    // Hexagonal energy barrier aura when shielding
    this.shieldAura = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.18, 1),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        wireframe: true,
        transparent: true,
        opacity: 0.48,
      })
    );
    this.shieldAura.position.y = 0.25;
    this.shieldAura.visible = false;
    this.bodyPivot.add(this.shieldAura);

    scene.add(this.root);
  }

  private buildLeg(
    group: THREE.Group,
    x: number,
    skinMat: THREE.Material,
    darkMat: THREE.Material,
    silverMat: THREE.Material
  ): void {
    group.position.set(x, -0.06, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.40, 8), skinMat);
    thigh.position.y = -0.20;
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.070, 0.05, 8), darkMat);
    strap.position.y = -0.18;
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.13), silverMat);
    knee.position.set(0, -0.42, -0.01);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.044, 0.44, 8), darkMat);
    shin.position.y = -0.64;
    shin.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.22), silverMat);
    boot.position.set(0, -0.84, -0.04);
    group.add(thigh, strap, knee, shin, boot);
    this.bodyPivot.add(group);
  }

  private buildWing(
    group: THREE.Group,
    side: -1 | 1,
    silverMat: THREE.Material,
    darkMat: THREE.Material
  ): void {
    group.position.set(side * 0.22, 0.46, 0.22);
    for (let i = 0; i < 3; i++) {
      const feather = new THREE.Mesh(new THREE.BoxGeometry(0.58 - i * 0.1, 0.08, 0.025), i === 0 ? silverMat : darkMat);
      feather.position.set(side * (0.34 + i * 0.04), 0.18 - i * 0.16, 0.04 * i);
      feather.rotation.z = side * (0.42 - i * 0.22);
      feather.rotation.y = side * -0.28;
      feather.castShadow = true;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.54 - i * 0.1, 0.018, 0.03), this.accentMat);
      edge.position.copy(feather.position);
      edge.position.y -= 0.04;
      edge.rotation.copy(feather.rotation);
      group.add(feather, edge);
    }
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  triggerCast(): void {
    this.castTimer = 0.38;
  }

  update(
    dt: number,
    elapsed: number,
    playerFeetPos: THREE.Vector3,
    yaw: number,
    moveSpeed: number,
    grounded: boolean,
    isCasting: boolean,
    isShielding: boolean,
    accentHex: string
  ): void {
    this.root.position.copy(playerFeetPos);
    this.root.rotation.y = yaw;

    this.accentMat.color.set(accentHex);
    this.accentMat.emissive.set(accentHex);

    if (isCasting) this.castTimer = Math.max(this.castTimer, 0.15);
    else this.castTimer = Math.max(0, this.castTimer - dt);

    const runFactor = THREE.MathUtils.clamp(moveSpeed / 12, 0, 1);
    const stride = elapsed * 10.5;
    const legSwing = Math.sin(stride) * 0.62 * runFactor;

    this.legL.rotation.x = grounded ? legSwing : -0.35;
    this.legR.rotation.x = grounded ? -legSwing : 0.25;
    this.bodyPivot.position.y = 0.92 + (grounded ? Math.abs(Math.sin(stride)) * 0.06 * runFactor + Math.sin(elapsed * 2.5) * 0.02 : 0.08);
    this.bodyPivot.rotation.x = runFactor * -0.18;

    // Casting raises gauntleted right arm & spins left holographic seal
    const castRaise = Math.min(1, this.castTimer * 4);
    this.armL.rotation.x = -legSwing * 0.65 - castRaise * 0.95;
    this.armL.rotation.z = -0.14 - castRaise * 0.35;
    this.armR.rotation.x = legSwing * 0.55 - castRaise * 1.15;
    this.armR.rotation.z = 0.12 + castRaise * 0.25;
    this.wristSeal.rotation.y = elapsed * (isCasting ? 7.5 : 1.8);
    this.wristSeal.scale.setScalar(isCasting ? 1.55 : 0.85);

    // Silver hair & cyber wings flutter dynamically with movement speed
    for (let i = 0; i < this.hairStrands.length; i++) {
      const s = this.hairStrands[i];
      s.rotation.x = 0.18 + runFactor * 0.42 + Math.sin(elapsed * 3.8 + i * 0.55) * (0.06 + runFactor * 0.10);
    }
    const wingBeat = Math.sin(elapsed * (3.2 + runFactor * 4)) * 0.12;
    this.wingL.rotation.y = -0.24 - wingBeat - runFactor * 0.18;
    this.wingR.rotation.y = 0.24 + wingBeat + runFactor * 0.18;
    this.haloRing.rotation.z = elapsed * 1.4;
    this.saberBlade.visible = true;

    this.shieldAura.visible = isShielding;
    if (isShielding) {
      this.shieldAura.rotation.y = elapsed * 2.2;
      this.shieldAura.rotation.x = elapsed * 1.1;
    }
  }
}
