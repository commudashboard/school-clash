import type { RelayResult } from './relay';
import type { PlayerState } from './types';

export const lights = ['#ff2244', '#27dfff', '#ffad39', '#a579ff', '#32f5b1'] as const;
export interface Membership {
  club: string;
  wins: number;
  best: number;
  lastWin?: number;
  light?: string;
  lightAt?: number;
}
export interface Listing { id: number; seller: string; item: string; price: number }
export interface Plaza {
  self: Membership;
  online: { name: string; club: string; wins: number }[];
  clubs: { name: string; count: number }[];
  leaders: { name: string; wins: number; best: number }[];
  messages: { name: string; body: string }[];
  ready: string[];
  listing?: number;
  market: Listing[];
  result?: RelayResult;
  light: string;
  canChooseLight: boolean;
}

export type CommunityAction =
  | { action: 'ready' | 'leaveClub' | 'withdraw' }
  | { action: 'club' | 'speak' | 'color'; value: string }
  | { action: 'offer'; item: string; price: number }
  | { action: 'buy'; id: number };

export function canOffer(p: PlayerState, id: string): boolean {
  return /^(top_|bottom_|back_|shoes_)/.test(id) && id !== 'top_relay_champ'
    && !Object.values(p.equipment).includes(id) && p.inventory.some(i => i.itemId === id && i.qty === 1);
}
