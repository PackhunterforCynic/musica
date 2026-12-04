import React, { useState, useRef, useEffect } from 'react';
import {
  GraduationCap,
  ScreenShare,
  Hand,
  HelpCircle,
  UserCheck,
  Mic,
  MicOff,
  LogOut,
  Monitor,
  Trash2,
  Plus,
  MessageSquare,
  Music,
  X,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useRoomStore } from '../../store/roomStore';
import { useIsMobileUI } from '../../store/uiStore';
import { WhiteboardStroke } from '@musica/shared';
import { StudioActivityPanel, ActivityTab } from './StudioActivityPanel';
import { DeviceAudioPanel } from './DeviceAudioPanel';

interface Student {
  identity: string;
  name: string;
  handRaised?: boolean;
}

interface ClassroomStageProps {
  isTeacher: boolean;
  teacherName: string;
  students: Student[];
  handRaised: boolean;
  hasLocalAudio?: boolean;
  isScreenSharing?: boolean;
  presentationStream?: MediaStream | null;
  studio?: any;
  onToggleMic?: () => void;
  onToggleScreenShare?: () => void;
  onToggleRaiseHand: () => void;
  onVotePoll?: (optionIndex: number) => void;
  onLeave?: () => void;
}

const PEN_COLORS = ['#8B5CF6', '#22D3EE', '#22C55E', '#F97316', '#EF4444', '#FFFFFF'];

