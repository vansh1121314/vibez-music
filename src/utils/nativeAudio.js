import { Capacitor, registerPlugin } from '@capacitor/core';

export const isAndroidNative = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export const VibeZNative = registerPlugin('VibeZNative');
