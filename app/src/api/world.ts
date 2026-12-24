import {createContext, useContext} from 'react';
import type {Resource} from './hooks';
import type {World} from './types';

export const WorldContext = createContext<Resource<World> | null>(null);
export function useWorld() {
  const value = useContext(WorldContext);
  if (!value) throw new Error('No world in context.');
  return value;
}
