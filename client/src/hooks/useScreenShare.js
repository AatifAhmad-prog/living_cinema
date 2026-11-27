import { useCallback, useEffect, useRef, useState } from 'react';

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

// WebRTC sends the captured display to room members; Socket.io only carries signaling.
export function useScreenShare(socket, ownerSocketId, onError = () => {}) {
  const [stream, setStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const localRef = useRef(null);
  const peers = useRef(new Map());
  const pendingCandidates = useRef(new Map());
  const sharingRef = useRef(false);

  const cleanup = useCallback(() => {
    for (const connection of peers.current.values()) connection.close();
    peers.current.clear();
    pendingCandidates.current.clear();
    localRef.current?.getTracks().forEach(track => track.stop());
    localRef.current = null;
    sharingRef.current = false;
    setStream(null);
    setRemoteStream(null);
  }, []);

  function peerFor(id) {
    if (peers.current.has(id)) return peers.current.get(id);
    const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peers.current.set(id, peer);
    peer.onicecandidate = event => {
      if (event.candidate) socket.emit('webrtc:signal', { to: id, candidate: event.candidate });
    };
    peer.ontrack = event => setRemoteStream(event.streams[0]);
    peer.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(peer.connectionState)) {
        peer.close(); peers.current.delete(id);
      }
    };
    return peer;
  }

  // The sharer builds a separate peer connection when a new viewer joins.
  useEffect(() => {
    if (!socket) return undefined;
    const onViewer = async ({ viewerSocketId }) => {
      if (!localRef.current || viewerSocketId === socket.id) return;
      try {
        peers.current.get(viewerSocketId)?.close();
        peers.current.delete(viewerSocketId);
        const peer = peerFor(viewerSocketId);
        for (const track of localRef.current.getTracks()) peer.addTrack(track, localRef.current);
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        socket.emit('webrtc:signal', { to: viewerSocketId, description: peer.localDescription });
      } catch (error) { onError(`Screen connection: ${error.message}`); }
    };
    const onSignal = async ({ from, description, candidate }) => {
      try {
        const peer = peerFor(from);
        if (description) {
          await peer.setRemoteDescription(description);
          if (description.type === 'offer') {
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            socket.emit('webrtc:signal', { to: from, description: peer.localDescription });
          }
          const queued = pendingCandidates.current.get(from) || [];
          pendingCandidates.current.delete(from);
          for (const item of queued) await peer.addIceCandidate(item);
        }
        if (candidate) {
          if (peer.remoteDescription) await peer.addIceCandidate(candidate);
          else pendingCandidates.current.set(from, [...(pendingCandidates.current.get(from) || []), candidate]);
        }
      } catch (error) { onError(`WebRTC signaling: ${error.message}`); }
    };
    const onStopped = () => cleanup();
    const onReady = () => { if (!localRef.current) socket.emit('screen:request'); };
    const onDisconnect = () => cleanup();
    socket.on('screen:viewer', onViewer);
    socket.on('webrtc:signal', onSignal);
    socket.on('screen:stopped', onStopped);
    socket.on('screen:ready', onReady);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('screen:viewer', onViewer);
      socket.off('webrtc:signal', onSignal);
      socket.off('screen:stopped', onStopped);
      socket.off('screen:ready', onReady);
      socket.off('disconnect', onDisconnect);
      cleanup();
    };
  }, [socket, cleanup]);

  // Triggered only by a user click: the browser chooses what can be shared.
  const startShare = useCallback(async () => {
    if (!socket?.connected) throw new Error('You are not connected to the room.');
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Screen sharing needs localhost or HTTPS and a supported browser.');
    const capture = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    try {
      const reply = await socket.timeout(5000).emitWithAck('screen:start', {});
      if (!reply?.ok) throw new Error(reply?.error || 'Screen sharing was rejected.');
      localRef.current = capture;
      sharingRef.current = true;
      setStream(capture);
      socket.emit('screen:ready');
      capture.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (sharingRef.current) socket.emit('screen:stop', {});
        cleanup();
      }, { once: true });
    } catch (error) {
      capture.getTracks().forEach(track => track.stop());
      throw error;
    }
  }, [socket, cleanup]);

  const stopShare = useCallback(() => {
    if (sharingRef.current && socket?.connected) socket.emit('screen:stop', {});
    cleanup();
  }, [socket, cleanup]);

  // New joiners request a WebRTC offer from the current screen owner.
  useEffect(() => {
    if (!socket?.connected || !ownerSocketId || ownerSocketId === socket.id) return;
    socket.emit('screen:request');
  }, [socket, ownerSocketId]);

  return { stream, remoteStream, startShare, stopShare, isSharing: Boolean(stream) };
}
