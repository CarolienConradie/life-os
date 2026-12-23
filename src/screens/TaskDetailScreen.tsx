import { type RouteProp, useRoute } from '@react-navigation/native';
import React from 'react';

import { TaskPage } from '@/features';
import { useSheetRoute } from '@/hooks/useSheetRoute';
import type { AppStackParamList } from '@/navigation/types';

type DetailRoute = RouteProp<AppStackParamList, 'TaskDetail'>;

/** A task, opened over whatever it was opened from. */
export function TaskDetailScreen() {
  const { taskId, date, fromReminder } = useRoute<DetailRoute>().params;
  const { visible, close } = useSheetRoute();
  return (
    <TaskPage
      visible={visible}
      taskId={taskId}
      date={date}
      fromReminder={fromReminder}
      onClose={close}
    />
  );
}
