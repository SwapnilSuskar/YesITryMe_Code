import React from 'react';
import { Pressable } from 'react-native';
import { router, Stack } from 'expo-router';
import { X } from 'lucide-react-native';

import { colors, fonts, touchTarget } from '@/theme/tokens';

export const unstable_settings = {
  initialRouteName: 'login',
};

export default function AuthLayout(): React.ReactElement {
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: colors.white,
        },
        headerTitleStyle: {
          fontFamily: fonts.semiBold,
          fontSize: 17,
          color: colors.slate[900],
        },
        headerTintColor: colors.slate[900],
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerLeft: ({ canGoBack }) =>
          canGoBack ? undefined : (
            <Pressable
              onPress={() => router.replace('/(tabs)')}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={{
                width: touchTarget,
                height: touchTarget,
                alignItems: 'center',
                justifyContent: 'center',
                marginLeft: -8,
              }}
            >
              <X size={22} color={colors.slate[900]} strokeWidth={2} />
            </Pressable>
          ),
        contentStyle: {
          backgroundColor: colors.slate[50],
        },
      }}
    >
      <Stack.Screen
        name="login"
        options={{
          title: 'Sign In',
        }}
      />
      <Stack.Screen
        name="signup"
        options={{
          title: 'Create Account',
        }}
      />
      <Stack.Screen
        name="forgot-password"
        options={{
          title: 'Reset Password',
        }}
      />
    </Stack>
  );
}
