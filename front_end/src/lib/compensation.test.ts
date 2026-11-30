import { describe, expect, it } from 'vitest';
import { compensateCables, compensatedSiloColor, compensateSensors } from './compensation';

// Same cases as the original site's temporarySensorCompensation.test.ts
describe('temporary cable sensor compensation', () => {
  it('uses the average of the nearest working sensors for internal gaps', () => {
    expect(compensateSensors([30, -127, 32]).sensors).toEqual([30, 31, 32]);
    expect(compensateSensors([30, -127, 85, 36]).sensors).toEqual([30, 33, 33, 36]);
  });
  it('copies the nearest working reading at either end', () => {
    expect(compensateSensors([0, 25, 26, -127, -127]).sensors).toEqual([25, 25, 26, 26, 26]);
  });
  it('leaves a fully disconnected cable disconnected', () => {
    expect(compensateSensors([-127, -127]).sensors).toEqual([-127, -127]);
  });
  it('recognizes gray sensors and never changes working readings', () => {
    const result = compensateSensors([30, 12, 37], ['#46d446', '#9ca3af', '#c7c150']);
    expect(result.sensors).toEqual([30, 33.5, 37]);
    expect(result.estimated).toEqual([false, true, false]);
    expect(result.sensorColors[1]).toBe('#46d446');
  });
  it('colors estimated readings like their neighbours', () => {
    expect(compensateSensors([36, -127, 38], ['#c7c150', '#8c9494', '#c7c150']).sensorColors[1]).toBe('#c7c150');
    expect(compensateSensors([41, -127], ['#d14141', '#8c9494']).sensorColors[1]).toBe('#d14141');
    expect(compensateSensors([30, -127, 44], ['#46d446', '#8c9494', '#d14141']).sensorColors[1]).toBe('#c7c150');
  });
});

describe('temporary two-cable compensation', () => {
  const gray = Array(8).fill('#8c9494');
  const dead = Array(8).fill(-127);
  const working = [20, 21, 22, 23, 24, 25, 26, 36];
  const workingColors = [...Array(7).fill('#46d446'), '#c7c150'];

  it('shows the working cable readings on the disconnected cable', () => {
    const [c0, c1] = compensateCables([
      { levels: dead, colors: gray },
      { levels: working, colors: workingColors },
    ]);
    expect(c0.sensors).toEqual(working);
    expect(c0.sensorColors).toEqual(workingColors);
    expect(c0.estimated.every(Boolean)).toBe(true);
    expect(c1.sensors).toEqual(working);
    expect(c1.estimated.some(Boolean)).toBe(false);
  });
  it('keeps both cables disconnected when both are down', () => {
    const cables = compensateCables([
      { levels: dead, colors: gray },
      { levels: dead, colors: gray },
    ]);
    expect(cables.map(c => c.sensors)).toEqual([dead, dead]);
  });
  it('replaces the gray silo color only when a sensor works', () => {
    expect(compensatedSiloColor(working, workingColors, '#8c9494')).toBe('#c7c150');
    expect(compensatedSiloColor(dead, gray, '#8c9494')).toBe('#8c9494');
    expect(compensatedSiloColor(working, workingColors, '#46d446')).toBe('#46d446');
  });
});
