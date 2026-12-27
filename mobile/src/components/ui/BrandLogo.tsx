import React from 'react';
import {
  Image,
  type ImageStyle,
  type StyleProp,
} from 'react-native';

const LOGO_SOURCE = require('../../../assets/Logo.png');

export interface BrandLogoProps {
  size?: number;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
}

export function BrandLogo({
  size = 64,
  style,
  accessibilityLabel = 'YesITryMe logo',
}: BrandLogoProps): React.ReactElement {
  return (
    <Image
      source={LOGO_SOURCE}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessibilityLabel={accessibilityLabel}
    />
  );
}
