import * as THREE from 'three';
import {
  createAnimeFaceTexture,
  createMechaArmorTextures,
  createSilkLaceTexture,
} from '../assets/proceduralTextures';
import {
  buildAnimeHeadGeometry,
  buildArmorCorsetGeometry,
  buildGauntletShellGeometry,
  buildHairStrandGeometry,
  buildLimbLathe,
  buildPleatedSkirtGeometry,
  buildTiaraBladeGeometry,
  buildTorsoGeometry,
  buildWingFoilGeometry,
} from './maidenGeometry';

export class MechaMaiden {
  readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly hairLagGroup = new THREE.Group();
  private readonly hairStrands: THREE.Mesh[] = [];
  private readonly ribbons: THREE.Mesh[] = [];
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly wingL = new THREE.Group();
  private readonly wingR = new THREE.Group();
  private readonly haloOuter: THREE.Mesh;
  private readonly haloInner: THREE.Mesh;
  private readonly saberBlade: THREE.Mesh;
  private readonly wristSeal: THREE.Mesh;
  private readonly shieldAura: THREE.Mesh;
  private readonly accentMat: THREE.MeshStandardMaterial;
  private readonly armorMat: THREE.MeshStandardMaterial;

  private castTimer = 0;
  private prevYaw = 0;
  private hairLagYaw = 0;
  private hairLagVel = 0;

  private isRival = false;

