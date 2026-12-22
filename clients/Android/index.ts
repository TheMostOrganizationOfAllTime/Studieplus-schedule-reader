import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';

import App from './App';
import { withBackgroundLogin } from './src/lib/backgroundLogin';
import { backgroundCheck } from './src/lib/sync';

// Started by ScheduleCheckService in modules/alarm-engine.
AppRegistry.registerHeadlessTask('ScheduleCheck', () => async (data) => {
  await withBackgroundLogin(() => backgroundCheck(data));
});

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
