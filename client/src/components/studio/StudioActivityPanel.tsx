import React, { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Users,
  Folder,
  FileText,
  ListMusic,
  Send,
  Smile,
  Crown,
  Mic,
  MicOff,
  Share2,
  ExternalLink,
  Paperclip,
  Download,
  UserX,
  Ban,
  ShieldCheck,
  Radio,
} from 'lucide-react';
import { useRoomStore, useIsHost } from '../../store/roomStore';
import { CollaborativeQueue } from './CollaborativeQueue';
import { notificationService } from '../../services/NotificationService';
import { SharedFileMeta } from '@musica/shared';

export type ActivityTab = 'chat' | 'participants' | 'queue' | 'files' | 'notes';

interface StudioActivityPanelProps {
  activeTab: ActivityTab;
  onTabChange: (tab: ActivityTab) => void;
  studio: any;
  searchQuery?: string;
  onTriggerReaction?: (emoji: string) => void;
  onCloseMobile?: () => void;
}

const QUICK_EMOJIS = ['❤️', '🔥', '👏', '🥳', '👍', '🎉', '💜'];

export const StudioActivityPanel: React.FC<StudioActivityPanelProps> = ({
  activeTab,
  onTabChange,
  studio,
  searchQuery = '',
  onTriggerReaction,
  onCloseMobile,
}) => {
  const room = useRoomStore((s) => s.room);
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const participants = useRoomStore((s) => s.participants);
  const pendingJoinRequests = useRoomStore((s) => s.pendingJoinRequests);
  const chatMessages = useRoomStore((s) => s.chatMessages);
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);
  const queue = useRoomStore((s) => s.queue);
  const sharedNotes = useRoomStore((s) => s.sharedNotes);
  const sharedFiles = useRoomStore((s) => s.sharedFiles);
  const isHost = useIsHost();

  const [chatInput, setChatInput] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const localName = localParticipant?.name || 'You';
  const normalizedSearch = searchQuery.trim().toLowerCase();

  useEffect(() => {
    if (activeTab === 'chat') {
      useRoomStore.getState().clearUnreadCount();
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }
  }, [chatMessages, activeTab]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    studio.sendChatMessage?.(chatInput.trim());
    setChatInput('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const sizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    const buildAndShare = (dataUrl?: string) => {
      const meta: SharedFileMeta = {
        id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        size: sizeStr,
        mimeType: file.type,
        dataUrl,
        uploadedBy: localName,
        timestamp: new Date().toISOString(),
      };
      studio.shareFile?.(meta);
      studio.sendChatMessage?.(`📎 Shared file: ${file.name} (${sizeStr})`);
    };

    if (file.size <= 1_000_000) {
      const reader = new FileReader();
      reader.onload = () => buildAndShare(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => buildAndShare(undefined);
      reader.readAsDataURL(file);
    } else {
      notificationService.showToast(
        'File metadata shared (files >1 MB share notice only without cloud bucket)',
        'info'
      );
      buildAndShare(undefined);
    }
    e.target.value = '';
  };

  const handleDownloadFile = (f: SharedFileMeta) => {
    if (f.dataUrl) {
      const a = document.createElement('a');
      a.href = f.dataUrl;
      a.download = f.name;
      a.click();
    } else if (f.url) {
      window.open(f.url, '_blank');
    } else {
      notificationService.showToast('File exceeded 1 MB inline limit and has no download payload.', 'warning');
    }
  };

  const filteredParticipants = normalizedSearch
    ? participants.filter((p) => p.name.toLowerCase().includes(normalizedSearch))
    : participants;

  const filteredMessages = normalizedSearch
    ? chatMessages.filter(
        (m) =>
          m.text.toLowerCase().includes(normalizedSearch) ||
          m.senderName.toLowerCase().includes(normalizedSearch)
      )
    : chatMessages;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0A0F1D]">
      {/* Tab Bar */}
      <div className="grid grid-cols-5 gap-1 p-2.5 border-b border-white/6 bg-[#0B101E] shrink-0">
        {[
          { id: 'chat' as const, label: 'Chat', icon: MessageSquare, badge: unreadChatCount },
          { id: 'participants' as const, label: `People`, icon: Users, badge: pendingJoinRequests.length },
          { id: 'queue' as const, label: 'Queue', icon: ListMusic, badge: queue.length },
          { id: 'files' as const, label: 'Files', icon: Folder, badge: sharedFiles.length },
          { id: 'notes' as const, label: 'Notes', icon: FileText, badge: 0 },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onTabChange(t.id)}
              className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-xl text-[10px] font-bold transition-all ${
                active
                  ? 'bg-violet-600/25 text-violet-300 border border-violet-500/35 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/4'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{t.label}</span>
              {t.badge > 0 && (
                <span className="absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-violet-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHAT */}
      {activeTab === 'chat' && (
        <div className="flex-1 flex flex-col justify-between min-h-0">
          <div ref={chatScrollRef} className="flex-1 p-4 space-y-3.5 overflow-y-auto">
            {filteredMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-slate-500">
                <MessageSquare className="w-8 h-8 text-slate-600" />
                <p className="text-sm font-semibold text-slate-400">No messages yet</p>
                <p className="text-[11px] leading-relaxed">
                  Say hello, drop a link, or share a reaction with the room.
                </p>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isSelf = msg.senderName === localName;
                const hasUrl = msg.text.match(/(https?:\/\/[^\s]+)/g);

                return (
                  <div key={msg.id} className="flex items-start space-x-2.5">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                        isSelf ? 'bg-violet-600 text-white' : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {msg.senderName.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-white">{msg.senderName}</span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div
                        className={`p-2.5 rounded-2xl text-xs leading-relaxed ${
                          isSelf
                            ? 'bg-gradient-to-r from-violet-600/30 to-indigo-600/30 border border-violet-500/40 text-slate-100'
                            : 'bg-[#13192B] border border-white/6 text-slate-200'
                        }`}
                      >
                        <p className="break-words">{msg.text}</p>
                        {hasUrl && (
                          <div
                            onClick={() => window.open(hasUrl[0], '_blank')}
                            className="mt-2 p-2 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between cursor-pointer hover:bg-black/60"
                          >
                            <div className="flex items-center space-x-2 truncate">
                              <Share2 className="w-3 h-3 text-violet-400 shrink-0" />
                              <span className="text-[10px] font-mono text-violet-300 truncate">
                                {hasUrl[0]}
                              </span>
                            </div>
                            <ExternalLink className="w-3 h-3 text-slate-400 shrink-0 ml-1" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSendMessage} className="p-3 border-t border-white/6 bg-[#0A0F1D] relative">
            {showEmojis && (
              <div className="absolute bottom-14 left-3 p-2 rounded-2xl bg-[#13192B] border border-white/15 shadow-2xl flex items-center gap-1.5 z-30">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      if (onTriggerReaction) onTriggerReaction(em);
                      else setChatInput((p) => p + em);
                      setShowEmojis(false);
                    }}
                    className="text-lg p-1 hover:scale-125 transition-transform"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center bg-[#13192B] border border-white/8 rounded-2xl px-2 py-1 focus-within:border-violet-500/50">
              <button
                type="button"
                onClick={() => setShowEmojis(!showEmojis)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <Smile className="w-4 h-4" />
              </button>
              <input
                type="text"
                placeholder="Send a message..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="flex-1 bg-transparent px-2 py-2 text-xs text-white placeholder-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="w-8 h-8 rounded-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: PARTICIPANTS & MODERATION */}
      {activeTab === 'participants' && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {/* Host Room Admission Setting */}
          {isHost && (
            <label className="p-3 rounded-2xl bg-[#13192B] border border-white/8 flex items-center justify-between cursor-pointer">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />
                  <span>Waiting Room Lobby</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Require host approval before new guests join
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(room?.settings?.requireApprovalToJoin)}
                onChange={(e) =>
                  studio.updateRoomSettings?.({ requireApprovalToJoin: e.target.checked })
                }
                className="w-4 h-4 accent-violet-500"
              />
            </label>
          )}

          {/* Waiting Room Queue */}
          {isHost && pendingJoinRequests.length > 0 && (
            <div className="space-y-2 pt-1">
              <span className="text-[10px] font-bold uppercase text-amber-400 tracking-wider">
                Waiting Room ({pendingJoinRequests.length})
              </span>
              {pendingJoinRequests.map((req) => (
                <div
                  key={req.socketId}
                  className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-bold text-white truncate">{req.name}</span>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      onClick={() => studio.denyUser?.(req.socketId)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-slate-800 text-slate-300"
                    >
                      Decline
                    </button>
                    <button
                      onClick={() => studio.admitUser?.(req.socketId)}
                      className="px-3 py-1 rounded-lg text-[10px] font-bold bg-violet-600 text-white"
                    >
                      Admit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Active Roster */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
              Participants ({filteredParticipants.length || 1})
            </span>

            {filteredParticipants.map((p) => {
              const isUserHost = p.role === 'owner' || p.role === 'host';
              const isSelf = p.id === localParticipant?.id;

              return (
                <div
                  key={p.id}
                  className="p-3 rounded-2xl bg-[#13192B] border border-white/6 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-violet-600/20 text-violet-300 font-bold text-xs flex items-center justify-center shrink-0">
                        {p.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {p.name} {isSelf ? '(You)' : ''}
                          </span>
                          {isUserHost && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-[10px] text-slate-400 capitalize">
                          {p.role} {p.handRaised ? '• ✋ Hand Raised' : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1.5 shrink-0">
                      {p.hasMic ? (
                        <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 text-rose-400" />
                      )}
                    </div>
                  </div>

                  {/* Host Moderation Actions */}
                  {isHost && !isSelf && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/5">
                      {p.role !== 'speaker' && !isUserHost && (
                        <button
                          onClick={() => studio.promotePodcastSpeaker?.(p.id)}
                          className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[10px] font-bold flex items-center gap-1"
                        >
                          <Radio className="w-3 h-3" />
                          <span>Promote Speaker</span>
                        </button>
                      )}
                      <button
                        onClick={() => studio.transferHost?.(p.id)}
                        className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[10px] font-bold flex items-center gap-1"
                      >
                        <Crown className="w-3 h-3" />
                        <span>Make Host</span>
                      </button>
                      <button
                        onClick={() => studio.kickUser?.(p.id)}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-600/30 text-slate-300 hover:text-rose-300 text-[10px] font-bold flex items-center gap-1"
                      >
                        <UserX className="w-3 h-3" />
                        <span>Kick</span>
                      </button>
                      <button
                        onClick={() => studio.banUser?.(p.id)}
                        className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white text-[10px] font-bold flex items-center gap-1"
                      >
                        <Ban className="w-3 h-3" />
                        <span>Ban</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: COLLABORATIVE MUSIC QUEUE */}
      {activeTab === 'queue' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <CollaborativeQueue
            onAddToQueue={(track) => {
              studio.addToQueue?.(track);
              if (onCloseMobile && track.streamId) {
                // Keep drawer open for browsing unless skipped
              }
            }}
            onVote={(itemId) => studio.voteQueueItem?.(itemId)}
            onRemove={(itemId) => studio.removeFromQueue?.(itemId)}
            onSkip={() => studio.skipQueueTrack?.()}
          />
        </div>
      )}

      {/* TAB 4: SYNCED FILES */}
      {activeTab === 'files' && (
        <div className="flex-1 p-4 overflow-y-auto space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
              Synced Room Files ({sharedFiles.length})
            </span>
          </div>

          <label className="w-full py-2.5 rounded-xl border border-dashed border-white/20 text-xs text-slate-300 hover:text-white flex items-center justify-center space-x-1.5 cursor-pointer hover:border-violet-500/50 transition-colors bg-[#13192B]/60">
            <Paperclip className="w-3.5 h-3.5 text-violet-400" />
            <span>Share File with Room (&lt; 1 MB direct transfer)</span>
            <input type="file" onChange={handleFileUpload} className="hidden" />
          </label>

          {sharedFiles.length === 0 ? (
            <div className="p-6 text-center text-slate-500 space-y-2">
              <Folder className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">No files shared yet</p>
            </div>
          ) : (
            sharedFiles.map((f) => (
              <div
                key={f.id}
                className="p-3 rounded-2xl bg-[#13192B] border border-white/6 flex items-center justify-between gap-2"
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-violet-600/20 text-violet-400 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-white block truncate">{f.name}</span>
                    <span className="text-[10px] text-slate-400">
                      {f.size} • {f.uploadedBy}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => handleDownloadFile(f)}
                  className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-violet-600/20 hover:bg-violet-600 text-violet-300 hover:text-white flex items-center gap-1 shrink-0 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>Save</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: REAL-TIME SYNCED NOTES */}
      {activeTab === 'notes' && (
        <div className="flex-1 p-4 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
              Live Synced Room Notes
            </span>
            <span className="text-[10px] text-emerald-400 font-semibold">● Real-time sync</span>
          </div>
          <textarea
            value={sharedNotes}
            onChange={(e) => studio.updateNotes?.(e.target.value)}
            placeholder="Type collaborative room notes, timestamps, agenda items — everyone in the room sees updates live..."
            className="flex-1 w-full p-3 rounded-2xl bg-[#13192B] border border-white/6 text-xs text-slate-200 focus:outline-none focus:border-violet-500/50 resize-none font-mono leading-relaxed"
          />
        </div>
      )}
    </div>
  );
};
