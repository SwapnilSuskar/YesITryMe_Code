import { create } from 'zustand';

interface NetworkStateInput {
  isConnected: boolean;
  isInternetReachable: boolean | null;
}

interface NetworkState extends NetworkStateInput {
  isOffline: boolean;
  setNetworkState: (state: NetworkStateInput) => void;
}

export const useNetworkStore = create<NetworkState>((set) => ({
  isConnected: true,
  isInternetReachable: null,
  isOffline: false,
  setNetworkState: ({ isConnected, isInternetReachable }) =>
    set({
      isConnected,
      isInternetReachable,
      isOffline: !isConnected || isInternetReachable === false,
    }),
}));
