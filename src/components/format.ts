import type { HTMLAttributes, KeyboardEvent } from 'react';
import type { Empire } from '../types/galaxy';

/** A number of people given in billions, such as 640M, 7.2B, or 9.38T. */
export const formatPeople = (billions: number): string =>
  billions >= 1000
    ? `${(billions / 1000).toFixed(2)}T`
    : billions >= 10
    ? `${Math.round(billions)}B`
    : billions >= 1 || billions <= 0
    ? `${Number(billions.toFixed(1))}B`
    : `${Math.max(1, Math.round(billions * 1000))}M`;

export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** A nation in a list of choices. Its status "Fallen" means stagnant; one with no systems left is "Extinct". */
export const nationOption = (e: Empire): string => `${e.name}${{ Active: '', Fallen: ' (stagnant)', Extinct: ' (fallen)' }[e.status]}`;

/** What a nation holds in a system, such as "2 worlds, 1 station". */
export const holdingText = (worlds: number, stations: number): string =>
  [worlds > 0 && count(worlds, 'world'), stations > 0 && count(stations, 'station')].filter(Boolean).join(', ') || 'claim only';

/** Lets a clickable row that holds other markup be reached and pressed from the keyboard. */
export const pressable: HTMLAttributes<HTMLDivElement> = {
  role: 'button',
  tabIndex: 0,
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    e.currentTarget.click();
  },
};
