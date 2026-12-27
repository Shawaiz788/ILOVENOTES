export function rtc() {
  if (typeof RTCPeerConnection === 'undefined') throw Error('WebRTC is unavailable');
  return {
    create: (config: RTCConfiguration) => new RTCPeerConnection(config),
    description: (d: RTCSessionDescriptionInit) => new RTCSessionDescription(d),
    candidate: (c: RTCIceCandidateInit) => new RTCIceCandidate(c),
    microphone: () => navigator.mediaDevices.getUserMedia({ audio: true, video: false }),
    listen: (track: MediaStreamTrack, blocked: () => void) => {
      const audio = new Audio();
      audio.srcObject = new MediaStream([track]);
      void audio.play().catch(blocked);
      return {
        play: () => audio.play(),
        stop: () => {
          audio.pause();
          audio.srcObject = null;
        },
      };
    },
  };
}
