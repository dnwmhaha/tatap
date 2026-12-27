import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { useStore } from 'zustand';

import { createDataStore, DATA_KEY } from './data-store';

export const dataStore = createDataStore(AsyncStorage);

// Each browser tab holds its own copy, and saving writes all of it. Picking up other
// tabs' changes keeps an older tab from overwriting them.
if (Platform.OS === 'web') {
  window.addEventListener('storage', (event) => {
    if (event.key === DATA_KEY) void dataStore.getState().load();
  });
}

export const useData = () => useStore(dataStore, (state) => state.data);
export const useDataStatus = () => useStore(dataStore, (state) => state.status);
export const useDataProblem = () => useStore(dataStore, (state) => state.problem);
export const updateData = dataStore.getState().update;
