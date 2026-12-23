import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';

import { AuthScreen } from '@/screens/AuthScreen';
import { WelcomeScreen } from '@/screens/WelcomeScreen';

import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen
        name="Auth"
        component={AuthScreen}
        options={{ animation: 'slide_from_right', title: 'Sign in' }}
      />
    </Stack.Navigator>
  );
}
