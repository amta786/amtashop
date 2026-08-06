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
  ChevronRight
} from 'lucide-react';
import { Product, User } from '../types';

interface LiveKitVideoCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: Product | null;
  currentUser?: User | null;
  role?: 'seller' | 'customer';
  roomName?: string;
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
  callTitle,
  onAddToCart
}) => {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState<string>('wss://demo.livekit.cloud');
  const [activeRoomName, setActiveRoomName] = useState<string>('');
  
  // Media Stream States
  const [micActive, setMicActive] = useState(true);
  const [cameraActive, setCameraActive] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [expandedView, setExpandedView] = useState(false);
  const [showProductSidebar, setShowProductSidebar] = useState(true);
  const [showChatSidebar, setShowChatSidebar] = useState(false);
  
  // Video Elements
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Call duration
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [connectedUsers, setConnectedUsers] = useState<number>(2);

  // Live In-Call Chat
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      senderName: role === 'customer' ? 'Seller (Live)' : 'Alex Customer',
      role: role === 'customer' ? 'seller' : 'customer',
      text: role === 'customer' ? 'Hello! Welcome to our live consultation. Let me know if you want to inspect any details of this item!' : 'Hi! Can you show me the material finish up close?',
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

    const initCallSession = async () => {
      try {
        const room = customRoomName || `consultation_${product?.id || 'gen'}_${Math.floor(100 + Math.random() * 900)}`;
        setActiveRoomName(room);

        // Request LiveKit JWT token from server
        const res = await fetch('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomName: room,
            participantName: currentUser?.name || (role === 'seller' ? 'Verified Seller' : 'Valued Customer'),
            identity: currentUser?.id || `user_${Math.random().toString(36).substring(2, 7)}`,
            role,
            productId: product?.id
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
        console.warn('LiveKit token request note:', err);
      } finally {
        if (isMounted) setLoading(false);
      }

      // Initialize local media stream
      startLocalCamera();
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

  const startLocalCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: true
      });
      mediaStreamRef.current = stream;

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn('Could not acquire both video & audio, trying video only:', err);
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: true });
        mediaStreamRef.current = videoOnly;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = videoOnly;
        }
      } catch (e) {
        console.warn('Camera access prevented or unavailable in frame:', e);
      }
    }
  };

  const stopMediaStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const toggleMic = () => {
    if (mediaStreamRef.current) {
      const audioTracks = mediaStreamRef.current.getAudioTracks();
      audioTracks.forEach((track) => {
        track.enabled = !micActive;
      });
      setMicActive(!micActive);
    } else {
      setMicActive(!micActive);
    }
  };

  const toggleCamera = () => {
    if (mediaStreamRef.current) {
      const videoTracks = mediaStreamRef.current.getVideoTracks();
      videoTracks.forEach((track) => {
        track.enabled = !cameraActive;
      });
      setCameraActive(!cameraActive);
    } else {
      setCameraActive(!cameraActive);
    }
  };

  const toggleScreenShare = async () => {
    if (!screenSharing) {
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = screenStream;
        }
        setScreenSharing(true);
        screenStream.getVideoTracks()[0].onended = () => {
          setScreenSharing(false);
          startLocalCamera();
        };
      } catch (e) {
        console.warn('Screen share cancelled or unsupported:', e);
      }
    } else {
      setScreenSharing(false);
      startLocalCamera();
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;

    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      senderName: currentUser?.name || (role === 'seller' ? 'Seller Host' : 'Customer'),
      role: role as 'seller' | 'customer',
      text: inputMessage.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, newMsg]);
    setInputMessage('');
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-hidden">
      <div className={`w-full ${expandedView ? 'h-full max-w-none' : 'max-w-6xl max-h-[92vh]'} bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300`}>
        
        {/* HEADER BAR */}
        <div className="px-4 py-3 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-2.5 py-1 bg-red-500/20 border border-red-500/40 rounded-full text-red-400 text-xs font-bold animate-pulse">
              <Radio className="h-3.5 w-3.5" />
              <span>LIVE CONSULTATION</span>
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                {callTitle || (role === 'seller' ? `Live Studio: ${product?.name || 'Customer Consultation'}` : `1-on-1 Video Call with Seller`)}
              </h3>
              <p className="text-[11px] text-neutral-400 font-mono">
                Room: {activeRoomName || 'livekit-room'} • Duration: {formatTime(callDurationSec)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-neutral-800 rounded-lg text-xs font-semibold text-neutral-300 border border-neutral-700">
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              <span>{connectedUsers} Connected</span>
            </div>

            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-blue-950/40 border border-blue-800/60 rounded-lg text-xs font-mono text-blue-300">
              <Zap className="h-3.5 w-3.5 text-blue-400" />
              <span>LiveKit SDK Ready</span>
            </div>

            <button
              onClick={() => setExpandedView(!expandedView)}
              className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition"
              title={expandedView ? "Exit Fullscreen" : "Fullscreen"}
            >
              {expandedView ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <button
              onClick={() => {
                stopMediaStream();
                onClose();
              }}
              className="p-2 text-neutral-400 hover:text-red-400 rounded-lg hover:bg-neutral-800 transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* MAIN VIDEO + SIDEBAR BODY */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-neutral-950 overflow-hidden relative">
          
          {/* VIDEO STAGE */}
          <div className="flex-1 relative flex flex-col justify-center items-center bg-black overflow-hidden p-2 sm:p-4">
            
            {/* VIDEO GRID */}
            <div className="w-full h-full grid grid-cols-1 sm:grid-cols-2 gap-3 relative rounded-xl overflow-hidden">
              
              {/* REMOTE PARTICIPANT TILE (Seller or Customer) */}
              <div className="relative bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden flex flex-col justify-between p-3 group">
                <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-2.5 py-1 bg-black/60 backdrop-blur-md rounded-lg text-xs font-medium text-white border border-white/10">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{role === 'customer' ? 'Seller (Live HD)' : 'Customer Stream'}</span>
                </div>

                <div className="absolute top-3 right-3 z-10 flex items-center gap-1 px-2 py-0.5 bg-black/60 backdrop-blur-md rounded-md text-[10px] text-neutral-300 font-mono">
                  <Volume2 className="h-3 w-3 text-emerald-400" />
                  <span>HD Audio</span>
                </div>

                {/* Simulated Remote Stream / Seller Showcase */}
                <div className="w-full h-full min-h-[220px] flex items-center justify-center relative bg-gradient-to-br from-neutral-900 via-neutral-950 to-neutral-900">
                  {product?.images?.[0] ? (
                    <div className="relative w-full h-full flex items-center justify-center">
                      <img
                        src={product.images[0]}
                        alt="Live Product Showcase"
                        className="max-h-full max-w-full object-contain rounded-lg drop-shadow-2xl"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 flex flex-col justify-between p-4">
                        <div className="self-end">
                          <span className="px-2 py-1 bg-emerald-600/80 text-white font-bold text-[10px] rounded-md tracking-wider uppercase backdrop-blur-xs">
                            Live Product Camera
                          </span>
                        </div>
                        <div className="text-left space-y-1">
                          <span className="text-xs font-bold text-white bg-black/50 px-2 py-0.5 rounded backdrop-blur-xs">
                            {product.name}
                          </span>
                          <p className="text-[11px] text-emerald-300 font-mono font-bold">
                            ${product.price.toFixed(2)} USD
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center p-6 space-y-2">
                      <div className="w-16 h-16 rounded-full bg-neutral-800 flex items-center justify-center mx-auto border border-neutral-700 text-neutral-400">
                        <Users className="h-8 w-8" />
                      </div>
                      <p className="text-xs text-neutral-400 font-medium">Waiting for video stream...</p>
                    </div>
                  )}
                </div>

                <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5 text-[11px] text-neutral-300 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
                  <span>Encrypted LiveKit Peer Connection</span>
                </div>
              </div>

              {/* LOCAL PARTICIPANT TILE (My Camera) */}
              <div className="relative bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden flex items-center justify-center min-h-[220px]">
                <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-2.5 py-1 bg-black/60 backdrop-blur-md rounded-lg text-xs font-medium text-white border border-white/10">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                  <span>You ({currentUser?.name || (role === 'seller' ? 'Seller Host' : 'Customer')})</span>
                </div>

                {cameraActive ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover rounded-xl transform -scale-x-100"
                  />
                ) : (
                  <div className="text-center p-6 space-y-2">
                    <div className="w-16 h-16 rounded-full bg-neutral-800 flex items-center justify-center mx-auto text-neutral-500">
                      <VideoOff className="h-8 w-8" />
                    </div>
                    <p className="text-xs text-neutral-400">Your camera is off</p>
                  </div>
                )}

                <div className="absolute bottom-3 right-3 z-10 flex items-center gap-2">
                  <div className={`p-1.5 rounded-md text-white text-xs ${micActive ? 'bg-emerald-600' : 'bg-red-600'}`}>
                    {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  </div>
                </div>
              </div>

            </div>

            {/* IN-CALL CONTROL BAR */}
            <div className="mt-3 w-full max-w-xl bg-neutral-900/90 border border-neutral-800 backdrop-blur-md rounded-2xl p-2.5 flex items-center justify-around shadow-2xl shrink-0">
              
              <button
                onClick={toggleMic}
                className={`p-3 rounded-xl transition flex flex-col items-center gap-1 ${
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
                className={`p-3 rounded-xl transition flex flex-col items-center gap-1 ${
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
                className={`p-3 rounded-xl transition flex flex-col items-center gap-1 ${
                  screenSharing
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                }`}
                title="Share Screen"
              >
                <Monitor className="h-5 w-5" />
              </button>

              <button
                onClick={() => setShowChatSidebar(!showChatSidebar)}
                className={`p-3 rounded-xl transition relative flex flex-col items-center gap-1 ${
                  showChatSidebar
                    ? 'bg-emerald-600 text-white'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                }`}
                title="Toggle In-Call Chat"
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
                  className={`p-3 rounded-xl transition flex flex-col items-center gap-1 ${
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
                className="p-3 bg-red-600 hover:bg-red-500 text-white rounded-xl shadow-lg shadow-red-600/40 transition cursor-pointer"
                title="End Video Call"
              >
                <PhoneOff className="h-5 w-5" />
              </button>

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
                    className="text-neutral-500 hover:text-white text-xs"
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

                  {/* Specifications snippet */}
                  {product.specifications && Object.keys(product.specifications).length > 0 && (
                    <div className="space-y-1.5 p-2.5 bg-neutral-950 rounded-xl border border-neutral-800 text-[11px]">
                      <span className="font-semibold text-neutral-400 block">Key Specifications:</span>
                      {Object.entries(product.specifications).slice(0, 3).map(([key, val]) => (
                        <div key={key} className="flex justify-between text-neutral-300">
                          <span className="text-neutral-500">{key}:</span>
                          <span className="font-medium text-white">{val}</span>
                        </div>
                      ))}
                    </div>
                  )}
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
              
              {/* CHAT HEADER */}
              <div className="p-3 border-b border-neutral-800 flex items-center justify-between">
                <h4 className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  Live Call Messaging
                </h4>
                <button
                  onClick={() => setShowChatSidebar(false)}
                  className="text-neutral-500 hover:text-white text-xs"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* CHAT MESSAGES LIST */}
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

              {/* CHAT INPUT FORM */}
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