export const ClassroomStage: React.FC<ClassroomStageProps> = ({
  isTeacher,
  teacherName,
  students,
  handRaised,
  hasLocalAudio = true,
  isScreenSharing = false,
  presentationStream,
  studio,
  onToggleMic,
  onToggleScreenShare,
  onToggleRaiseHand,
  onVotePoll,
  onLeave,
}) => {
  const isMobileUI = useIsMobileUI();
  const sharedNotes = useRoomStore((s) => s.sharedNotes);
  const whiteboardStrokes = useRoomStore((s) => s.whiteboardStrokes);
  const activePoll = useRoomStore((s) => s.activePoll);
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);

  const [activeTab, setActiveTab] = useState<'screen' | 'whiteboard' | 'notes'>('screen');
  const [penColor, setPenColor] = useState('#8B5CF6');
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptA, setPollOptA] = useState('');
  const [pollOptB, setPollOptB] = useState('');
  const [showChatSheet, setShowChatSheet] = useState(false);
  const [activityTab, setActivityTab] = useState<ActivityTab>('chat');
  const [mediaOpen, setMediaOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const activePointsRef = useRef<Array<{ x: number; y: number }>>([]);

  useEffect(() => {
    if (videoRef.current && presentationStream) {
      videoRef.current.srcObject = presentationStream;
      videoRef.current.play().catch(() => {});
    } else if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [presentationStream]);

  // Redraw collaborative whiteboard whenever strokes update
  useEffect(() => {
    if (activeTab !== 'whiteboard') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const drawStroke = (s: WhiteboardStroke) => {
      if (!s.points || s.points.length === 0) return;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * canvas.width, s.points[0].y * canvas.height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * canvas.width, s.points[i].y * canvas.height);
      }
      ctx.stroke();
    };

    whiteboardStrokes.forEach(drawStroke);
  }, [whiteboardStrokes, activeTab]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDrawingRef.current = true;
    activePointsRef.current = [getNormalizedPoint(e)];
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const pt = getNormalizedPoint(e);
    const pts = activePointsRef.current;
    const prev = pts[pts.length - 1];
    pts.push(pt);

    const ctx = canvasRef.current.getContext('2d');
    if (ctx && prev) {
      ctx.strokeStyle = penColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x * canvasRef.current.width, prev.y * canvasRef.current.height);
      ctx.lineTo(pt.x * canvasRef.current.width, pt.y * canvasRef.current.height);
      ctx.stroke();
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (activePointsRef.current.length > 0) {
      const stroke: WhiteboardStroke = {
        id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        points: activePointsRef.current,
        color: penColor,
        width: 3,
        authorName: localParticipant?.name || teacherName,
      };
      studio?.sendWhiteboardStroke?.(stroke);
    }
    activePointsRef.current = [];
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pollQuestion.trim() || !pollOptA.trim() || !pollOptB.trim()) return;
    studio?.createClassroomPoll?.(pollQuestion.trim(), [pollOptA.trim(), pollOptB.trim()]);
    setPollQuestion('');
    setPollOptA('');
    setPollOptB('');
    setShowPollForm(false);
  };

  const hasVoted = Boolean(
    activePoll?.voterIds && localParticipant?.id && activePoll.voterIds.includes(localParticipant.id)
  );
  const studentsWithHandRaised = students.filter((s) => s.handRaised);

  return (
    <div
      role="region"
      aria-label="Interactive Classroom Stage"
      className="h-full w-full flex flex-col bg-[#0B1020] text-slate-100 p-3 sm:p-4 pb-3 lg:pb-4 select-none overflow-hidden"
    >
      {/* Classroom Top Bar */}
      <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-white/8 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Badge variant="brand" size="sm">
            <GraduationCap className="w-3.5 h-3.5 mr-1" />
            Classroom
          </Badge>
          <div className="text-xs sm:text-sm text-slate-300 font-medium truncate">
            <span className="hidden sm:inline">Instructor: </span>
            <span className="text-white font-semibold">{teacherName}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="neutral" size="sm">
            <UserCheck className="w-3 h-3 mr-1" />
            {students.length}
          </Badge>

          {!isTeacher && (
            <Button
              variant={handRaised ? 'primary' : 'secondary'}
              size="sm"
              onClick={onToggleRaiseHand}
              leftIcon={<Hand className="w-3.5 h-3.5" />}
            >
              {handRaised ? 'Lower' : 'Raise'}
            </Button>
          )}

          {studio && (
            <button
              onClick={() => setShowChatSheet(true)}
              className="relative p-2 rounded-xl bg-[#151C2E] border border-white/10 text-slate-200"
              aria-label="Open class chat"
            >
              <MessageSquare className="w-4 h-4" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area (Scrollable on Mobile, Grid on Desktop) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-3 sm:gap-4 min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Presentation / Whiteboard / Notes Stage */}
        <div className="lg:col-span-3 flex flex-col min-h-[280px] lg:min-h-0 bg-[#151C2E] border border-white/8 rounded-2xl overflow-hidden shadow-xl">
          <div
            role="tablist"
            aria-label="Classroom View Tabs"
            className="h-11 px-3 bg-[#0B1020]/60 border-b border-white/8 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar shrink-0"
          >
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'screen', label: 'Screen / Stage' },
                  { id: 'whiteboard', label: 'Whiteboard' },
                  { id: 'notes', label: 'Lecture Notes' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`text-xs px-2.5 py-1.5 rounded-lg font-semibold shrink-0 transition-colors ${
                    activeTab === tab.id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Badge variant="live" size="sm">Live</Badge>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-4 relative overflow-hidden min-h-0">
            {activeTab === 'screen' &&
              (presentationStream ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={isTeacher}
                  className="w-full h-full object-contain rounded-xl"
                />
              ) : (
                <div className="text-center space-y-3 p-4">
                  <div className="w-16 h-16 rounded-2xl bg-violet-600/20 border border-violet-500/30 mx-auto flex items-center justify-center text-violet-400">
                    <ScreenShare className="w-8 h-8" />
                  </div>
                  <div className="text-sm sm:text-base font-semibold text-white">
                    Teacher Presentation Stage
                  </div>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-sm">
                    {isTeacher
                      ? 'Share your screen, switch to the collaborative Whiteboard, or stream lecture audio.'
                      : `Waiting for ${teacherName} to share a screen or start the whiteboard.`}
                  </p>
                  {isTeacher && onToggleScreenShare && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={onToggleScreenShare}
                      leftIcon={<Monitor className="w-4 h-4" />}
                    >
                      Share Screen to Students
                    </Button>
                  )}
                </div>
              ))}

            {activeTab === 'whiteboard' && (
              <div className="w-full h-full flex flex-col gap-2 min-h-[240px]">
                <div className="flex items-center justify-between gap-2 px-1 shrink-0">
                  <div className="flex items-center gap-1.5">
                    {PEN_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setPenColor(c)}
                        className={`w-5 h-5 rounded-full border-2 transition-transform ${
                          penColor === c ? 'border-white scale-125' : 'border-transparent opacity-70'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Color ${c}`}
                      />
                    ))}
                  </div>
                  {isTeacher && (
                    <button
                      onClick={() => studio?.clearWhiteboard?.()}
                      className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-bold flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                <div className="flex-1 rounded-xl bg-[#0B1020] border border-white/10 overflow-hidden relative min-h-[200px]">
                  <canvas
                    ref={canvasRef}
                    width={960}
                    height={540}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="w-full h-full touch-none cursor-crosshair block"
                  />
                </div>
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="w-full h-full flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{isTeacher ? 'Edit lecture notes (synced live to all students)' : `Live notes from ${teacherName}`}</span>
                  <span className="text-emerald-400 font-semibold">● Synced</span>
                </div>
                {isTeacher ? (
                  <textarea
                    value={sharedNotes}
                    onChange={(e) => studio?.updateNotes?.(e.target.value)}
                    placeholder="Write live lesson outline, key formulas, or assignments..."
                    className="flex-1 w-full p-3.5 rounded-xl bg-[#0B1020] border border-white/10 text-xs sm:text-sm text-slate-200 font-mono focus:outline-none focus:border-violet-500 resize-none"
                  />
                ) : (
                  <div className="flex-1 w-full p-4 rounded-xl bg-[#0B1020] border border-white/10 text-xs sm:text-sm text-slate-200 font-mono whitespace-pre-wrap overflow-y-auto">
                    {sharedNotes || 'No lecture notes posted yet.'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Raised Hands & Live Quiz Poll */}
        <div className="flex flex-col gap-3 min-h-0">
          {/* Hand Raise Queue */}
          <div className="p-3 bg-[#151C2E] border border-white/8 rounded-xl shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Raised Hands ({studentsWithHandRaised.length})
              </span>
              <Hand className="w-3.5 h-3.5 text-amber-400" />
            </div>

            {studentsWithHandRaised.length === 0 ? (
              <div className="text-xs text-slate-400 py-1">No pending questions.</div>
            ) : (
              <div className="space-y-1.5 max-h-24 overflow-y-auto">
                {studentsWithHandRaised.map((student) => (
                  <div
                    key={student.identity}
                    className="p-1.5 rounded bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-xs"
                  >
                    <span className="text-amber-200 truncate">{student.name}</span>
                    {isTeacher && <span className="text-amber-400 font-semibold">Waiting</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Dynamic Poll */}
          <div className="p-3 bg-[#151C2E] border border-white/8 rounded-xl flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
                <span>Live Quiz Poll</span>
              </span>
              {isTeacher && (
                <button
                  onClick={() => setShowPollForm((v) => !v)}
                  className="px-2 py-0.5 rounded bg-violet-600/25 text-violet-300 text-[11px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>New</span>
                </button>
              )}
            </div>

            {showPollForm && isTeacher ? (
              <form onSubmit={handleCreatePoll} className="space-y-2">
                <input
                  type="text"
                  placeholder="Poll question..."
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B1020] border border-white/10 text-xs text-white"
                  required
                />
                <input
                  type="text"
                  placeholder="Option A"
                  value={pollOptA}
                  onChange={(e) => setPollOptA(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B1020] border border-white/10 text-xs text-white"
                  required
                />
                <input
                  type="text"
                  placeholder="Option B"
                  value={pollOptB}
                  onChange={(e) => setPollOptB(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B1020] border border-white/10 text-xs text-white"
                  required
                />
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-lg bg-violet-600 text-white text-xs font-bold"
                >
                  Launch Poll
                </button>
              </form>
            ) : activePoll ? (
              <div className="space-y-2">
                <div className="text-xs sm:text-sm text-white font-semibold">{activePoll.question}</div>
                <div className="space-y-1.5">
                  {activePoll.options.map((opt, idx) => (
                    <button
                      key={idx}
                      onClick={() => !hasVoted && onVotePoll?.(idx)}
                      disabled={hasVoted}
                      className="w-full p-2 rounded-lg bg-[#0B1020] border border-white/10 hover:border-violet-500/40 text-left text-xs flex items-center justify-between disabled:opacity-80"
                    >
                      <span className="truncate pr-2">{opt}</span>
                      <span className="font-mono text-cyan-300 font-bold tabular-nums">
                        {activePoll.votes?.[idx] || 0}
                      </span>
                    </button>
                  ))}
                </div>
                {hasVoted && (
                  <div className="text-[11px] text-emerald-400 text-center font-medium">
                    Vote recorded live!
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-400 py-4">
                {isTeacher
                  ? 'Click "New" above to launch a live quiz poll for your students.'
                  : 'No active quiz poll right now.'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <div
        className={`${
          isMobileUI
            ? 'mt-2 bg-[#0B101E]/95 backdrop-blur-xl border-t border-white/10 px-3 py-2.5 pb-safe -mx-3 -mb-3 sm:-mx-4 sm:-mb-4'
            : 'mt-3 pt-2 border-t border-white/8'
        } flex items-center justify-center flex-wrap gap-2.5 shrink-0`}
      >
        {onToggleMic && (
          <Button
            variant={hasLocalAudio ? 'secondary' : 'danger'}
            size="sm"
            onClick={onToggleMic}
            leftIcon={hasLocalAudio ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          >
            {hasLocalAudio ? 'Mute' : 'Unmute'}
          </Button>
        )}

        {isTeacher && onToggleScreenShare && (
          <Button
            variant={isScreenSharing ? 'primary' : 'secondary'}
            size="sm"
            onClick={onToggleScreenShare}
            leftIcon={<Monitor className="w-3.5 h-3.5" />}
          >
            {isScreenSharing ? 'Stop Screen' : 'Screen'}
          </Button>
        )}

        {isTeacher && studio && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setMediaOpen(true)}
            leftIcon={<Music className="w-3.5 h-3.5 text-cyan-400" />}
          >
            Audio
          </Button>
        )}

        {onLeave && (
          <Button
            variant="danger"
            size="sm"
            onClick={onLeave}
            leftIcon={<LogOut className="w-3.5 h-3.5" />}
          >
            Leave
          </Button>
        )}
      </div>

      {/* Chat & People Drawer */}
      {showChatSheet && studio && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end lg:items-center lg:justify-end">
          <div className="w-full lg:w-96 h-[78vh] lg:h-full rounded-t-3xl lg:rounded-none bg-[#0A0F1D] border-t lg:border-l border-white/15 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between bg-[#0B101E]">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Classroom Activity
              </span>
              <button onClick={() => setShowChatSheet(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <StudioActivityPanel
              activeTab={activityTab}
              onTabChange={setActivityTab}
              studio={studio}
              onCloseMobile={() => setShowChatSheet(false)}
            />
          </div>
        </div>
      )}

      {studio && (
        <DeviceAudioPanel
          isOpen={mediaOpen}
          initialTab="audio-file"
          onClose={() => setMediaOpen(false)}
          studio={studio}
        />
      )}
    </div>
  );
};
