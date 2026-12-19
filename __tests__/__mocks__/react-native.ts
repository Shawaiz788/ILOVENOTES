export const Platform = {
  OS: 'ios',
  select: <T,>(obj: { ios?: T; android?: T; default?: T }): T | undefined =>
    obj.ios ?? obj.default,
};

export function useWindowDimensions() {
  return { width: 390, height: 844, scale: 3, fontScale: 1 };
}
