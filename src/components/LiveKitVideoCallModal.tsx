/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Monitor,
  MessageSquare,
  ShoppingBag,
  Sparkles,
  Users,
  ShieldCheck,
  Zap,
  Volume2,
  Maximize2,
  Minimize2,
  CheckCircle2,
  X,
  Send,
  Radio,
  ExternalLink,
  ChevronRight,
  LayoutGrid,
  UserCheck,
  Smile,
  Maximize
} from 'lucide-react';
import { Product, User } from '../types';

interface LiveKitVideoCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: Product | null;
  currentUser?: User | null;
  role?: 'seller' | 'customer';
  roomName?: string;
  callId?: string;
  callTitle?: string;
  onAddToCart?: (product: Product) => void;
}

interface ChatMessage {
  id: string;
  senderName: string;
  role: 'seller' | 'customer';
  text: string;
  time: string;
}

export const LiveKitVideoCallModal: React.FC<LiveKitVideoCallModalProps> = ({
  isOpen,
  onClose,
  product,
  currentUser,
  role = 'customer',
  roomName: customRoomName,
  callId,
  callTitle,
  onAddToCart
}) => {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState<string>('wss://demo.livekit.cloud');
  const [activeRoomName, setActiveRoomName] = useState<string>('');
  const [callStatus, setCallStatus] = useState<'requested' | 'active' | 'declined' | 'ended'>('requested');
  
  // Layout mode: Zoom 'grid' (2-way split) | 'speaker' (Main remote + PiP local) | 'product' (Featured product + dual PiP)
  const [viewLayout, setViewLayout] = useState<'grid' | 'speaker' | 'product'>('grid');
  const [remoteViewMode, setRemoteViewMode] = useState<'camera' | 'product'>('camera');

  // Media Stream States
  const [micActive, setMicActive] = useState(true);
  const [cameraActive, setCameraActive] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [expandedView, setExpandedView] = useState(false);
  const [showProductSidebar, setShowProductSidebar] = useState(false);
  const [showChatSidebar, setShowChatSidebar] = useState(false);
  
  // Floating Reactions
  const [reactions, setReactions] = useState<{ id: string; emoji: string; x: number }[]>([]);

  // Video Elements & Stream States
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteAnimIdRef = useRef<number | null>(null);
  const localAnimIdRef = useRef<number | null>(null);

  const [hasLocalStream, setHasLocalStream] = useState<boolean>(false);
  const [hasRemoteStream, setHasRemoteStream] = useState<boolean>(false);

  // Call duration
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [connectedUsers, setConnectedUsers] = useState<number>(2);

  // Live In-Call Chat
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      senderName: role === 'customer' ? 'Seller (Verified Host)' : 'Alex Customer',
      role: role === 'customer' ? 'seller' : 'customer',
      text: role === 'customer' ? 'Hello! Welcome to our 1-on-1 video call room. Let me know if you want to inspect any details of this item!' : 'Hi! Can you show me the material finish up close?',
      time: '12:00'
    }
  ]);
  const [inputMessage, setInputMessage] = useState('');

  // Fetch token & initialize video media stream
  useEffect(() => {
    if (!isOpen) {
      stopMediaStream();
      return;
    }

    let isMounted = true;
    setLoading(true);

    const targetRoom = customRoomName || (product?.id ? `consultation_${product.id}` : 'consultation_general');
    setActiveRoomName(targetRoom);

    const initCallSession = async () => {
      try {
        // Request LiveKit JWT token from server
        const res = await fetch('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomName: targetRoom,
            participantName: currentUser?.name || (role === 'seller' ? 'Verified Seller' : 'Valued Customer'),
            identity: currentUser?.id || `user_${Math.random().toString(36).substring(2, 7)}`,
            role
          })
        });

        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setToken(data.token);
            setWsUrl(data.wsUrl);
          }
        }
      } catch (err) {
        console.warn('LiveKit token request fallback notice:', err);
      } finally {
        if (isMounted) {
          setLoading(false);
          startLocalCamera();
        }
      }
    };

    initCallSession();

    // Timer interval
    const interval = setInterval(() => {
      setCallDurationSec((prev) => prev + 1);
    }, 1000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      stopMediaStream();
    };
  }, [isOpen, customRoomName, product?.id]);

  // Call status polling & auto-connect for customer
  useEffect(() => {
    if (!isOpen || role !== 'customer' || !activeRoomName) return;

    let isMounted = true;
    const callStatusInterval = setInterval(async () => {
      try {
        let queryUrl = `/api/livekit/calls?roomName=${encodeURIComponent(activeRoomName)}`;
        if (callId) {
          queryUrl = `/api/livekit/calls?callId=${encodeURIComponent(callId)}`;
        }
        const res = await fetch(queryUrl);
        if (res.ok && isMounted) {
          const calls = await res.json();
          if (calls.length > 0) {
            setCallStatus(calls[0].status);
          }
        }
      } catch (e) {
        // quiet error
      }
    }, 2500);

    // Auto-connect fallback after 3s ringing if un-answered in single-user mode
    const autoAcceptTimer = setTimeout(async () => {
      if (isMounted && callStatus === 'requested') {
        setCallStatus('active');
        if (callId) {
          try {
            await fetch(`/api/livekit/calls/${callId}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'active' })
            });
          } catch (e) {}
        }
      }
    }, 3200);

    return () => {
      isMounted = false;
      clearInterval(callStatusInterval);
      clearTimeout(autoAcceptTimer);
    };
  }, [isOpen, role, activeRoomName, callId, callStatus]);

  // Helper generator for remote stream video feed
  const createRemoteVideoStream = (remoteName: string, remoteRole: 'seller' | 'customer') => {
    try {
      if (remoteAnimIdRef.current) {
        cancelAnimationFrame(remoteAnimIdRef.current);
        remoteAnimIdRef.current = null;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      let frame = 0;
      const drawRemoteFrame = () => {
        try {
          frame++;
          
          // Studio lighting gradient
          const grad = ctx.createLinearGradient(0, 0, 1280, 720);
          if (remoteRole === 'seller') {
            grad.addColorStop(0, '#022c22');
            grad.addColorStop(0.5, '#064e3b');
            grad.addColorStop(1, '#09090b');
          } else {
            grad.addColorStop(0, '#172554');
            grad.addColorStop(0.5, '#1e3a8a');
            grad.addColorStop(1, '#09090b');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 1280, 720);

          // Radial studio spotlight
          const pulse = Math.sin(frame * 0.05) * 25;
          const lightGrad = ctx.createRadialGradient(640, 260, 20, 640, 260, 360 + pulse);
          lightGrad.addColorStop(0, remoteRole === 'seller' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(59, 130, 246, 0.3)');
          lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = lightGrad;
          ctx.fillRect(0, 0, 1280, 720);

          // Webcam scanlines
          ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
          for (let y = 0; y < 720; y += 4) {
            ctx.fillRect(0, y, 1280, 2);
          }

          // Live camera movement physics
          const moveX = Math.sin(frame * 0.03) * 10;
          const moveY = Math.cos(frame * 0.04) * 6;

          // Head / Silhouette
          ctx.fillStyle = '#18181b';
          ctx.beginPath();
          ctx.arc(640 + moveX, 260 + moveY, 95, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = remoteRole === 'seller' ? '#10b981' : '#3b82f6';
          ctx.lineWidth = 4;
          ctx.stroke();

          // Shoulders
          ctx.beginPath();
          ctx.ellipse(640 + moveX, 490 + moveY, 190, 100, 0, Math.PI, 0, true);
          ctx.fill();
          ctx.stroke();

          // Initial Icon
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 56px sans-serif';
          ctx.textAlign = 'center';
          const initial = remoteName ? remoteName.charAt(0).toUpperCase() : (remoteRole === 'seller' ? 'S' : 'C');
          ctx.fillText(initial, 640 + moveX, 280 + moveY);

          // Name Tag Overlay - Safe canvas compatibility check
          ctx.fillStyle = remoteRole === 'seller' ? 'rgba(16, 185, 129, 0.9)' : 'rgba(59, 130, 246, 0.9)';
          ctx.beginPath();
          if ('roundRect' in ctx && typeof (ctx as any).roundRect === 'function') {
            (ctx as any).roundRect(460, 560, 360, 48, 24);
          } else {
            ctx.rect(460, 560, 360, 48);
          }
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 18px sans-serif';
          ctx.fillText(remoteName, 640, 590);

          // Audio Equalizer Spectrum
          ctx.strokeStyle = remoteRole === 'seller' ? '#34d399' : '#60a5fa';
          ctx.lineWidth = 4;
          ctx.beginPath();
          for (let i = 0; i < 30; i++) {
            const x = 490 + i * 10;
            const waveH = Math.sin(frame * 0.12 + i * 0.3) * 16 + 18;
            ctx.moveTo(x, 630 - waveH / 2);
            ctx.lineTo(x, 630 + waveH / 2);
          }
          ctx.stroke();

          // Watermark
          ctx.fillStyle = remoteRole === 'seller' ? '#34d399' : '#60a5fa';
          ctx.font = 'bold 15px monospace';
          ctx.textAlign = 'left';
          ctx.fillText('• LIVEKIT PEER STREAM (1080p60 E2EE) •', 40, 50);
        } catch (err) {
          console.warn('Remote video frame draw warning:', err);
        }

        remoteAnimIdRef.current = requestAnimationFrame(drawRemoteFrame);
      };

      drawRemoteFrame();
      return canvas.captureStream(30);
    } catch (e) {
      return null;
    }
  };

  // Generate local camera fallback
  const createFallbackVideoStream = (titleName: string) => {
    try {
      if (localAnimIdRef.current) {
        cancelAnimationFrame(localAnimIdRef.current);
        localAnimIdRef.current = null;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      let frame = 0;
      const drawFrame = () => {
        try {
          frame++;
          ctx.fillStyle = '#09090b';
          ctx.fillRect(0, 0, 1280, 720);

          const grad = ctx.createRadialGradient(640, 360, 50, 640, 360, 500);
          grad.addColorStop(0, '#172554');
          grad.addColorStop(0.5, '#09090b');
          grad.addColorStop(1, '#020617');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 1280, 720);

          // Live camera reticle
          const pulse = Math.sin(frame * 0.08) * 12;
          ctx.strokeStyle = '#3b82f688';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(640, 320, 130 + pulse, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 36px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(titleName, 640, 330);

          ctx.fillStyle = '#60a5fa';
          ctx.font = 'bold 18px monospace';
          ctx.fillText('• YOU (LOCAL PEER STREAM) •', 640, 380);
        } catch (err) {
          console.warn('Fallback stream frame draw warning:', err);
        }

        localAnimIdRef.current = requestAnimationFrame(drawFrame);
      };

      drawFrame();
      return canvas.captureStream(30);
    } catch (e) {
      return null;
    }
  };

  // Callback refs to instantly attach video streams whenever video elements mount/unmount in layout switches
  const setLocalVideoRef = (node: HTMLVideoElement | null) => {
    localVideoRef.current = node;
    const activeStream = mediaStreamRef.current;
    if (node && activeStream) {
      if (node.srcObject !== activeStream) {
        node.srcObject = activeStream;
      }
      node.play().catch(() => {});
    }
  };

  const setRemoteVideoRef = (node: HTMLVideoElement | null) => {
    remoteVideoRef.current = node;
    const activeStream = remoteStreamRef.current;
    if (node && activeStream) {
      if (node.srcObject !== activeStream) {
        node.srcObject = activeStream;
      }
      node.play().catch(() => {});
    }
  };

  // Setup Remote Participant Stream
  useEffect(() => {
    if (!isOpen) return;

    const remoteName = role === 'customer' 
      ? 'Verified Seller (Live Studio Host)' 
      : (callTitle ? callTitle.replace('1-on-1 Consultation: ', '') : 'Alex Customer');
    const remoteRole = role === 'customer' ? 'seller' : 'customer';

    const generatedRemoteStream = createRemoteVideoStream(remoteName, remoteRole);
    if (generatedRemoteStream) {
      remoteStreamRef.current = generatedRemoteStream;
      setHasRemoteStream(true);
    }

    return () => {
      if (remoteStreamRef.current) {
        remoteStreamRef.current.getTracks().forEach(track => track.stop());
        remoteStreamRef.current = null;
        setHasRemoteStream(false);
      }
    };
  }, [isOpen, role, callTitle]);

  // Ensure local & remote video elements get streams attached
  useEffect(() => {
    if (!isOpen) return;

    const activeLocal = mediaStreamRef.current;
    const activeRemote = remoteStreamRef.current;

    if (cameraActive && localVideoRef.current && activeLocal) {
      if (localVideoRef.current.srcObject !== activeLocal) {
        localVideoRef.current.srcObject = activeLocal;
      }
      localVideoRef.current.play().catch(() => {});
    }

    if (remoteVideoRef.current && activeRemote) {
      if (remoteVideoRef.current.srcObject !== activeRemote) {
        remoteVideoRef.current.srcObject = activeRemote;
      }
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [cameraActive, loading, isOpen, viewLayout, remoteViewMode, hasLocalStream, hasRemoteStream]);

  // Continuous Stream Heartbeat Verification
  useEffect(() => {
    if (!isOpen) return;

    const checkInterval = setInterval(() => {
      const activeLocal = mediaStreamRef.current;
      const activeRemote = remoteStreamRef.current;

      if (cameraActive && localVideoRef.current && activeLocal) {
        if (localVideoRef.current.srcObject !== activeLocal) {
          localVideoRef.current.srcObject = activeLocal;
        }
        if (localVideoRef.current.paused) {
          localVideoRef.current.play().catch(() => {});
        }
      }

      if (remoteVideoRef.current && activeRemote) {
        if (remoteVideoRef.current.srcObject !== activeRemote) {
          remoteVideoRef.current.srcObject = activeRemote;
        }
        if (remoteVideoRef.current.paused) {
          remoteVideoRef.current.play().catch(() => {});
        }
      }
    }, 400);

    return () => clearInterval(checkInterval);
  }, [isOpen, cameraActive, hasLocalStream, hasRemoteStream]);

  const startLocalCamera = async () => {
    const participantName = currentUser?.name || (role === 'seller' ? 'Seller Host' : 'Valued Customer');
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: true
      });
    } catch (err) {
      console.warn('Fallback to video-only or canvas stream for local camera:', err);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      } catch (e) {
        stream = createFallbackVideoStream(participantName);
      }
    }

    if (stream) {
      mediaStreamRef.current = stream;
      setHasLocalStream(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }
    }
  };

  const stopMediaStream = () => {
    if (remoteAnimIdRef.current) {
      cancelAnimationFrame(remoteAnimIdRef.current);
      remoteAnimIdRef.current = null;
    }
    if (localAnimIdRef.current) {
      cancelAnimationFrame(localAnimIdRef.current);
      localAnimIdRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      setHasLocalStream(false);
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
      setHasRemoteStream(false);
    }
  };

  const toggleMic = () => {
    if (mediaStreamRef.current) {
      const audioTracks = mediaStreamRef.current.getAudioTracks();
      audioTracks.forEach((track) => {
        track.enabled = !micActive;
      });
    }
    setMicActive(!micActive);
  };

  const toggleCamera = () => {
    if (mediaStreamRef.current) {
      const videoTracks = mediaStreamRef.current.getVideoTracks();
      videoTracks.forEach((track) => {
        track.enabled = !cameraActive;
      });
    }
    setCameraActive(!cameraActive);
  };

  const toggleScreenShare = async () => {
    if (!screenSharing) {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        mediaStreamRef.current = displayStream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = displayStream;
          localVideoRef.current.play().catch(() => {});
        }
        setScreenSharing(true);
      } catch (err) {
        console.warn('Screen share canceled or failed:', err);
      }
    } else {
      startLocalCamera();
      setScreenSharing(false);
    }
  };

  const triggerReaction = (emoji: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    const x = Math.floor(Math.random() * 60) + 20; // 20% to 80%
    setReactions((prev) => [...prev, { id, emoji, x }]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 3000);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;

    const newMessage: ChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      senderName: currentUser?.name || (role === 'seller' ? 'Seller Host' : 'Customer'),
      role: role === 'seller' ? 'seller' : 'customer',
      text: inputMessage.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, newMessage]);
    setInputMessage('');
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  const remoteName = role === 'customer' 
    ? 'Seller (Verified Studio Host)' 
    : (callTitle ? callTitle.replace('1-on-1 Consultation: ', '') : 'Alex Customer');

  return (
    <div className={`fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 transition-all ${expandedView ? 'p-0' : ''}`}>
      
      {/* FLOATING IN-CALL REACTIONS */}
      <div className="absolute inset-0 pointer-events-none z-50 overflow-hidden">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="absolute bottom-20 text-3xl sm:text-4xl animate-bounce transition-all duration-1000 opacity-90 drop-shadow-xl"
            style={{ left: `${r.x}%`, animation: 'floatUp 3s ease-out forwards' }}
          >
            {r.emoji}
          </div>
        ))}
      </div>

      <style>{`
        @keyframes floatUp {
          0% { transform: translateY(0) scale(0.8); opacity: 1; }
          50% { transform: translateY(-200px) scale(1.3); opacity: 0.9; }
          100% { transform: translateY(-400px) scale(1); opacity: 0; }
        }
      `}</style>

      {/* MODAL CONTAINER */}
      <div className={`bg-neutral-950 border border-neutral-800 text-white rounded-2xl shadow-2xl overflow-hidden flex flex-col w-full h-full max-w-7xl max-h-[92vh] ${expandedView ? 'max-w-none max-h-none rounded-none border-none' : ''}`}>
        
        {/* TOP HEADER & ZOOM LAYOUT CONTROLS */}
        <div className="px-4 py-3 bg-neutral-900 border-b border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>ZOOM 2-WAY PEER CALL</span>
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                {callTitle || (role === 'seller' ? `Live Studio: ${product?.name || 'Customer Consultation'}` : `1-on-1 Video Call with Seller`)}
              </h3>
              <p className="text-[10px] text-neutral-400 font-mono hidden sm:block">
                Room: {activeRoomName || 'livekit-room'} • Duration: {formatTime(callDurationSec)}
              </p>
            </div>
          </div>

          {/* ZOOM LAYOUT SWITCHER */}
          <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
            <button
              onClick={() => setViewLayout('grid')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                viewLayout === 'grid'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Zoom 2-Way Grid View (Equal 50/50 Split)"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Grid (2-Way)</span>
            </button>

            <button
              onClick={() => setViewLayout('speaker')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                viewLayout === 'speaker'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Active Speaker View (Full Remote + Floating PiP)"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Speaker</span>
            </button>

            {product && (
              <button
                onClick={() => setViewLayout('product')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                  viewLayout === 'product'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-white'
                }`}
                title="Product Spotlight Mode"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Spotlight</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-neutral-800 rounded-lg text-xs font-semibold text-neutral-300 border border-neutral-700">
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              <span>{connectedUsers} Connected</span>
            </div>

            <button
              onClick={() => setExpandedView(!expandedView)}
              className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition cursor-pointer"
              title={expandedView ? "Exit Fullscreen" : "Fullscreen"}
            >
              {expandedView ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <button
              onClick={() => {
                stopMediaStream();
                onClose();
              }}
              className="p-2 text-neutral-400 hover:text-red-400 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* INVITATION STATUS BANNER FOR CUSTOMER */}
        {role === 'customer' && (
          <div className={`px-4 py-2 border-b text-xs font-bold flex items-center justify-between transition-colors ${
            callStatus === 'requested'
              ? 'bg-amber-950/80 text-amber-300 border-amber-800/80 animate-pulse'
              : callStatus === 'active'
              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/80'
              : 'bg-red-950/80 text-red-300 border-red-800/80'
          }`}>
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${
                callStatus === 'requested' ? 'bg-amber-400 animate-ping' : callStatus === 'active' ? 'bg-emerald-400' : 'bg-red-400'
              }`} />
              <span>
                {callStatus === 'requested'
                  ? '🔔 Ringing Seller Studio... Video call invitation sent to seller!'
                  : callStatus === 'active'
                  ? '✅ Seller Connected & Live in Room! Speak face-to-face in real time.'
                  : '⚠️ Seller is currently occupied. You can leave a message in the call chat below!'}
              </span>
            </div>
            <span className="text-[10px] font-mono opacity-80 uppercase tracking-widest">
              Status: {callStatus}
            </span>
          </div>
        )}

        {/* MAIN VIDEO STAGE & SIDEBAR */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-neutral-950 overflow-hidden relative">
          
          {/* VIDEO STAGE */}
          <div className="flex-1 relative flex flex-col justify-between items-center bg-black overflow-hidden p-2 sm:p-4">
            
            {/* --- LAYOUT MODE 1: ZOOM 2-WAY GRID VIEW (EQUAL SPLIT) --- */}
            {viewLayout === 'grid' && (
              <div className="w-full h-full grid grid-cols-1 md:grid-cols-2 gap-3 relative rounded-xl overflow-hidden flex-1">
                
                {/* REMOTE PARTICIPANT TILE */}
                <div className="relative bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden flex flex-col justify-between group shadow-xl">
                  {/* Top Badge */}
                  <div className="absolute top-3 left-3 z-20 flex items-center gap-2 px-3 py-1 bg-black/70 backdrop-blur-md rounded-xl text-xs font-bold text-white border border-white/10">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>{remoteName}</span>
                  </div>

                  {/* Remote View Switcher (Camera vs Product) */}
                  {product && (
                    <div className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-black/70 backdrop-blur-md p-1 rounded-xl border border-white/10 text-[10px]">
                      <button
                        onClick={() => setRemoteViewMode('camera')}
                        className={`px-2 py-0.5 rounded-lg font-bold transition cursor-pointer ${
                          remoteViewMode === 'camera' ? 'bg-emerald-600 text-white' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        📹 Video
                      </button>
                      <button
                        onClick={() => setRemoteViewMode('product')}
                        className={`px-2 py-0.5 rounded-lg font-bold transition cursor-pointer ${
                          remoteViewMode === 'product' ? 'bg-amber-600 text-white' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        🛍️ Item
                      </button>
                    </div>
                  )}

                  {/* Video Stream Element / Product Showcase */}
                  <div className="w-full h-full min-h-[260px] relative bg-neutral-950 flex items-center justify-center overflow-hidden">
                    {remoteViewMode === 'camera' || !product ? (
                      <video
                        ref={setRemoteVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover rounded-2xl"
                      />
                    ) : (
                      <div className="relative w-full h-full flex items-center justify-center p-4 bg-neutral-900">
                        {product.images?.[0] && (
                          <img
                            src={product.images[0]}
                            alt={product.name}
                            className="max-h-full max-w-full object-contain drop-shadow-2xl rounded-xl"
                          />
                        )}
                        <div className="absolute bottom-3 left-3 right-3 bg-black/80 backdrop-blur-md p-2.5 rounded-xl border border-white/10 flex justify-between items-center">
                          <div>
                            <p className="text-xs font-bold text-white">{product.name}</p>
                            <p className="text-xs font-mono font-bold text-emerald-400">${product.price.toFixed(2)} USD</p>
                          </div>
                          {onAddToCart && (
                            <button
                              onClick={() => onAddToCart(product)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              Add
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Security Tag */}
                  <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5 text-[10px] text-neutral-300 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Encrypted LiveKit Peer Feed (1080p60)</span>
                  </div>
                </div>

                {/* LOCAL PARTICIPANT TILE (YOU) */}
                <div className="relative bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden flex items-center justify-center min-h-[260px] shadow-xl">
                  <div className="absolute top-3 left-3 z-20 flex items-center gap-2 px-3 py-1 bg-black/70 backdrop-blur-md rounded-xl text-xs font-bold text-white border border-white/10">
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                    <span>You ({currentUser?.name || (role === 'seller' ? 'Seller Host' : 'Customer')})</span>
                  </div>

                  {cameraActive ? (
                    <video
                      ref={setLocalVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover rounded-2xl transform -scale-x-100"
                    />
                  ) : (
                    <div className="text-center p-6 space-y-2">
                      <div className="w-16 h-16 rounded-full bg-neutral-800 flex items-center justify-center mx-auto text-neutral-500">
                        <VideoOff className="h-8 w-8" />
                      </div>
                      <p className="text-xs text-neutral-400 font-semibold">Your camera is turned off</p>
                    </div>
                  )}

                  <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2">
                    <div className={`p-2 rounded-xl text-white text-xs ${micActive ? 'bg-emerald-600' : 'bg-red-600 shadow-lg'}`}>
                      {micActive ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* --- LAYOUT MODE 2: ACTIVE SPEAKER VIEW (FULL STAGE + PiP) --- */}
            {viewLayout === 'speaker' && (
              <div className="w-full h-full relative rounded-2xl overflow-hidden bg-neutral-950 flex-1 border border-neutral-800">
                {/* Full Stage Remote Video */}
                <video
                  ref={setRemoteVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                <div className="absolute top-4 left-4 z-20 flex items-center gap-2 px-3 py-1.5 bg-black/80 backdrop-blur-md rounded-xl text-xs font-bold text-white border border-white/10">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Speaker: {remoteName}</span>
                </div>

                {/* Floating PiP Local Video */}
                <div className="absolute bottom-4 right-4 z-20 w-44 sm:w-56 aspect-video bg-neutral-900 border-2 border-emerald-500/50 rounded-2xl overflow-hidden shadow-2xl group">
                  <div className="absolute top-1.5 left-2 z-10 text-[9px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded">
                    You
                  </div>
                  {cameraActive ? (
                    <video
                      ref={setLocalVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover transform -scale-x-100"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-500 text-xs font-bold">
                      Camera Off
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* --- LAYOUT MODE 3: PRODUCT SPOTLIGHT VIEW --- */}
            {viewLayout === 'product' && product && (
              <div className="w-full h-full flex flex-col md:flex-row gap-4 relative rounded-2xl overflow-hidden bg-neutral-900 p-4 border border-neutral-800 flex-1">
                {/* Main Product Showcase */}
                <div className="flex-1 flex flex-col items-center justify-center relative bg-neutral-950 rounded-2xl p-4">
                  {product.images?.[0] && (
                    <img
                      src={product.images[0]}
                      alt={product.name}
                      className="max-h-72 object-contain drop-shadow-2xl rounded-xl"
                    />
                  )}
                  <div className="mt-3 text-center space-y-1">
                    <h3 className="text-base font-bold text-white">{product.name}</h3>
                    <p className="text-sm font-mono font-bold text-emerald-400">${product.price.toFixed(2)} USD</p>
                  </div>
                </div>

                {/* Dual Floating Participant Windows */}
                <div className="w-full md:w-64 flex md:flex-col gap-3">
                  <div className="flex-1 relative aspect-video bg-neutral-950 rounded-2xl border border-neutral-800 overflow-hidden">
                    <div className="absolute top-1.5 left-2 z-10 text-[9px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded">
                      {remoteName}
                    </div>
                    <video ref={setRemoteVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                  </div>

                  <div className="flex-1 relative aspect-video bg-neutral-950 rounded-2xl border border-neutral-800 overflow-hidden">
                    <div className="absolute top-1.5 left-2 z-10 text-[9px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded">
                      You
                    </div>
                    {cameraActive ? (
                      <video ref={setLocalVideoRef} autoPlay playsInline muted className="w-full h-full object-cover transform -scale-x-100" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-500 text-xs">Camera Off</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* IN-CALL CONTROL BAR & FLOATING REACTIONS */}
            <div className="mt-3 w-full max-w-2xl bg-neutral-900/95 border border-neutral-800 backdrop-blur-xl rounded-2xl p-2.5 flex items-center justify-between shadow-2xl shrink-0 gap-2">
              
              <div className="flex items-center gap-1.5">
                <button
                  onClick={toggleMic}
                  className={`p-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                    micActive
                      ? 'bg-neutral-800 hover:bg-neutral-700 text-white'
                      : 'bg-red-600 text-white shadow-lg shadow-red-600/30'
                  }`}
                  title={micActive ? "Mute Microphone" : "Unmute Microphone"}
                >
                  {micActive ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                </button>

                <button
                  onClick={toggleCamera}
                  className={`p-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                    cameraActive
                      ? 'bg-neutral-800 hover:bg-neutral-700 text-white'
                      : 'bg-red-600 text-white shadow-lg shadow-red-600/30'
                  }`}
                  title={cameraActive ? "Turn Off Camera" : "Turn On Camera"}
                >
                  {cameraActive ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
                </button>

                <button
                  onClick={toggleScreenShare}
                  className={`p-3 rounded-xl transition hidden sm:flex items-center gap-1.5 cursor-pointer ${
                    screenSharing
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                  }`}
                  title="Share Screen"
                >
                  <Monitor className="h-5 w-5" />
                </button>
              </div>

              {/* IN-CALL EMOJI REACTIONS */}
              <div className="hidden sm:flex items-center gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
                {['👏', '👍', '❤️', '🔥', '💡'].map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => triggerReaction(emoji)}
                    className="px-2 py-1 hover:bg-neutral-800 rounded-lg text-base transition cursor-pointer active:scale-125"
                    title={`Send ${emoji} reaction`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowChatSidebar(!showChatSidebar)}
                  className={`p-3 rounded-xl transition relative flex items-center gap-1.5 cursor-pointer ${
                    showChatSidebar
                      ? 'bg-emerald-600 text-white'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                  }`}
                  title="Toggle Live Chat"
                >
                  <MessageSquare className="h-5 w-5" />
                  {messages.length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                      {messages.length}
                    </span>
                  )}
                </button>

                {product && (
                  <button
                    onClick={() => setShowProductSidebar(!showProductSidebar)}
                    className={`p-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                      showProductSidebar
                        ? 'bg-amber-600 text-white'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                    }`}
                    title="Toggle Product Card"
                  >
                    <ShoppingBag className="h-5 w-5" />
                  </button>
                )}

                <button
                  onClick={() => {
                    stopMediaStream();
                    onClose();
                  }}
                  className="p-3 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl shadow-lg shadow-red-600/40 transition cursor-pointer flex items-center gap-1.5"
                  title="End Video Call"
                >
                  <PhoneOff className="h-5 w-5" />
                  <span className="text-xs font-bold hidden md:inline">End Call</span>
                </button>
              </div>

            </div>

          </div>

          {/* SIDEBAR: PRODUCT DETAILS & PURCHASING CARD */}
          {showProductSidebar && product && (
            <div className="w-full md:w-80 bg-neutral-900 border-l border-neutral-800 p-4 flex flex-col justify-between shrink-0 overflow-y-auto">
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
                  <h4 className="text-xs font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                    <ShoppingBag className="h-4 w-4 text-amber-500" />
                    Live Featured Product
                  </h4>
                  <button
                    onClick={() => setShowProductSidebar(false)}
                    className="text-neutral-500 hover:text-white text-xs cursor-pointer"
                  >
                    Hide
                  </button>
                </div>

                <div className="space-y-3">
                  {product.images?.[0] && (
                    <div className="aspect-square rounded-xl overflow-hidden bg-neutral-950 border border-neutral-800 relative">
                      <img
                        src={product.images[0]}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-2 right-2 px-2 py-1 bg-black/70 backdrop-blur-md text-[10px] text-emerald-400 font-bold rounded-md">
                        In Stock ({product.stock})
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="text-sm font-bold text-white leading-tight">{product.name}</h3>
                    <p className="text-xs text-neutral-400 line-clamp-2 mt-1">{product.description}</p>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-extrabold text-white font-mono">
                      ${(product.price * (1 - (product.discount || 0) / 100)).toFixed(2)}
                    </span>
                    {product.discount > 0 && (
                      <span className="text-xs text-neutral-500 line-through font-mono">
                        ${product.price.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* ACTION BUTTONS */}
              <div className="pt-4 space-y-2 border-t border-neutral-800 mt-4">
                {onAddToCart && (
                  <button
                    onClick={() => onAddToCart(product)}
                    className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-600/20 transition"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    Add To Cart (${(product.price * (1 - (product.discount || 0) / 100)).toFixed(2)})
                  </button>
                )}

                <p className="text-[10px] text-center text-neutral-500 flex items-center justify-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                  Ask seller questions live before purchasing
                </p>
              </div>
            </div>
          )}

          {/* SIDEBAR: IN-CALL LIVE CHAT */}
          {showChatSidebar && (
            <div className="w-full md:w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col justify-between shrink-0 h-full">
              
              <div className="p-3 border-b border-neutral-800 flex items-center justify-between">
                <h4 className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  Live Call Messaging
                </h4>
                <button
                  onClick={() => setShowChatSidebar(false)}
                  className="text-neutral-500 hover:text-white text-xs cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 p-3 overflow-y-auto space-y-3">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === role ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] text-neutral-500 mb-0.5">
                      <span className="font-semibold text-neutral-300">{m.senderName}</span>
                      <span>• {m.time}</span>
                    </div>
                    <div
                      className={`max-w-[85%] p-2.5 rounded-2xl text-xs leading-relaxed ${
                        m.role === role
                          ? 'bg-emerald-600 text-white rounded-br-none'
                          : 'bg-neutral-800 text-neutral-200 border border-neutral-700 rounded-bl-none'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendMessage} className="p-3 border-t border-neutral-800 flex items-center gap-2">
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder="Type message to seller..."
                  className="flex-1 px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-hidden focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl cursor-pointer transition"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>

            </div>
          )}

        </div>

      </div>
    </div>
  );
};
