import { Platform } from 'react-native';
import { enqueuePdf } from '../features/pdf/incomingPdfs';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (Platform.OS !== 'ios' || !/^file:/i.test(path)) return path;
  // Never turn a local file path into a route or accept one via a query parameter.
  enqueuePdf(path);
  return '/';
}
