import React, { useEffect } from 'react';
import { signalStartup, useScreenMounted } from '../ui/LoadingBar';
import { SettingsScreen } from '../features/settings/SettingsScreen';

export default function SettingsRoute() {
  useScreenMounted();
  useEffect(() => signalStartup('ready'), []);
  return <SettingsScreen />;
}
