/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Product } from '../types';
import { Video, VideoOff, Users, Heart, Send, Sparkles, Radio, Play, Square, Award, MessageSquare, ShoppingCart, HelpCircle } from 'lucide-react';

interface SellerLiveStudioProps {
  products: Product[];
}

export const SellerLiveStudio: React.FC<SellerLiveStudioProps> = ({ products }) => {
  const { 
    isSellerLive, 
    setIsSellerLive, 
    liveStreamProduct, 
    setLiveStreamProduct, 
    liveStreamComments, 
    addLiveComment, 
    formatPrice 
  } = useApp();

  const [useWebcam, setUseWebcam] = useState(false);
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [streamHeartCount, setStreamHeartCount] = useState(148);
  const [simulatedSales, setSimulatedSales] = useState(0);
  const [viewerCount, setViewerCount] = useState(0);
  const [sellerCommentText, setSellerCommentText] = useState('');
  const [liveHearts, setLiveHearts] = useState<number[]>([]);
  
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Manage webcam stream
  useEffect(() => {
    if (useWebcam && isSellerLive) {
      setWebcamError(null);
      
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true })
        .then((stream) => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            setWebcamActive(true);
          }
        })
        .catch((err) => {
          console.warn("Initial webcam + audio stream error, retrying with video only:", err);
          // Try video only as fallback
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
            .then((stream) => {
              if (videoRef.current) {
                videoRef.current.srcObject = stream;
                setWebcamActive(true);
              }
            })
            .catch((fallbackErr) => {
              console.error("Webcam stream error:", fallbackErr);
              setWebcamActive(false);
              setUseWebcam(false);
              if (fallbackErr.name === 'NotAllowedError' || fallbackErr.name === 'PermissionDeniedError' || fallbackErr.message?.includes('Permission denied')) {
                setWebcamError("Camera/Microphone permission was denied. Please allow camera and microphone access in your browser site settings, or try running the app in a new tab.");
              } else {
                setWebcamError(`Hardware error: ${fallbackErr.message || fallbackErr.name || 'Access failed'}. Using high-fidelity virtual studio backdrop.`);
              }
            });
        });
    } else {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
        setWebcamActive(false);
      }
    }

    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [useWebcam, isSellerLive]);

  // Scroll to bottom of chat on new comment
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [liveStreamComments]);

  // Simulate viewer behavior, hearts and comments when stream is live
  useEffect(() => {
    let interval: any;
    let heartInterval: any;
    let viewerInterval: any;

    if (isSellerLive) {
      setViewerCount(Math.floor(45 + Math.random() * 30));

      // Fluctuate viewers
      viewerInterval = setInterval(() => {
        setViewerCount(prev => {
          const change = Math.floor(Math.random() * 9) - 4;
          return Math.max(12, prev + change);
        });
      }, 5000);

      // Spawn periodic buyer questions & comments
      const simulatedUsers = [
        { name: 'Nikhil Shinde', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&fit=crop' },
        { name: 'Preeti Roy', avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&fit=crop' },
        { name: 'Kabir Batra', avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&fit=crop' },
        { name: 'Aisha Khan', avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&fit=crop' },
        { name: 'John Doe', avatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=100&fit=crop' }
      ];

      const productQuestions: Record<string, string[]> = {
        default: [
          "Is this item ready for shipping immediately?",
          "Wow, the design details are so exquisite!",
          "Do we get an invoice for corporate refunds?",
          "Can you explain the lifetime support?",
          "Placed an order just now! Thank you seller!",
          "Is there a bundle package available?"
        ],
        headphones: [
          "Does it support active noise cancellation in windy spots?",
          "How comfortable are the memory foam cups over 6 hours?",
          "Is there an EQ app for tuning the acoustics?",
          "Order placed! Can't wait for pure sound quality."
        ],
        keyboard: [
          "Are the keys hot-swappable with Cherry MX switches?",
          "How long does the battery last on a full USB-C charge?",
          "What material is the top-case frame made from?",
          "That sound is so satisfyingly mechanical!"
        ],
        mug: [
          "Is the stoneware glaze dishwasher and microwave safe?",
          "How well does the thick clay retain espresso heat?",
          "Are these individually hand-thrown on the wheel?",
          "The color speckling looks so rustic and premium!"
        ]
      };

      interval = setInterval(() => {
        const userObj = simulatedUsers[Math.floor(Math.random() * simulatedUsers.length)];
        let questions = productQuestions.default;
        
        if (liveStreamProduct) {
          const nameLower = liveStreamProduct.name.toLowerCase();
          if (nameLower.includes('headphone') || nameLower.includes('audio')) {
            questions = productQuestions.headphones;
          } else if (nameLower.includes('keyboard') || nameLower.includes('type')) {
            questions = productQuestions.keyboard;
          } else if (nameLower.includes('mug') || nameLower.includes('ceramic')) {
            questions = productQuestions.mug;
          }
        }

        const questionText = questions[Math.floor(Math.random() * questions.length)];
        
        addLiveComment({
          id: Date.now() + Math.random(),
          name: userObj.name,
          text: questionText,
          avatar: userObj.avatar
        });

        // Chance of simulated sale
        if (Math.random() > 0.65 && liveStreamProduct) {
          setSimulatedSales(prev => prev + 1);
          addLiveComment({
            id: Date.now() + Math.random(),
            name: 'AWF Notification',
            text: `🎉 ${userObj.name} purchased "${liveStreamProduct.name}" live!`,
            avatar: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=100&fit=crop',
            isNotification: true
          });
        }
      }, 7000);

      // Periodically trigger floating hearts
      heartInterval = setInterval(() => {
        setStreamHeartCount(prev => prev + Math.floor(Math.random() * 4) + 1);
        const id = Date.now();
        setLiveHearts(prev => [...prev, id]);
        setTimeout(() => {
          setLiveHearts(prev => prev.filter(h => h !== id));
        }, 1500);
      }, 2500);
    } else {
      setViewerCount(0);
    }

    return () => {
      clearInterval(interval);
      clearInterval(heartInterval);
      clearInterval(viewerInterval);
    };
  }, [isSellerLive, liveStreamProduct]);

  // Handle Starting the Stream
  const startStream = () => {
    if (products.length === 0) {
      alert("Please list at least one catalog product to demonstrate before going live!");
      return;
    }
    // Set first product as active showcase if none selected
    if (!liveStreamProduct) {
      setLiveStreamProduct(products[0]);
    }
    setIsSellerLive(true);
    addLiveComment({
      id: Date.now(),
      name: 'Stream Bot',
      text: '🔴 Live broadcast session initialized! Buyers can now see your live feed and place instant orders.',
      avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=100&fit=crop',
      isNotification: true
    });
  };

  // Handle Ending the Stream
  const stopStream = () => {
    setIsSellerLive(false);
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    setWebcamActive(false);
    setUseWebcam(false);
    setSimulatedSales(0);
    alert("Broadcast has ended successfully. Performance metrics saved to seller analytics.");
  };

  // Send merchant response chat
  const sendSellerComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellerCommentText.trim()) return;

    addLiveComment({
      id: Date.now(),
      name: 'Store Host (Seller)',
      text: sellerCommentText,
      avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&fit=crop',
      isMerchant: true
    });
    setSellerCommentText('');
  };

  const triggerHeartClick = () => {
    setStreamHeartCount(prev => prev + 1);
    const id = Date.now();
    setLiveHearts(prev => [...prev, id]);
    setTimeout(() => {
      setLiveHearts(prev => prev.filter(h => h !== id));
    }, 1500);
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-xl" id="seller-live-studio-comp">
      
      {/* Visual Header */}
      <div className="p-6 bg-radial-gradient from-red-500/10 via-transparent to-transparent border-b border-neutral-100 dark:border-neutral-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/10 text-red-500 text-[10px] font-mono font-bold uppercase tracking-widest border border-red-500/20">
            <Radio className="h-3 w-3 animate-pulse" />
            Live Shopping Broadcaster
          </div>
          <h3 className="text-base font-black font-sans uppercase tracking-tight text-neutral-900 dark:text-white">
            Sellers Demonstration Studio
          </h3>
          <p className="text-xs text-neutral-400">
            Showcase products live, answer real-time buyer questions, send likes, and drive instant storefront buyout conversions.
          </p>
        </div>

        {isSellerLive ? (
          <button
            onClick={stopStream}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer shadow-lg shadow-red-600/15"
          >
            <Square className="h-4 w-4" />
            End Live Broadcast
          </button>
        ) : (
          <button
            onClick={startStream}
            className="px-5 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer hover:opacity-90 shadow-lg"
          >
            <Play className="h-4 w-4 text-red-500 animate-pulse" />
            Go Live Now
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
        
        {/* Stream Visual Display Screen */}
        <div className="lg:col-span-7 bg-neutral-950 p-4 flex flex-col justify-between relative overflow-hidden select-none min-h-[320px]">
          {/* Heart Bubble Generator */}
          <div className="absolute right-4 bottom-20 flex flex-col gap-2 z-20 pointer-events-none">
            {liveHearts.map(id => (
              <span
                key={id}
                className="text-red-500 text-xl animate-ping absolute"
                style={{ bottom: `${(Date.now() - id) * 0.08}px`, opacity: (1500 - (Date.now() - id)) / 1500 }}
              >
                ❤️
              </span>
            ))}
          </div>

          {/* Header Widgets */}
          <div className="flex justify-between items-start z-10">
            <div className="flex flex-col gap-1.5">
              {isSellerLive ? (
                <span className="px-3 py-1 bg-red-600 text-white font-black font-mono text-[9px] rounded-full uppercase tracking-widest animate-pulse flex items-center gap-1.5 shadow-md">
                  <span className="h-1.5 w-1.5 bg-white rounded-full animate-ping" />
                  LIVE BROADCAST
                </span>
              ) : (
                <span className="px-3 py-1 bg-neutral-800 text-neutral-400 font-black font-mono text-[9px] rounded-full uppercase tracking-widest flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 bg-neutral-500 rounded-full" />
                  STUDIO OFFLINE
                </span>
              )}
            </div>

            {isSellerLive && (
              <div className="flex gap-2">
                <span className="px-2.5 py-1 bg-neutral-900/80 backdrop-blur text-neutral-200 text-[10px] font-mono rounded-xl flex items-center gap-1.5 border border-white/5">
                  <Users className="h-3.5 w-3.5 text-neutral-400" />
                  {viewerCount} watching
                </span>
                <span className="px-2.5 py-1 bg-neutral-900/80 backdrop-blur text-neutral-200 text-[10px] font-mono rounded-xl flex items-center gap-1.5 border border-white/5">
                  <Heart className="h-3.5 w-3.5 text-red-500 fill-red-500" />
                  {streamHeartCount}
                </span>
              </div>
            )}
          </div>

          {/* Video element representing live camera broadcast */}
          <div className="absolute inset-0 flex flex-col items-center justify-center z-0 px-6">
            {isSellerLive ? (
              useWebcam && webcamActive ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 w-full h-full object-cover transform scale-x-[-1]"
                />
              ) : (
                <div className="text-center space-y-4 max-w-sm mx-auto">
                  {webcamError ? (
                    <div className="bg-red-500/10 border border-red-500/30 p-4 rounded-2xl text-center space-y-2">
                      <p className="text-xs font-black text-red-500 uppercase tracking-wider font-mono flex items-center justify-center gap-1.5">
                        <VideoOff className="h-3.5 w-3.5" />
                        Camera Connection Blocked
                      </p>
                      <p className="text-[10px] text-neutral-300 leading-relaxed">{webcamError}</p>
                      <button 
                        onClick={() => setWebcamError(null)}
                        className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[9px] font-mono font-bold uppercase rounded-lg transition cursor-pointer"
                      >
                        Dismiss to Virtual Studio
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="relative flex items-center justify-center h-16 w-16 mx-auto">
                        <div className="absolute inset-0 bg-red-600/10 rounded-full animate-ping [animation-duration:2.5s]" />
                        <div className="absolute inset-3 bg-amber-500/15 rounded-full animate-ping [animation-duration:1.5s]" />
                        <Video className="h-7 w-7 text-neutral-500" />
                      </div>
                      <div>
                        <p className="text-xs font-black text-white uppercase tracking-wider font-mono">Simulated High-Quality Stream</p>
                        <p className="text-[10px] text-neutral-400 mt-1">Sellers can turn on camera below or showcase live digital render model.</p>
                      </div>
                    </>
                  )}
                </div>
              )
            ) : (
              <div className="text-center space-y-3 px-6">
                <div className="h-12 w-12 rounded-full bg-neutral-900/80 border border-neutral-800 flex items-center justify-center text-neutral-600 mx-auto">
                  <VideoOff className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-neutral-400 uppercase tracking-widest font-mono">Stream Standby Lobby</p>
                  <p className="text-[10px] text-neutral-500 mt-1 max-w-xs">Ready to connect. Pick a product from the list, configure camera details, and go live to demo your goods.</p>
                </div>
              </div>
            )}
          </div>

          {/* Active Demonstrated Product Overlay */}
          {isSellerLive && liveStreamProduct && (
            <div className="z-10 bg-neutral-900/95 backdrop-blur border border-white/10 p-3 rounded-2xl flex items-center justify-between gap-4 shadow-2xl animate-slide-up">
              <div className="flex items-center gap-2.5">
                <img src={liveStreamProduct.images[0]} alt={liveStreamProduct.name} className="h-11 w-11 rounded-lg object-cover bg-neutral-800" />
                <div className="min-w-0">
                  <p className="text-[10px] font-mono font-black text-amber-400 uppercase tracking-widest">SHOWCASING ITEM</p>
                  <p className="text-xs font-bold text-white truncate max-w-[150px] sm:max-w-[180px]">{liveStreamProduct.name}</p>
                  <p className="text-xs text-emerald-400 font-bold mt-0.5">{formatPrice(liveStreamProduct.price)}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={triggerHeartClick}
                  className="p-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl transition cursor-pointer"
                  title="Send Stream Love"
                >
                  ❤️
                </button>
                <div className="px-3 py-1.5 bg-emerald-500/15 border border-emerald-500/20 rounded-xl text-center">
                  <p className="text-[8px] font-mono font-black text-emerald-400 uppercase">Sales Live</p>
                  <p className="text-xs font-black text-white">{simulatedSales}</p>
                </div>
              </div>
            </div>
          )}

          {/* Hardware Camera toggler control bottom left */}
          {isSellerLive && (
            <div className="z-10 flex gap-2">
              <button
                onClick={() => setUseWebcam(!useWebcam)}
                className={`px-2.5 py-1.5 rounded-lg text-[9px] font-mono uppercase font-black tracking-wide cursor-pointer transition ${
                  useWebcam
                    ? 'bg-red-500 text-white border border-red-500/10'
                    : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-300 border border-white/5'
                }`}
              >
                {useWebcam ? 'Disconnect Camera' : 'Activate Webcam Video'}
              </button>
            </div>
          )}
        </div>

        {/* Chat, Interactive Reactions, and Product Selector Dashboard */}
        <div className="lg:col-span-5 bg-neutral-50 dark:bg-neutral-950/20 border-l border-neutral-100 dark:border-neutral-800 flex flex-col justify-between min-h-[320px]">
          
          {/* Top Panel: Product Picker */}
          <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-[10px] font-black font-mono uppercase tracking-widest text-neutral-400">Select Showcase Item</span>
              {isSellerLive && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </div>

            <select
              value={liveStreamProduct?.id || ''}
              onChange={(e) => {
                const selected = products.find(p => p.id === e.target.value);
                if (selected) setLiveStreamProduct(selected);
              }}
              disabled={!isSellerLive}
              className="w-full px-3 py-2 text-xs rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 focus:outline-hidden disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {products.map(p => (
                <option key={p.id} value={p.id}>{p.name} - {formatPrice(p.price)}</option>
              ))}
            </select>
          </div>

          {/* Chat Stream View */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[220px] lg:max-h-[280px]">
            {liveStreamComments.map((comment) => (
              <div 
                key={comment.id} 
                className={`flex gap-2 items-start animate-fade-in ${
                  comment.isMerchant ? 'flex-row-reverse' : ''
                }`}
              >
                <img src={comment.avatar} alt={comment.name} className="h-6 w-6 rounded-full object-cover shrink-0" />
                <div className={`p-2.5 rounded-2xl text-[11px] max-w-[85%] ${
                  comment.isNotification 
                    ? 'bg-amber-500/10 border border-amber-500/20 text-neutral-800 dark:text-amber-400 w-full'
                    : comment.isMerchant 
                      ? 'bg-neutral-900 text-white rounded-tr-none' 
                      : 'bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-tl-none shadow-xs'
                }`}>
                  <p className="font-bold text-[9px] flex items-center gap-1">
                    {comment.name}
                    {comment.isMerchant && (
                      <span className="px-1 py-0.2 bg-amber-500 text-neutral-950 text-[7px] uppercase font-black font-mono rounded">Host</span>
                    )}
                  </p>
                  <p className="mt-0.5 leading-relaxed">{comment.text}</p>
                </div>
              </div>
            ))}
            <div ref={chatBottomRef} />
          </div>

          {/* Bottom Chat Publisher */}
          <form onSubmit={sendSellerComment} className="p-3 border-t border-neutral-100 dark:border-neutral-800 flex gap-2 bg-white dark:bg-neutral-900">
            <input
              type="text"
              value={sellerCommentText}
              onChange={(e) => setSellerCommentText(e.target.value)}
              placeholder={isSellerLive ? "Reply to active buyers..." : "Standby (Go Live to chat)"}
              disabled={!isSellerLive}
              className="flex-1 px-3 py-2 text-xs rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 focus:outline-hidden disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!isSellerLive}
              className="px-3.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 rounded-xl font-bold text-xs flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>

        </div>

      </div>

    </div>
  );
};
