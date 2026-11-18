import { createFixedMaze } from './fixedMaze';
import type { MazeDefinition } from '../types/maze';

// Keep the Phase 2 fixture unchanged; this variant exercises corner reflection.
export function createMirrorMaze(): MazeDefinition {
  return {
    ...createFixedMaze(),
    challengeId: 'prototype:imprint-v1',
    mirrorCells: { 'C:3:0': '\\', 'C:1:2': '/' },
  };
}
