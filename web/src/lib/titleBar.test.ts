import { expect, test } from 'vitest';
import { roomToButtons } from './titleBar';

const mac = { x: 80, width: 1300, height: 33 };
const windows = { x: 0, width: 1250, height: 33 };
const profile = { top: 6, left: 88, right: 220 };

test('keeps clear of window buttons on the left', () => {
  expect(roomToButtons(mac, profile, 'left')).toBe(8);
});

test('keeps clear of window buttons on the right', () => {
  expect(roomToButtons(windows, { top: 6, left: 1120, right: 1240 }, 'right')).toBe(10);
});

test('has nothing to avoid without window buttons on that side, below them, or in a browser', () => {
  expect(roomToButtons(windows, profile, 'left')).toBe(Infinity);
  expect(roomToButtons(mac, { ...profile, top: 40 }, 'left')).toBe(Infinity);
  expect(roomToButtons(null, profile, 'left')).toBe(Infinity);
});
