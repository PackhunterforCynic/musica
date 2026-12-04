import { Server, Socket } from 'socket.io';
import {
  SOCKET_EVENTS,
  SessionsFileSchema,
  ChatMessage,
  EmojiReaction,
  UserRole,
  RoomsFileSchema,
  ParticipantsFileSchema,
} from '@musica/shared';
import { roomService } from '../services/RoomService';
import { participantService } from '../services/ParticipantService';
import { storageService } from '../services/StorageService';
import { loggerService } from '../services/LoggerService';
import { queueService } from '../services/QueueService';
import { liveKitService } from '../services/LiveKitService';
import { limitsConfig } from '../config/limits';
import { sanitizeText } from '../utils/security';

interface SocketData {
  roomId: string;
  userName: string;
  role: UserRole;
}

export class SocketService {
  private io?: Server;
  // Track recovery timeouts in memory by roomId -> Timer
  private recoveryTimers: Map<string, NodeJS.Timeout> = new Map();
  // Track pending audience join requests by roomId -> Map<socketId, requestInfo>
  private pendingJoinRequests: Map<string, Map<string, { socket: Socket; userName: string; password?: string; timestamp: string }>> = new Map();

  public initialize(io: Server): void {
    this.io = io;
    io.on('connection', (socket: Socket) => this.handleConnection(socket));
    console.log('[SocketService] Real-time signaling server attached.');
  }

