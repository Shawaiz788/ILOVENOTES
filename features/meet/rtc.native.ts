// Metro resolves this module only on iOS and Android. Load on demand so
// an older development build can still open private notebooks.
type NativeRTC = {
  RTCPeerConnection: typeof RTCPeerConnection;
  RTCSessionDescription: typeof RTCSessionDescription;
  RTCIceCandidate: typeof RTCIceCandidate;
  mediaDevices: MediaDevices;
};
export function rtc() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- avoid initializing native WebRTC at launch
  const api = require('react-native-webrtc') as NativeRTC;
  return {
    create: (config: RTCConfiguration) => new api.RTCPeerConnection(config),
    description: (d: RTCSessionDescriptionInit) => new api.RTCSessionDescription(d),
    candidate: (c: RTCIceCandidateInit) => new api.RTCIceCandidate(c),
    microphone: () => api.mediaDevices.getUserMedia({ audio: true, video: false }),
    listen: (_track: MediaStreamTrack, _blocked: () => void) => ({
      stop: () => {},
      play: async () => {},
    }),
  };
}
