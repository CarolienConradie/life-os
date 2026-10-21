import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';

import { Screen } from '@/components/Screen';
import { TaskPage } from '@/features';
import type { AppStackParamList } from '@/navigation/types';

type DetailRoute = RouteProp<AppStackParamList, 'TaskDetail'>;

/** A task's page on its own screen — on the phone, and wherever a list isn't
 *  beside it. The Tasks tab on a desktop shows the same page in a pane. */
export function TaskDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { taskId, date, fromReminder } = useRoute<DetailRoute>().params;
  // Opened from a reminder there is nothing to go back to.
  const close = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs', { screen: 'Tasks' });
  return (
    <Screen scroll narrow>
      <TaskPage taskId={taskId} date={date} fromReminder={fromReminder} onClose={close} />
    </Screen>
  );
}
