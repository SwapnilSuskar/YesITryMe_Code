import { manipulateAsync, SaveFormat, type Action } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export interface CompressedImage {
  uri: string;
  name: string;
  type: 'image/jpeg';
  width: number;
  height: number;
}

export interface PickAndCompressImageOptions {
  maxWidth?: number;
  quality?: number;
  allowsEditing?: boolean;
  aspect?: [number, number];
  source?: 'library' | 'camera';
}

const DEFAULT_MAX_WIDTH = 1280;
const DEFAULT_QUALITY = 0.78;

function clampQuality(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_QUALITY;
  }
  return Math.min(1, Math.max(0.1, value));
}

function buildJpegName(sourceName?: string | null): string {
  const base = sourceName
    ? sourceName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_')
    : '';
  const prefix = base ? base.slice(0, 40) : 'image';
  return `${prefix}-${Date.now()}.jpg`;
}

export async function pickAndCompressImage(
  options: PickAndCompressImageOptions = {}
): Promise<CompressedImage | null> {
  const {
    maxWidth = DEFAULT_MAX_WIDTH,
    quality = DEFAULT_QUALITY,
    allowsEditing = false,
    aspect,
    source = 'library',
  } = options;

  const pickerOptions: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing,
    ...(aspect ? { aspect } : {}),
    quality: 1,
    exif: false,
  };

  let result: ImagePicker.ImagePickerResult;

  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error(
        permission.canAskAgain
          ? 'Camera permission is required to take a photo.'
          : 'Camera access is disabled. Please enable it in your device settings.'
      );
    }
    result = await ImagePicker.launchCameraAsync(pickerOptions);
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error(
        permission.canAskAgain
          ? 'Photo library permission is required to select an image.'
          : 'Photo library access is disabled. Please enable it in your device settings.'
      );
    }
    result = await ImagePicker.launchImageLibraryAsync(pickerOptions);
  }

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const actions: Action[] = [];

  if (Number.isFinite(maxWidth) && maxWidth > 0 && asset.width > maxWidth) {
    actions.push({ resize: { width: Math.round(maxWidth) } });
  }

  const manipulated = await manipulateAsync(asset.uri, actions, {
    compress: clampQuality(quality),
    format: SaveFormat.JPEG,
  });

  return {
    uri: manipulated.uri,
    name: buildJpegName(asset.fileName),
    type: 'image/jpeg',
    width: manipulated.width,
    height: manipulated.height,
  };
}

export async function appendImageToFormData(
  formData: FormData,
  fieldName: string,
  file: CompressedImage
): Promise<void> {
  if (Platform.OS === 'web') {
    const response = await fetch(file.uri);
    const blob = await response.blob();
    if (typeof File !== 'undefined') {
      const webFile = new File([blob], file.name, { type: file.type });
      formData.append(fieldName, webFile);
    } else {
      formData.append(fieldName, blob, file.name);
    }
    return;
  }

  formData.append(fieldName, {
    uri: file.uri,
    name: file.name,
    type: file.type,
  } as unknown as Blob);
}
