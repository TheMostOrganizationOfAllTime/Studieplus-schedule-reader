import { registerRootComponent } from 'expo';
import { AppRegistry, Platform } from 'react-native';

import App from './App';
import { ScheduleCheck } from './src/components/ScheduleCheck';
import { withBackgroundLogin } from './src/lib/backgroundLogin';
import { backgroundCheck } from './src/lib/sync';

// Started by the native side in modules/alarm-engine: ScheduleCheckService on Android, BackgroundChecks on iOS.
// iOS has no tasks without a component.
if (Platform.OS === 'ios') {
  AppRegistry.registerComponent('ScheduleCheck', () => ScheduleCheck);
} else {
  AppRegistry.registerHeadlessTask('ScheduleCheck', () => async (data) => {
    await withBackgroundLogin(() => backgroundCheck(data));
  });
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
