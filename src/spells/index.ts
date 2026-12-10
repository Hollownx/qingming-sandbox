import type * as THREE from 'three';
import type { SpellKey } from '../types';
import type { Spell } from './spell';
import { FireSpell, FrostSpell, SmiteSpell, GatherSpell, GazeSpell } from './elemental';
import { TimeSpell } from './time';
import { SingularitySpell, TornadoSpell, ExplosionSpell, ZenithSpell, DoomSpell, DomainSpell } from './eclipse';
import { WindSpell, GrowthSpell } from './weather';
import { CleaveSpell } from './cleave';
import { ConstellationSpell } from './constellation';
import { VermilionSpell } from './vermilion';
import { EarthSpell } from './earth';
import { WardSpell } from './ward';

/** Every spell the game ships, keyed the way the registry keys them. */
export function createSpells(scene: THREE.Scene): Record<SpellKey, Spell> {
  return {
    fire: new FireSpell(scene),
    frost: new FrostSpell(),
    wind: new WindSpell(scene),
    growth: new GrowthSpell(scene),
    explosion: new ExplosionSpell(scene),
    singularity: new SingularitySpell(scene),
    tornado: new TornadoSpell(scene),
    time: new TimeSpell(scene),
    cleave: new CleaveSpell(scene),
    gather: new GatherSpell(scene),
    zenith: new ZenithSpell(scene),
    doom: new DoomSpell(scene),
    domain: new DomainSpell(scene),
    gaze: new GazeSpell(scene),
    smite: new SmiteSpell(scene),
    constellation: new ConstellationSpell(scene),
    vermilion: new VermilionSpell(scene),
    earth: new EarthSpell(scene),
    ward: new WardSpell(scene),
  };
}