  private handleConnection(socket: Socket): void {
    console.log(`[Socket] New connection established: ${socket.id}`);

    // JOIN ROOM
    socket.on(SOCKET_EVENTS.JOIN_ROOM, async (payload: { roomId: string; name: string; password?: string; hostAuthToken?: string }) => {
      try {
        const roomId = payload.roomId.trim().toUpperCase();
        const userName = payload.name.trim();

        // 1. Check if room is recovering from host disconnect
        const sessions = await storageService.readJson<SessionsFileSchema>('sessions.json');
        const recoveringInfo = sessions.recoveringRooms[roomId];
        const rawRooms = await storageService.readJson<RoomsFileSchema>('rooms.json');
        const rawRoom = rawRooms.rooms[roomId];
        let role: UserRole = 'audience';

        const matchesHostToken = Boolean(
          payload.hostAuthToken &&
            rawRoom?.hostAuthToken &&
            payload.hostAuthToken === rawRoom.hostAuthToken
        );

        if (recoveringInfo) {
          // If the returning user is the host reconnecting within 60s
          if (matchesHostToken || recoveringInfo.previousHostName.toLowerCase() === userName.toLowerCase()) {
            role = 'host';
            await this.cancelHostRecovery(roomId);
            socket.emit(SOCKET_EVENTS.HOST_RECOVERED_SUCCESS, { roomId });
            this.io?.to(roomId).emit(SOCKET_EVENTS.HOST_RECOVERED_SUCCESS, { roomId });
            await loggerService.logEvent('HOST_RECOVERED', { roomId, userId: socket.id, userName });
          }
        } else {
          // Normal join: check if this is host (matches hostAuthToken or hostName from room creation)
          const roomDetails = await roomService.getRoom(roomId);
          if (matchesHostToken || roomDetails.room.hostName.toLowerCase() === userName.toLowerCase()) {
            role = 'host';
          }
        }

        // Validate credentials & ban state
        const roomData = await roomService.validateJoin({ roomId, userName, password: payload.password });

        const isPeerToPeerRoom =
          roomData.roomType === 'private' ||
          roomData.roomType === 'couple' ||
          roomData.roomType === 'remote-support' ||
          roomData.roomType === 'remote_support';

        // Only require waiting room approval if explicitly configured in room settings
        const requireApproval = roomData.settings?.requireApprovalToJoin === true;

        if (role !== 'host' && requireApproval) {
          // AUDIENCE WAITING ROOM APPROVAL
          if (!this.pendingJoinRequests.has(roomId)) {
            this.pendingJoinRequests.set(roomId, new Map());
          }
          const timestamp = new Date().toISOString();
          this.pendingJoinRequests.get(roomId)!.set(socket.id, {
            socket,
            userName,
            password: payload.password,
            timestamp,
          });

          socket.emit(SOCKET_EVENTS.JOIN_REQUEST_SUBMITTED, {
            roomName: roomData.roomName,
            hostName: roomData.hostName,
          });

          const hostSocketId = roomData.hostId;
          if (hostSocketId && this.io) {
            this.io.to(hostSocketId).emit(SOCKET_EVENTS.JOIN_REQUEST_RECEIVED, {
              socketId: socket.id,
              name: userName,
              timestamp,
            });
          } else {
            this.io?.to(roomId).emit(SOCKET_EVENTS.JOIN_REQUEST_RECEIVED, {
              socketId: socket.id,
              name: userName,
              timestamp,
            });
          }
          console.log(`[SocketService] User ${userName} (${socket.id}) placed in waiting room for room ${roomId}`);
          return;
        }

        // In 1:1 and remote-support rooms, assign peer as speaker so both can speak & share
        const effectiveRole: UserRole = isPeerToPeerRoom && role !== 'host' ? 'speaker' : role;

        // Register participant with roomType-aware permissions
        const participant = await participantService.addParticipant({
          socketId: socket.id,
          roomId,
          name: userName,
          role: effectiveRole,
          roomType: roomData.roomType,
        });

        // Store session info on socket object
        (socket.data as SocketData) = { roomId, userName, role: effectiveRole };

        socket.join(roomId);

        // Fetch current roster, queue and active track
        const roster = await participantService.getParticipantsInRoom(roomId);
        const currentQueue = await queueService.getQueue(roomId);
        const currentTrack = await queueService.getCurrentTrack(roomId);

        // Generate LiveKit token for SFU media transport
        let livekitTokenData = undefined;
        try {
          livekitTokenData = await liveKitService.generateToken({
            roomId,
            participantIdentity: socket.id,
            participantName: userName,
            role: effectiveRole,
            roomType: roomData.roomType,
          });
        } catch (lkErr: any) {
          console.warn(`[SocketService] LiveKit token generation warning for ${userName}:`, lkErr?.message);
        }

        // Merge live roster into room data so the client's room.participants is always accurate
        const roomWithParticipants = { ...roomData, participants: roster };

        // Notify connecting client of successful join
        socket.emit(SOCKET_EVENTS.ROOM_JOINED_SUCCESS, {
          room: roomWithParticipants,
          localParticipant: participant,
          participants: roster,
          isRecovering: !!recoveringInfo && role !== 'host',
          queue: currentQueue,
          currentTrack,
          livekit: livekitTokenData,
        });

        // Broadcast new arrival to everyone else in room
        socket.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_JOINED, { participant });

        // If host joined while audience was waiting, notify them
        if (role === 'host' && roomData.screenShareState !== 'Idle') {
          socket.to(roomId).emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_UPDATED, { state: roomData.screenShareState });
        }
      } catch (err: any) {
        console.error(`[Socket] Join error for ${socket.id}:`, err);
        socket.emit(SOCKET_EVENTS.ERROR_NOTIFICATION, { message: err.message || 'Failed to join room' });
      }
    });

    // PRESENCE UPDATE (Speaking, Muted, Away, Mic/Camera state)
    socket.on(SOCKET_EVENTS.PRESENCE_UPDATE, async (payload: { status?: any; hasMic?: boolean; hasCamera?: boolean }) => {
      const { roomId } = (socket.data as SocketData) || {};
      if (!roomId) return;
      const updated = await participantService.updatePresence(socket.id, {
        status: payload.status,
        hasMic: payload.hasMic,
        hasCamera: payload.hasCamera,
      });
      if (updated) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_UPDATED, { participant: updated });
      }
    });

    // CHAT MESSAGE
    socket.on(SOCKET_EVENTS.CHAT_SEND, async (payload: { text: string }) => {
      const { roomId, userName, role } = socket.data as SocketData;
      if (!roomId || !payload.text?.trim()) return;

      const chatMsg: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        roomId,
        senderId: socket.id,
        senderName: userName || 'Anonymous',
        senderRole: role || 'audience',
        text: sanitizeText(payload.text.slice(0, 500)), // XSS Sanitization & length bound
        timestamp: new Date().toISOString(),
      };

      this.io?.to(roomId).emit(SOCKET_EVENTS.CHAT_RECEIVE, { message: chatMsg });
      await loggerService.logEvent('CHAT', { roomId, userId: socket.id, userName, details: { textLength: chatMsg.text.length } });
    });

    // EMOJI REACTION
    socket.on(SOCKET_EVENTS.REACTION_SEND, async (payload: { emoji: string }) => {
      const { roomId, userName } = socket.data as SocketData;
      if (!roomId || !payload.emoji) return;

      const reaction: EmojiReaction = {
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        roomId,
        senderId: socket.id,
        senderName: userName || 'Anonymous',
        emoji: payload.emoji,
        timestamp: new Date().toISOString(),
      };

      this.io?.to(roomId).emit(SOCKET_EVENTS.REACTION_RECEIVE, { reaction });
      await loggerService.logEvent('REACTION', { roomId, userId: socket.id, userName, details: { emoji: payload.emoji } });
    });

    // YOUTUBE SHARE & SYNCHRONIZATION
    socket.on(SOCKET_EVENTS.YOUTUBE_SHARE_START, async (payload: { videoId: string }) => {
      const { roomId, role } = socket.data as SocketData;
      if (!roomId || role !== 'host' || !payload.videoId) return;

      const now = Date.now();
      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].youtubeVideoId = payload.videoId;
          data.rooms[roomId].youtubeCurrentTime = 0;
          data.rooms[roomId].youtubeIsPlaying = true;
          data.rooms[roomId].youtubeUpdatedAt = now;
        }
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.YOUTUBE_SHARE_STARTED, {
        videoId: payload.videoId,
        currentTime: 0,
        isPlaying: true,
        timestamp: now,
      });
    });

    socket.on(SOCKET_EVENTS.YOUTUBE_SHARE_STOP, async () => {
      const { roomId, role } = socket.data as SocketData;
      if (!roomId || role !== 'host') return;

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].youtubeVideoId = null;
          data.rooms[roomId].youtubeCurrentTime = 0;
          data.rooms[roomId].youtubeIsPlaying = false;
          data.rooms[roomId].youtubeUpdatedAt = 0;
        }
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.YOUTUBE_SHARE_STOPPED, {});
    });

    socket.on(SOCKET_EVENTS.YOUTUBE_SYNC_STATE, async (payload: { videoId: string; currentTime: number; isPlaying: boolean }) => {
      const { roomId, role } = socket.data as SocketData;
      if (!roomId || role !== 'host' || !payload.videoId) return;

      const now = Date.now();
      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].youtubeVideoId = payload.videoId;
          data.rooms[roomId].youtubeCurrentTime = payload.currentTime;
          data.rooms[roomId].youtubeIsPlaying = payload.isPlaying;
          data.rooms[roomId].youtubeUpdatedAt = now;
        }
      });

      socket.to(roomId).emit(SOCKET_EVENTS.YOUTUBE_SYNC_UPDATED, {
        videoId: payload.videoId,
        currentTime: payload.currentTime,
        isPlaying: payload.isPlaying,
        timestamp: now,
      });
    });

    // COLLABORATIVE MUSIC QUEUE
    socket.on(SOCKET_EVENTS.QUEUE_ADD, async (payload: { track: any }) => {
      const { roomId, userName } = socket.data as SocketData;
      if (!roomId || !payload.track?.title) return;

      const result = await queueService.addToQueue(roomId, payload.track, {
        id: socket.id,
        name: userName || 'Anonymous',
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.QUEUE_UPDATED, {
        queue: result.queue,
        action: 'added',
        item: result.item,
      });
    });

    socket.on(SOCKET_EVENTS.QUEUE_VOTE, async (payload: { itemId: string }) => {
      const { roomId } = socket.data as SocketData;
      if (!roomId || !payload.itemId) return;

      const result = await queueService.voteTrack(roomId, payload.itemId, socket.id);
      this.io?.to(roomId).emit(SOCKET_EVENTS.QUEUE_UPDATED, {
        queue: result.queue,
        action: 'voted',
        item: result.updatedItem,
      });
    });

    socket.on(SOCKET_EVENTS.QUEUE_REMOVE, async (payload: { itemId: string }) => {
      const { roomId, role } = socket.data as SocketData;
      if (!roomId || !payload.itemId) return;
      if (role !== 'host' && role !== 'moderator' && role !== 'dj') return;

      const result = await queueService.removeFromQueue(roomId, payload.itemId);
      this.io?.to(roomId).emit(SOCKET_EVENTS.QUEUE_UPDATED, {
        queue: result.queue,
        action: 'removed',
        itemId: payload.itemId,
      });
    });

    socket.on(SOCKET_EVENTS.QUEUE_SKIP, async () => {
      const { roomId, role } = socket.data as SocketData;
      if (!roomId) return;
      if (role !== 'host' && role !== 'dj') return;

      const result = await queueService.popNextTrack(roomId);
      this.io?.to(roomId).emit(SOCKET_EVENTS.QUEUE_TRACK_STARTED, {
        currentTrack: result.nextTrack,
        queue: result.queue,
      });

      // If next track is a YouTube stream, synchronize automatically
      if (result.nextTrack?.track?.streamId) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.YOUTUBE_SHARE_STARTED, {
          videoId: result.nextTrack.track.streamId,
          currentTime: 0,
          isPlaying: true,
          timestamp: Date.now(),
        });
      }
    });

    socket.on(SOCKET_EVENTS.QUEUE_REORDER, async (payload: { itemIds: string[] }) => {
      const { roomId, role } = socket.data as SocketData;
      if (!roomId || !Array.isArray(payload.itemIds)) return;
      if (role !== 'host' && role !== 'dj') return;

      const reordered = await queueService.reorderQueue(roomId, payload.itemIds);
      this.io?.to(roomId).emit(SOCKET_EVENTS.QUEUE_UPDATED, {
        queue: reordered,
        action: 'reordered',
      });
    });

    // RAISE / LOWER HAND
    socket.on(SOCKET_EVENTS.RAISE_HAND, async () => {
      const { roomId } = socket.data as SocketData;
      if (!roomId) return;
      const updated = await participantService.setHandRaised(socket.id, roomId, true);
      if (updated) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.HAND_STATE_CHANGED, { participant: updated, raised: true });
      }
    });

    socket.on(SOCKET_EVENTS.LOWER_HAND, async () => {
      const { roomId } = socket.data as SocketData;
      if (!roomId) return;
      const updated = await participantService.setHandRaised(socket.id, roomId, false);
      if (updated) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.HAND_STATE_CHANGED, { participant: updated, raised: false });
      }
    });

    // HOST CONTROLS: LOCK / UNLOCK
    socket.on(SOCKET_EVENTS.LOCK_ROOM, async () => {
      const { roomId, role } = socket.data as SocketData;
      if (role !== 'host' || !roomId) {
        socket.emit(SOCKET_EVENTS.ERROR_NOTIFICATION, { message: 'Only the host can lock the room.' });
        return;
      }
      await roomService.toggleLock(roomId, true);
      this.io?.to(roomId).emit(SOCKET_EVENTS.ROOM_LOCK_CHANGED, { locked: true });
    });

    socket.on(SOCKET_EVENTS.UNLOCK_ROOM, async () => {
      const { roomId, role } = socket.data as SocketData;
      if (role !== 'host' || !roomId) return;
      await roomService.toggleLock(roomId, false);
      this.io?.to(roomId).emit(SOCKET_EVENTS.ROOM_LOCK_CHANGED, { locked: false });
    });

    // HOST CONTROLS: HOST TRANSFER
    socket.on(SOCKET_EVENTS.HOST_TRANSFER, async (payload: { targetSocketId: string }) => {
      const { roomId, role, userName } = (socket.data as SocketData) || {};
      if (role !== 'host' || !roomId || !payload.targetSocketId) return;

      const roster = await participantService.getParticipantsInRoom(roomId);
      const targetUser = roster.find((p) => p.id === payload.targetSocketId);
      if (!targetUser) return;

      const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
      const roomType = roomsFile.rooms[roomId]?.roomType;

      // 1. Demote current host to co-host
      const updatedOldHost = await participantService.updateRole(socket.id, roomId, 'co-host', roomType);
      (socket.data as SocketData).role = 'co-host';

      // 2. Promote target to host
      const updatedTarget = await participantService.updateRole(payload.targetSocketId, roomId, 'host', roomType);
      const targetSocket = this.io?.sockets.sockets.get(payload.targetSocketId);
      if (targetSocket) {
        (targetSocket.data as SocketData).role = 'host';
      }

      // 3. Update room host record in storage
      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].hostName = targetUser.name;
          data.rooms[roomId].hostId = targetUser.id;
        }
      });

      // 4. Issue updated LiveKit token for new host (roomAdmin: true, full publish grants)
      try {
        const newHostToken = await liveKitService.generateToken({
          roomId,
          participantIdentity: targetUser.id,
          participantName: targetUser.name,
          role: 'host',
          roomType,
        });
        targetSocket?.emit(SOCKET_EVENTS.SFU_TOKEN_RESPONSE, newHostToken);
      } catch (err: any) {
        console.warn('[SocketService] LiveKit token generation note during host transfer:', err.message);
      }

      // 5. Broadcast host transfer event to all room members
      this.io?.to(roomId).emit(SOCKET_EVENTS.HOST_TRANSFERRED, {
        previousHostName: userName,
        newHostName: targetUser.name,
        newHostId: targetUser.id,
      });

      if (updatedOldHost) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_UPDATED, { participant: updatedOldHost });
      }
      if (updatedTarget) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_UPDATED, { participant: updatedTarget });
      }
      console.log(`[SocketService] Host transferred in room ${roomId} from ${userName} to ${targetUser.name}`);
    });

    // HOST CONTROLS: KICK & BAN
    socket.on(SOCKET_EVENTS.KICK_USER, async (payload: { targetSocketId: string }) => {
      const { roomId, role } = socket.data as SocketData;
      if (role !== 'host' || !roomId || !payload.targetSocketId) return;

      const removed = await participantService.removeParticipant(payload.targetSocketId, roomId);
      if (removed) {
        this.io?.to(payload.targetSocketId).emit(SOCKET_EVENTS.USER_KICKED, { reason: 'Removed by room host.' });
        const targetSocket = this.io?.sockets.sockets.get(payload.targetSocketId);
        if (targetSocket) {
          targetSocket.leave(roomId);
        }
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_LEFT, { socketId: payload.targetSocketId, name: removed.name });
      }
    });

    socket.on(SOCKET_EVENTS.BAN_USER, async (payload: { targetSocketId: string; reason?: string }) => {
      const { roomId, role } = socket.data as SocketData;
      if (role !== 'host' || !roomId || !payload.targetSocketId) return;

      await participantService.banUser(roomId, payload.targetSocketId, payload.reason || 'Banned by host');
      const removed = await participantService.removeParticipant(payload.targetSocketId, roomId);
      if (removed) {
        this.io?.to(payload.targetSocketId).emit(SOCKET_EVENTS.USER_BANNED, { reason: payload.reason || 'Banned by room host.' });
        const targetSocket = this.io?.sockets.sockets.get(payload.targetSocketId);
        if (targetSocket) {
          targetSocket.leave(roomId);
        }
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_LEFT, { socketId: payload.targetSocketId, name: removed.name });
      }
    });

    // SCREEN SHARE STATE CHANGE
    socket.on(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, async (payload: { state: any }) => {
      const { roomId, userName } = (socket.data as SocketData) || {};
      if (!roomId) return;
      const participant = await participantService.getParticipant(socket.id);
      if (!participant?.permissions?.canShare && participant?.role !== 'host' && participant?.role !== 'co-host') {
        return;
      }
      await roomService.setScreenShareState(roomId, payload.state);
      socket.to(roomId).emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_UPDATED, {
        state: payload.state,
        sharerId: socket.id,
        sharerName: userName,
      });
    });

    // WEBRTC SIGNALING ROUTING (P2P Mesh / Offer-Answer Exchanging)
    socket.on(SOCKET_EVENTS.WEBRTC_OFFER, (payload: { targetSocketId: string; sdp: any; tracks?: any[] }) => {
      const { roomId } = socket.data as SocketData;
      if (!roomId || !payload.targetSocketId) return;
      this.io?.to(payload.targetSocketId).emit(SOCKET_EVENTS.WEBRTC_OFFER, {
        senderSocketId: socket.id,
        sdp: payload.sdp,
        tracks: payload.tracks,
      });
    });

    socket.on(SOCKET_EVENTS.WEBRTC_ANSWER, (payload: { targetSocketId: string; sdp: any }) => {
      const { roomId } = socket.data as SocketData;
      if (!roomId || !payload.targetSocketId) return;
      this.io?.to(payload.targetSocketId).emit(SOCKET_EVENTS.WEBRTC_ANSWER, {
        senderSocketId: socket.id,
        sdp: payload.sdp,
      });
    });

    socket.on(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, (payload: { targetSocketId: string; candidate: any }) => {
      const { roomId } = socket.data as SocketData;
      if (!roomId || !payload.targetSocketId) return;
      this.io?.to(payload.targetSocketId).emit(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, {
        senderSocketId: socket.id,
        candidate: payload.candidate,
      });
    });

    socket.on(SOCKET_EVENTS.REQUEST_MEDIA_STREAM, async (payload: { hostSocketId?: string }) => {
      const { roomId } = socket.data as SocketData;
      if (!roomId) return;
      // If audience asks host to send an offer
      const roomsData = await storageService.readJson<RoomsFileSchema>('rooms.json');
      const hostId = payload.hostSocketId || roomsData.rooms[roomId]?.hostId;
      if (hostId && hostId !== socket.id) {
        this.io?.to(hostId).emit(SOCKET_EVENTS.REQUEST_MEDIA_STREAM, { requesterSocketId: socket.id });
      }
    });

    // END ROOM
    socket.on(SOCKET_EVENTS.END_ROOM, async () => {
      const { roomId, role } = socket.data as SocketData;
      if (role !== 'host' || !roomId) return;
      await roomService.endRoom(roomId, 'Host terminated broadcast via studio');
      await liveKitService.deleteRoom(roomId);
      this.io?.to(roomId).emit(SOCKET_EVENTS.ROOM_ENDED_BY_HOST, { reason: 'Broadcast has ended.' });
      this.io?.socketsLeave(roomId);
    });

    // LIVEKIT SFU TOKEN REFRESH / REQUEST
    socket.on(SOCKET_EVENTS.SFU_TOKEN_REQUEST, async () => {
      const { roomId, userName, role } = (socket.data as SocketData) || {};
      if (!roomId || !userName) return;
      try {
        const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
        const roomType = roomsFile.rooms[roomId]?.roomType;
        const tokenData = await liveKitService.generateToken({
          roomId,
          participantIdentity: socket.id,
          participantName: userName,
          role: role || 'audience',
          roomType,
        });
        socket.emit(SOCKET_EVENTS.SFU_TOKEN_RESPONSE, tokenData);
      } catch (err: any) {
        socket.emit(SOCKET_EVENTS.ERROR_NOTIFICATION, { message: 'Failed to mint LiveKit SFU token' });
      }
    });

    // ADMIT USER (Waiting Room Approval)
    socket.on(SOCKET_EVENTS.ADMIT_USER, async (payload: { requesterSocketId: string }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if (role !== 'host' || !roomId || !payload.requesterSocketId) return;

      const roomRequests = this.pendingJoinRequests.get(roomId);
      const pending = roomRequests?.get(payload.requesterSocketId);
      if (!pending) return;

      roomRequests!.delete(payload.requesterSocketId);
      try {
        const roomData = await roomService.validateJoin({ roomId, userName: pending.userName, password: pending.password });
        const isPeerToPeerRoom =
          roomData.roomType === 'private' ||
          roomData.roomType === 'couple' ||
          roomData.roomType === 'remote-support' ||
          roomData.roomType === 'remote_support';
        const effectiveRole: UserRole = isPeerToPeerRoom ? 'speaker' : 'audience';

        const participant = await participantService.addParticipant({
          socketId: pending.socket.id,
          roomId,
          name: pending.userName,
          role: effectiveRole,
          roomType: roomData.roomType,
        });

        (pending.socket.data as SocketData) = { roomId, userName: pending.userName, role: effectiveRole };
        pending.socket.join(roomId);

        const roster = await participantService.getParticipantsInRoom(roomId);
        const currentQueue = await queueService.getQueue(roomId);
        const currentTrack = await queueService.getCurrentTrack(roomId);

        // Generate LiveKit token for admitted user
        let livekitTokenData = undefined;
        try {
          livekitTokenData = await liveKitService.generateToken({
            roomId,
            participantIdentity: pending.socket.id,
            participantName: pending.userName,
            role: effectiveRole,
            roomType: roomData.roomType,
          });
        } catch (lkErr: any) {
          console.warn(`[SocketService] LiveKit token generation warning for admitted user ${pending.userName}:`, lkErr?.message);
        }

        // Merge live roster into room data so the client's room.participants is always accurate
        const roomWithParticipants = { ...roomData, participants: roster };

        pending.socket.emit(SOCKET_EVENTS.ROOM_JOINED_SUCCESS, {
          room: roomWithParticipants,
          localParticipant: participant,
          participants: roster,
          isRecovering: false,
          queue: currentQueue,
          currentTrack,
          livekit: livekitTokenData,
        });

        pending.socket.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_JOINED, { participant });

        if (roomData.screenShareState !== 'Idle') {
          pending.socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_UPDATED, { state: roomData.screenShareState });
        }
        console.log(`[SocketService] Host admitted ${pending.userName} (${pending.socket.id}) into room ${roomId}`);
      } catch (err: any) {
        pending.socket.emit(SOCKET_EVENTS.ERROR_NOTIFICATION, { message: err.message || 'Failed to enter studio.' });
      }
    });

    // DENY USER (Waiting Room Rejection)
    socket.on(SOCKET_EVENTS.DENY_USER, (payload: { requesterSocketId: string }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if (role !== 'host' || !roomId || !payload.requesterSocketId) return;

      const roomRequests = this.pendingJoinRequests.get(roomId);
      const pending = roomRequests?.get(payload.requesterSocketId);
      if (pending) {
        roomRequests!.delete(payload.requesterSocketId);
        pending.socket.emit(SOCKET_EVENTS.JOIN_REQUEST_DENIED, { reason: 'The host declined your request to join this broadcast.' });
        console.log(`[SocketService] Host denied entry to ${pending.userName} (${pending.socket.id}) for room ${roomId}`);
      }
    });

    // REMOTE SUPPORT ANNOTATIONS
    socket.on(SOCKET_EVENTS.SUPPORT_ANNOTATION_CREATE, (payload: { annotation: any }) => {
      const { roomId } = (socket.data as SocketData) || {};
      if (!roomId) return;
      socket.to(roomId).emit(SOCKET_EVENTS.SUPPORT_ANNOTATION_BROADCAST, payload);
    });

    socket.on(SOCKET_EVENTS.SUPPORT_ANNOTATIONS_CLEAR, () => {
      const { roomId } = (socket.data as SocketData) || {};
      if (!roomId) return;
      socket.to(roomId).emit(SOCKET_EVENTS.SUPPORT_ANNOTATIONS_CLEAR, {});
    });

    // CLASSROOM LIVE POLL CREATE & VOTE
    socket.on(SOCKET_EVENTS.CLASSROOM_POLL_CREATE, async (payload: { question: string; options: string[] }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if (!roomId || (role !== 'host' && role !== 'teacher' && role !== 'co-host')) return;
      if (!payload.question?.trim() || !Array.isArray(payload.options) || payload.options.length < 2) return;

      const cleanOptions = payload.options.slice(0, 6).map((o) => sanitizeText(String(o).trim().slice(0, 120))).filter(Boolean);
      if (cleanOptions.length < 2) return;

      const votes: Record<number, number> = {};
      cleanOptions.forEach((_, idx) => { votes[idx] = 0; });

      const poll = {
        id: `poll-${Date.now()}`,
        question: sanitizeText(payload.question.trim().slice(0, 200)),
        options: cleanOptions,
        votes,
        voterIds: [] as string[],
        active: true,
        createdAt: new Date().toISOString(),
      };

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].activePoll = poll;
        }
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.CLASSROOM_POLL_BROADCAST, { poll });
    });

    socket.on(SOCKET_EVENTS.CLASSROOM_POLL_VOTE, async (payload: { optionIndex: number }) => {
      const { roomId } = (socket.data as SocketData) || {};
      if (!roomId || typeof payload.optionIndex !== 'number') return;

      let updatedPoll: any = null;
      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        const room = data.rooms[roomId];
        if (!room) return;
        if (!room.activePoll) {
          // Initialize fallback 2-option poll if none was explicitly created yet
          room.activePoll = {
            id: `poll-${Date.now()}`,
            question: 'Live Classroom Check',
            options: ['Option A', 'Option B'],
            votes: { 0: 0, 1: 0 },
            voterIds: [],
            active: true,
            createdAt: new Date().toISOString(),
          };
        }
        const poll = room.activePoll;
        poll.voterIds = poll.voterIds || [];
        if (!poll.voterIds.includes(socket.id) && payload.optionIndex >= 0 && payload.optionIndex < poll.options.length) {
          poll.voterIds.push(socket.id);
          poll.votes[payload.optionIndex] = (poll.votes[payload.optionIndex] || 0) + 1;
        }
        updatedPoll = poll;
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.CLASSROOM_POLL_BROADCAST, {
        optionIndex: payload.optionIndex,
        poll: updatedPoll,
      });
    });

    // COLLABORATIVE WHITEBOARD
    socket.on(SOCKET_EVENTS.WHITEBOARD_STROKE, async (payload: { stroke: any }) => {
      const { roomId, userName } = (socket.data as SocketData) || {};
      if (!roomId || !payload.stroke || !Array.isArray(payload.stroke.points)) return;

      const stroke = {
        id: String(payload.stroke.id || `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
        points: payload.stroke.points.slice(0, 500),
        color: String(payload.stroke.color || '#8B5CF6').slice(0, 24),
        width: Math.min(20, Math.max(1, Number(payload.stroke.width) || 3)),
        authorName: userName || 'Participant',
      };

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        const room = data.rooms[roomId];
        if (room) {
          room.whiteboardStrokes = [...(room.whiteboardStrokes || []).slice(-499), stroke];
        }
      });

      socket.to(roomId).emit(SOCKET_EVENTS.WHITEBOARD_STROKE, { stroke });
    });

    socket.on(SOCKET_EVENTS.WHITEBOARD_CLEAR, async () => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if (!roomId || (role !== 'host' && role !== 'teacher' && role !== 'co-host')) return;

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].whiteboardStrokes = [];
        }
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.WHITEBOARD_CLEAR, {});
    });

    // PODCAST PROMOTE / DEMOTE SPEAKER & RECORDING
    socket.on(SOCKET_EVENTS.PODCAST_PROMOTE_SPEAKER, async (payload: { participantId: string }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if ((role !== 'host' && role !== 'co-host') || !roomId || !payload.participantId) return;

      const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
      const roomType = roomsFile.rooms[roomId]?.roomType;
      const updated = await participantService.updateRole(payload.participantId, roomId, 'speaker', roomType);
      const targetSocket = this.io?.sockets.sockets.get(payload.participantId);
      if (targetSocket) {
        (targetSocket.data as SocketData).role = 'speaker';
      }

      if (updated) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_UPDATED, { participant: updated });
      }
      try {
        const token = await liveKitService.generateToken({
          roomId,
          participantIdentity: payload.participantId,
          participantName: updated?.name || 'Speaker',
          role: 'speaker',
          roomType,
        });
        this.io?.to(payload.participantId).emit(SOCKET_EVENTS.SFU_TOKEN_RESPONSE, token);
      } catch (err) {}
    });

    socket.on(SOCKET_EVENTS.PODCAST_DEMOTE_SPEAKER, async (payload: { participantId: string }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if ((role !== 'host' && role !== 'co-host') || !roomId || !payload.participantId) return;

      const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
      const roomType = roomsFile.rooms[roomId]?.roomType;
      const updated = await participantService.updateRole(payload.participantId, roomId, 'audience', roomType);
      const targetSocket = this.io?.sockets.sockets.get(payload.participantId);
      if (targetSocket) {
        (targetSocket.data as SocketData).role = 'audience';
      }

      if (updated) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_UPDATED, { participant: updated });
      }
      try {
        const token = await liveKitService.generateToken({
          roomId,
          participantIdentity: payload.participantId,
          participantName: updated?.name || 'Listener',
          role: 'audience',
          roomType,
        });
        this.io?.to(payload.participantId).emit(SOCKET_EVENTS.SFU_TOKEN_RESPONSE, token);
      } catch (err) {}
    });

    socket.on(SOCKET_EVENTS.PODCAST_RECORDING_CHANGE, async (payload: { isRecording: boolean }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if ((role !== 'host' && role !== 'co-host') || !roomId) return;
      const isRecording = Boolean(payload.isRecording);
      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].isRecording = isRecording;
        }
      });
      this.io?.to(roomId).emit(SOCKET_EVENTS.PODCAST_RECORDING_UPDATED, { isRecording });
    });

    // COLLABORATIVE NOTES, FILES, DEVICE AUDIO STREAM & ROOM SETTINGS
    socket.on(SOCKET_EVENTS.NOTES_UPDATE, async (payload: { notes: string }) => {
      const { roomId, userName } = (socket.data as SocketData) || {};
      if (!roomId || typeof payload.notes !== 'string') return;
      const cleanNotes = payload.notes.slice(0, 10000);
      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].sharedNotes = cleanNotes;
        }
      });
      socket.to(roomId).emit(SOCKET_EVENTS.NOTES_UPDATED, {
        notes: cleanNotes,
        updatedBy: userName,
      });
    });

    socket.on(SOCKET_EVENTS.FILE_SHARE, async (payload: { file: any }) => {
      const { roomId, userName } = (socket.data as SocketData) || {};
      if (!roomId || !payload.file?.name) return;

      const fileMeta = {
        id: String(payload.file.id || `file-${Date.now()}`),
        name: sanitizeText(String(payload.file.name).slice(0, 160)),
        size: String(payload.file.size || '0 KB').slice(0, 32),
        mimeType: payload.file.mimeType ? String(payload.file.mimeType).slice(0, 120) : undefined,
        dataUrl:
          typeof payload.file.dataUrl === 'string' && payload.file.dataUrl.length <= 1_500_000
            ? payload.file.dataUrl
            : undefined,
        url: typeof payload.file.url === 'string' ? payload.file.url.slice(0, 1000) : undefined,
        uploadedBy: userName || 'Participant',
        timestamp: new Date().toISOString(),
      };

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        const room = data.rooms[roomId];
        if (room) {
          room.sharedFiles = [fileMeta, ...(room.sharedFiles || [])].slice(0, 50);
        }
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.FILE_SHARED, { file: fileMeta });
    });

    socket.on(SOCKET_EVENTS.AUDIO_STREAM_UPDATE, async (payload: { audioStreamState: any }) => {
      const { roomId, userName } = (socket.data as SocketData) || {};
      if (!roomId) return;
      const participant = await participantService.getParticipant(socket.id);
      if (!participant?.permissions?.canBroadcastAudio && participant?.role !== 'host') return;

      const state = payload.audioStreamState
        ? {
            isActive: Boolean(payload.audioStreamState.isActive),
            sourceType: payload.audioStreamState.sourceType || 'file',
            title: sanitizeText(String(payload.audioStreamState.title || 'Live Device Audio').slice(0, 160)),
            artist: payload.audioStreamState.artist
              ? sanitizeText(String(payload.audioStreamState.artist).slice(0, 120))
              : undefined,
            isPlaying: Boolean(payload.audioStreamState.isPlaying),
            currentTime: typeof payload.audioStreamState.currentTime === 'number' ? payload.audioStreamState.currentTime : undefined,
            duration: typeof payload.audioStreamState.duration === 'number' ? payload.audioStreamState.duration : undefined,
            publisherId: socket.id,
            publisherName: userName || 'Broadcaster',
            qualityMode: payload.audioStreamState.qualityMode === 'music' ? 'music' : 'voice',
            updatedAt: Date.now(),
          }
        : null;

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].audioStreamState = state as any;
        }
      });

      this.io?.to(roomId).emit(SOCKET_EVENTS.AUDIO_STREAM_UPDATED, { audioStreamState: state });
    });

    socket.on(SOCKET_EVENTS.ROOM_SETTINGS_UPDATE, async (payload: { settings: any }) => {
      const { roomId, role } = (socket.data as SocketData) || {};
      if (role !== 'host' || !roomId || !payload.settings) return;
      const updatedSettings = await roomService.updateSettings(roomId, payload.settings);
      if (updatedSettings) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.ROOM_SETTINGS_UPDATED, { settings: updatedSettings });
      }
    });

    // LEAVE ROOM
    socket.on(SOCKET_EVENTS.LEAVE_ROOM, async () => {
      await this.handleUserDeparture(socket);
    });

    // DISCONNECT
    socket.on('disconnect', async () => {
      console.log(`[Socket] Disconnected: ${socket.id}`);
      for (const reqs of this.pendingJoinRequests.values()) {
        if (reqs.has(socket.id)) reqs.delete(socket.id);
      }
      await this.handleUserDeparture(socket);
    });
  }

  private async handleUserDeparture(socket: Socket): Promise<void> {
    const { roomId, userName, role } = (socket.data as SocketData) || {};
    if (!roomId) return;

    socket.leave(roomId);

    if (role === 'host') {
      // HOST RECOVERY LOGIC: Start 60-second grace window instead of immediately killing room!
      console.log(`[SocketService] Host disconnected from room ${roomId}. Starting 60s host recovery timer.`);
      const expiresAt = new Date(Date.now() + limitsConfig.hostRecoveryGracePeriodSec * 1000).toISOString();
      
      await storageService.updateJson<SessionsFileSchema>('sessions.json', (data) => {
        data.recoveringRooms[roomId] = {
          timerExpiresAt: expiresAt,
          previousHostName: userName || 'Host',
        };
      });

      await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
        if (data.rooms[roomId]) {
          data.rooms[roomId].status = 'recovering';
        }
      });

      // Notify audience that host disconnected but recovery grace period started
      this.io?.to(roomId).emit(SOCKET_EVENTS.HOST_DISCONNECTED_RECOVERY, {
        graceSeconds: limitsConfig.hostRecoveryGracePeriodSec,
        expiresAt,
      });

      await loggerService.logEvent('HOST_DISCONNECTED', { roomId, userId: socket.id, userName });

      // Clear any existing timer for this room
      if (this.recoveryTimers.has(roomId)) {
        clearTimeout(this.recoveryTimers.get(roomId)!);
      }

      const timer = setTimeout(async () => {
        // If timer fires and room is still recovering, end room
        const sessions = await storageService.readJson<SessionsFileSchema>('sessions.json');
        if (sessions.recoveringRooms[roomId]) {
          console.log(`[SocketService] Host recovery grace time expired for room ${roomId}. Terminating room.`);
          await roomService.endRoom(roomId, 'Host recovery grace period expired.');
          this.io?.to(roomId).emit(SOCKET_EVENTS.ROOM_ENDED_BY_HOST, { reason: 'Host disconnected and did not reconnect within 60s.' });
          this.io?.socketsLeave(roomId);
        }
        this.recoveryTimers.delete(roomId);
      }, limitsConfig.hostRecoveryGracePeriodSec * 1000);

      this.recoveryTimers.set(roomId, timer);

    } else {
      // Audience left
      const removed = await participantService.removeParticipant(socket.id, roomId);
      if (removed) {
        this.io?.to(roomId).emit(SOCKET_EVENTS.PARTICIPANT_LEFT, { socketId: socket.id, name: removed.name });
      }
    }
  }

  private async cancelHostRecovery(roomId: string): Promise<void> {
    if (this.recoveryTimers.has(roomId)) {
      clearTimeout(this.recoveryTimers.get(roomId)!);
      this.recoveryTimers.delete(roomId);
    }
    await storageService.updateJson<SessionsFileSchema>('sessions.json', (data) => {
      delete data.recoveringRooms[roomId];
    });
    await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
      if (data.rooms[roomId]) {
        data.rooms[roomId].status = 'active';
      }
    });
    console.log(`[SocketService] Host recovery cancelled for room ${roomId} - Host successfully reconnected.`);
  }

  public notifyRoomEnded(roomId: string, reason = 'Room expired or closed.'): void {
    if (this.recoveryTimers.has(roomId)) {
      clearTimeout(this.recoveryTimers.get(roomId)!);
      this.recoveryTimers.delete(roomId);
    }

    const pending = this.pendingJoinRequests.get(roomId);
    if (pending) {
      pending.forEach((entry) => {
        entry.socket.emit(SOCKET_EVENTS.ROOM_ENDED_BY_HOST, { reason });
      });
      this.pendingJoinRequests.delete(roomId);
    }

    if (this.io) {
      this.io.to(roomId).emit(SOCKET_EVENTS.ROOM_ENDED_BY_HOST, { reason });
      const roomSockets = this.io.sockets.adapter.rooms.get(roomId);
      if (roomSockets) {
        for (const sid of roomSockets) {
          const s = this.io.sockets.sockets.get(sid);
          if (s && s.data) {
            delete s.data.roomId;
          }
        }
      }
      this.io.socketsLeave(roomId);
    }
  }
}

export const socketService = new SocketService();