  constructor(scene: THREE.Scene, theme: 'player' | 'rival' = 'player') {
    this.isRival = theme === 'rival';
    const baseHex = this.isRival ? '#fb7185' : '#2ee59d';
    const texArmor = createMechaArmorTextures(baseHex, this.isRival ? 'RV' : 'QM');
    const faceTex = createAnimeFaceTexture();
    const laceTex = createSilkLaceTexture();

    this.armorMat = new THREE.MeshStandardMaterial({
      color: this.isRival ? 0x2c121b : 0x172236, // High-contrast Midnight Indigo / Obsidian Crimson
      map: texArmor.map,
      bumpMap: texArmor.bumpMap,
      bumpScale: 0.015,
      emissive: this.isRival ? 0xf43f5e : 0x10b981,
      emissiveMap: texArmor.emissiveMap,
      emissiveIntensity: 0.52,
      metalness: 0.78,
      roughness: 0.28,
    });
    const darkTitanium = new THREE.MeshStandardMaterial({
      color: 0x121926,
      bumpMap: texArmor.bumpMap,
      bumpScale: 0.012,
      metalness: 0.88,
      roughness: 0.26,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: this.isRival ? 0xf59e0b : 0xd9a426,
      metalness: 0.90,
      roughness: 0.22,
    });
    const silkSkirtMat = new THREE.MeshStandardMaterial({
      map: laceTex,
      color: this.isRival ? 0xffe4e6 : 0xf1f5f9,
      metalness: 0.12,
      roughness: 0.44,
      side: THREE.DoubleSide,
    });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7ded0, roughness: 0.62, metalness: 0.02 });
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.58, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({
      color: this.isRival ? 0x1f1422 : 0xd5e1f2,
      metalness: 0.26,
      roughness: 0.34,
    });
    const underHairMat = new THREE.MeshStandardMaterial({
      color: this.isRival ? 0x9f1239 : 0x22304c, // Rich under-hair depth
      metalness: 0.22,
      roughness: 0.42,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: this.isRival ? 0xfda4af : 0x5eead4,
      emissive: this.isRival ? 0xf43f5e : 0x2ee59d,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.88,
      metalness: 0.32,
      roughness: 0.20,
    });

    this.bodyPivot.position.y = 0.94;
    this.root.add(this.bodyPivot);

    // Sculpted torso + Indigo armored corset + Antique-Gold waist obi + Porcelain pleated skirt + Haori tails
    const torsoMesh = new THREE.Mesh(buildTorsoGeometry(), skinMat);
    torsoMesh.castShadow = true;
    const corsetMesh = new THREE.Mesh(buildArmorCorsetGeometry(), this.armorMat);
    corsetMesh.position.y = 0.08;
    corsetMesh.castShadow = true;
    const obiRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 8, 24), goldTrimMat);
    obiRing.rotation.x = Math.PI * 0.5;
    obiRing.position.y = 0.09;
    obiRing.scale.set(1.08, 0.82, 1.0);
    const collarGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), this.accentMat);
    collarGem.position.set(0, 0.36, -0.11);
    const skirtMesh = new THREE.Mesh(buildPleatedSkirtGeometry(), silkSkirtMat);
    skirtMesh.position.y = -0.14;
    skirtMesh.castShadow = true;
    const backTailL = new THREE.Mesh(buildWingFoilGeometry(0.42, 0.12), this.armorMat);
    backTailL.position.set(-0.11, -0.02, 0.14);
    backTailL.rotation.set(0.32, 0.2, 1.72);
    const backTailR = new THREE.Mesh(buildWingFoilGeometry(0.42, 0.12), this.armorMat);
    backTailR.position.set(0.11, -0.02, 0.14);
    backTailR.rotation.set(0.32, -0.2, -1.72);
    this.bodyPivot.add(torsoMesh, corsetMesh, obiRing, collarGem, skirtMesh, backTailL, backTailR);

    // Trailing Antique-Gold & Silk waist ribbons (secondary inertia)
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(
        buildHairStrandGeometry(
          [
            new THREE.Vector3(side * 0.12, 0.04, 0.12),
            new THREE.Vector3(side * 0.22, -0.25, 0.26),
            new THREE.Vector3(side * 0.28, -0.62, 0.42),
          ],
          0.028,
          0.007
        ),
        side > 0 ? this.armorMat : goldTrimMat
      );
      rib.castShadow = true;
      this.ribbons.push(rib);
      this.hairLagGroup.add(rib);
    }
    this.hairLagGroup.position.set(0, 0.04, 0);
    this.bodyPivot.add(this.hairLagGroup);

    // Neck & sculpted anime head + tiara crown + S-curved silver hair strands
    this.headGroup.position.set(0, 0.56, 0);
    this.bodyPivot.add(this.headGroup);

    const neck = new THREE.Mesh(
      buildLimbLathe([[0.042, -0.08], [0.038, 0.02], [0.046, 0.06]], 12),
      skinMat
    );
    const headMesh = new THREE.Mesh(buildAnimeHeadGeometry(), faceMat);
    headMesh.position.y = 0.09;
    headMesh.castShadow = true;
    this.headGroup.add(neck, headMesh);

    // Twin Gold-Jade Cyber Fox-Ear Vanes + Crown Tiara Diadem
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(buildTiaraBladeGeometry(0.145, 0.052), goldTrimMat);
      ear.position.set(side * 0.105, 0.24, 0.02);
      ear.rotation.z = side * -0.45;
      ear.rotation.x = 0.18;
      this.headGroup.add(ear);
    }
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.22, -0.02);
    for (const [x, y, z, rz, h, w] of [
      [0, 0.02, -0.09, 0, 0.14, 0.048],
      [-0.07, 0.01, -0.06, 0.42, 0.11, 0.038],
      [0.07, 0.01, -0.06, -0.42, 0.11, 0.038],
    ]) {
      const blade = new THREE.Mesh(buildTiaraBladeGeometry(h, w), goldTrimMat);
      blade.position.set(x, y, z);
      blade.rotation.z = rz;
      blade.rotation.x = -0.22;
      crownGroup.add(blade);
    }
    this.headGroup.add(crownGroup);

    // Flowing silver hair cap + front cheek bangs + 10 sweeping rear twin-tail strands
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.156, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCap.position.set(0, 0.10, 0.015);
    hairCap.rotation.x = 0.26;
    this.headGroup.add(hairCap);

    for (const side of [-1, 1]) {
      const bang = new THREE.Mesh(
        buildHairStrandGeometry(
          [
            new THREE.Vector3(side * 0.08, 0.16, -0.06),
            new THREE.Vector3(side * 0.13, 0.04, -0.10),
            new THREE.Vector3(side * 0.11, -0.10, -0.07),
          ],
          0.024,
          0.004
        ),
        hairMat
      );
      this.headGroup.add(bang);
    }

    for (let i = 0; i < 12; i++) {
      const t = i / 11 - 0.5;
      const len = 0.78 - Math.abs(t) * 0.22;
      const strand = new THREE.Mesh(
        buildHairStrandGeometry(
          [
            new THREE.Vector3(t * 0.18, 0.12, 0.09),
            new THREE.Vector3(t * 0.28, 0.12 - len * 0.45, 0.19 + (1 - Math.abs(t)) * 0.05),
            new THREE.Vector3(t * 0.34, 0.12 - len, 0.25 + (i % 2) * 0.05),
          ],
          0.035,
          0.005
        ),
        i % 3 === 1 ? underHairMat : hairMat
      );
      strand.castShadow = true;
      this.headGroup.add(strand);
      this.hairStrands.push(strand);
    }

    // Left arm (slender sleeve + spinning double rune seal)
    this.armL.position.set(-0.20, 0.43, 0);
    const armLLathe = buildLimbLathe([
      [0.044, 0], [0.040, -0.16], [0.036, -0.26], [0.038, -0.40], [0.026, -0.52],
    ]);
    const armLMesh = new THREE.Mesh(armLLathe, this.armorMat);
    armLMesh.castShadow = true;
    this.wristSeal = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.01, 6, 24), this.accentMat);
    this.wristSeal.position.y = -0.52;
    this.wristSeal.rotation.x = Math.PI * 0.5;
    this.armL.add(armLMesh, this.wristSeal);
    this.bodyPivot.add(this.armL);

    // Right arm (sculpted dark-titanium gauntlet shell + cyber energy blade)
    this.armR.position.set(0.21, 0.43, 0);
    const pauldronR = new THREE.Mesh(buildWingFoilGeometry(0.18, 0.11), this.armorMat);
    pauldronR.rotation.z = -0.35;
    pauldronR.position.set(-0.02, 0.04, 0);
    const armRUpper = new THREE.Mesh(buildLimbLathe([[0.048, 0], [0.042, -0.22]]), darkTitanium);
    const gauntletR = new THREE.Mesh(buildGauntletShellGeometry(), darkTitanium);
    gauntletR.position.y = -0.20;
    gauntletR.castShadow = true;
    const gauntletVein = new THREE.Mesh(buildTiaraBladeGeometry(0.24, 0.026), this.accentMat);
    gauntletVein.position.set(0, -0.50, 0.068);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.05), goldTrimMat);
    hilt.position.set(0, -0.50, -0.02);
    this.saberBlade = new THREE.Mesh(buildWingFoilGeometry(0.92, 0.052), this.accentMat);
    this.saberBlade.position.set(0, -0.52, -0.04);
    this.saberBlade.rotation.y = Math.PI * 0.5;
    this.armR.add(pauldronR, armRUpper, gauntletR, gauntletVein, hilt, this.saberBlade);
    this.bodyPivot.add(this.armR);

    // Sculpted legs + cyber heeled boots
    this.buildLeg(this.legL, -0.10, skinMat, darkTitanium);
    this.buildLeg(this.legR, 0.10, skinMat, darkTitanium);

    // Sculpted cyber wing thrusters + counter-rotating orbital halo
    this.buildWing(this.wingL, -1);
    this.buildWing(this.wingR, 1);
    this.bodyPivot.add(this.wingL, this.wingR);

    this.haloOuter = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 8, 36), this.accentMat);
    this.haloOuter.position.set(0, 0.36, 0.24);
    this.haloInner = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.008, 6, 28), this.armorMat);
    this.haloInner.position.set(0, 0.36, 0.24);
    this.bodyPivot.add(this.haloOuter, this.haloInner);

    this.shieldAura = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.18, 1),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true, transparent: true, opacity: 0.45 })
    );
    this.shieldAura.position.y = 0.25;
    this.shieldAura.visible = false;
    this.bodyPivot.add(this.shieldAura);

    scene.add(this.root);
  }

  private buildLeg(group: THREE.Group, x: number, skinMat: THREE.Material, darkMat: THREE.Material): void {
    group.position.set(x, -0.05, 0);
    const thigh = new THREE.Mesh(
      buildLimbLathe([[0.068, 0], [0.064, -0.18], [0.052, -0.40]]),
      skinMat
    );
    const garter = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.010, 6, 16), darkMat);
    garter.rotation.x = Math.PI * 0.5;
    garter.position.y = -0.18;
    const shin = new THREE.Mesh(
      buildLimbLathe([[0.056, -0.40], [0.060, -0.56], [0.042, -0.84]]),
      darkMat
    );
    shin.castShadow = true;
    const bootTip = new THREE.Mesh(buildWingFoilGeometry(0.20, 0.055), this.armorMat);
    bootTip.position.set(0, -0.85, -0.02);
    bootTip.rotation.y = Math.PI * 0.5;
    group.add(thigh, garter, shin, bootTip);
    this.bodyPivot.add(group);
  }

  private buildWing(group: THREE.Group, side: -1 | 1): void {
    group.position.set(side * 0.16, 0.38, 0.18);
    for (let i = 0; i < 4; i++) {
      const feather = new THREE.Mesh(buildWingFoilGeometry(0.68 - i * 0.11, 0.085), this.armorMat);
      feather.scale.x = side;
      feather.position.set(side * 0.04, 0.12 - i * 0.11, i * 0.025);
      feather.rotation.z = side * (0.38 - i * 0.22);
      feather.rotation.y = side * -0.26;
      feather.castShadow = true;
      group.add(feather);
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
    accentHex: string,
    isFlying = false,
    flightBank = 0
  ): void {
    this.root.position.copy(playerFeetPos);
    this.root.rotation.set(0, yaw, flightBank, 'YXZ');

    this.accentMat.color.set(this.isRival ? '#fb7185' : accentHex);
    this.accentMat.emissive.set(this.isRival ? '#f43f5e' : accentHex);
    this.armorMat.emissive.set(this.isRival ? '#f43f5e' : accentHex);

    if (isCasting) this.castTimer = Math.max(this.castTimer, 0.15);
    else this.castTimer = Math.max(0, this.castTimer - dt);

    const runFactor = THREE.MathUtils.clamp(moveSpeed / (isFlying ? 24 : 12), 0, 1);
    const stride = elapsed * 10.5;
    const legSwing = Math.sin(stride) * 0.62 * runFactor;

    if (isFlying) {
      // Xianxia sword-surfing stance: diagonal balance + bent knees + "负手御剑"
      this.legL.rotation.x = -0.22;
      this.legR.rotation.x = 0.24;
      this.bodyPivot.position.y = 1.08 + Math.sin(elapsed * 2.8) * 0.04;
      this.bodyPivot.rotation.set(-0.14 - runFactor * 0.18, 0.32, 0);
    } else {
      this.legL.rotation.x = grounded ? legSwing : -0.35;
      this.legR.rotation.x = grounded ? -legSwing : 0.25;
      this.bodyPivot.position.y =
        0.94 + (grounded ? Math.abs(Math.sin(stride)) * 0.055 * runFactor + Math.sin(elapsed * 2.5) * 0.018 : 0.08);
      this.bodyPivot.rotation.set(runFactor * -0.16, 0, 0);
    }

    const castRaise = Math.min(1, this.castTimer * 4);
    this.armL.rotation.x = isFlying && castRaise < 0.05 ? 0.55 : -legSwing * 0.6 - castRaise * 0.9;
    this.armL.rotation.z = isFlying && castRaise < 0.05 ? -0.32 : -0.12 - castRaise * 0.32;
    this.armR.rotation.x = isFlying && castRaise < 0.05 ? -0.25 : legSwing * 0.5 - castRaise * 1.1;
    this.armR.rotation.z = 0.10 + castRaise * 0.24;
    this.wristSeal.rotation.y = elapsed * (isCasting ? 7.5 : 1.8);
    this.wristSeal.scale.setScalar(isCasting ? 1.55 : 0.85);

    // Secondary hair & ribbon lag inertia ("身体先定、衣发后停") + horizontal wind streaming in flight
    const dYaw = yaw - this.prevYaw;
    this.prevYaw = yaw;
    this.hairLagVel += (-dYaw * 6.5 - this.hairLagYaw * 24 - this.hairLagVel * 5.2) * dt;
    this.hairLagYaw = THREE.MathUtils.clamp(this.hairLagYaw + this.hairLagVel * dt, -0.55, 0.55);

    const windStream = isFlying ? 0.45 + runFactor * 0.45 : runFactor * 0.35;
    this.hairLagGroup.rotation.y = this.hairLagYaw;
    this.hairLagGroup.rotation.x = windStream + Math.sin(elapsed * 3.1) * 0.06;
    for (let i = 0; i < this.hairStrands.length; i++) {
      const s = this.hairStrands[i];
      s.rotation.x = windStream + Math.sin(elapsed * (isFlying ? 6.0 : 3.8) + i * 0.55) * (0.06 + runFactor * 0.11);
      s.rotation.y = this.hairLagYaw * 0.7;
    }

    const wingBeat = Math.sin(elapsed * (3.2 + runFactor * 4)) * 0.12;
    const guardFold = isShielding ? 0.35 : isFlying ? -0.22 : 0;
    this.wingL.rotation.y = -0.22 - wingBeat - runFactor * 0.16 + guardFold;
    this.wingR.rotation.y = 0.22 + wingBeat + runFactor * 0.16 - guardFold;
    this.haloOuter.rotation.z = elapsed * (isShielding ? 3.0 : 1.4);
    this.haloInner.rotation.z = -elapsed * 2.1;
    this.shieldAura.visible = false;
  }
}
