import * as THREE from 'three';
import type { BossId } from '../types';

export interface FeelEventMap {
  hit: { pos: THREE.Vector3; dmg: number; heavy: boolean; color: string };
  'posture:break': { bossId: BossId; pos: THREE.Vector3 };
  opening: { duration: number; reason: string };
  thermal: { pos: THREE.Vector3 };
  deflect: { pos: THREE.Vector3 };
  counter: { pos: THREE.Vector3 };
  sunCut: { pos: THREE.Vector3; count: number };
  verdictBroken: { pos: THREE.Vector3 };
  wheelJam: { pos: THREE.Vector3 };
  'hud:hush': { s: number };
  cry: { id: string; text: string; color: string };
  'boss:card': { bossId: BossId; name: string; epithet: string; line: string };
  'boss:say': { text: string; color?: string };
  'boss:fallen': { text: string; victory: boolean };
  peril: { pos: THREE.Vector3; eta: number } | null;
}

type Listener<T> = (payload: T) => void;

class FeelEventBus {
  private listeners = new Map<keyof FeelEventMap, Set<Listener<never>>>();

  on<K extends keyof FeelEventMap>(event: K, fn: Listener<FeelEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => this.off(event, fn);
  }

  off<K extends keyof FeelEventMap>(event: K, fn: Listener<FeelEventMap[K]>): void {
    this.listeners.get(event)?.delete(fn as Listener<never>);
  }

  emit<K extends keyof FeelEventMap>(event: K, payload: FeelEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<FeelEventMap[K]>)(payload);
    }
  }
}

export const feelBus = new FeelEventBus();
