import {
  Room,
  RoomsFileSchema,
  SessionsFileSchema,
  ParticipantsFileSchema,
  BansFileSchema,
  RoomError,
  ValidationError,
  PermissionError,
} from '@musica/shared';
import { storageService } from './StorageService';
import { loggerService } from './LoggerService';
import { statisticsService } from './StatisticsService';
import { queueService } from './QueueService';
import { generateUniqueRoomId, isValidRoomIdFormat, generateHostAuthToken } from '../utils/idGenerator';
import { hashPassword, verifyPassword } from '../utils/security';
import { limitsConfig } from '../config/limits';

export class RoomService {
  public async createRoom(params: {
    hostName: string;
    roomName: string;
    password?: string;
    maxParticipants?: number;
    roomType?: Room['roomType'];
    category?: Room['category'];
    visibility?: Room['visibility'];
    description?: string;
    settings?: Partial<Room['settings']>;
  }): Promise<{ roomId: string; room: Room; hostAuthToken: string }> {
    if (!params.hostName || params.hostName.trim().length === 0) {
      throw new ValidationError('Host display name is required.');
    }
    if (!params.roomName || params.roomName.trim().length === 0) {
      throw new ValidationError('Room name is required.');
    }
    if (params.roomName.length > limitsConfig.maxRoomNameLength) {
      throw new ValidationError(`Room name cannot exceed ${limitsConfig.maxRoomNameLength} characters.`);
    }

    const isTwoPartyRoom =
      params.roomType === 'private' ||
      params.roomType === 'remote-support' ||
      params.roomType === 'remote_support' ||
      params.roomType === 'couple';

    const maxP = isTwoPartyRoom
      ? 2
      : Math.min(
          Math.max(params.maxParticipants || limitsConfig.defaultRoomSize, 2),
          limitsConfig.maxRoomSize
        );

    const roomId = await generateUniqueRoomId();
    const hostAuthToken = generateHostAuthToken();
    const hasPassword = Boolean(params.password && params.password.trim().length > 0);
    const passwordHash = hasPassword ? hashPassword(params.password!.trim()) : undefined;

    const newRoom: Room = {
      roomId,
      roomName: params.roomName.trim(),
      description: params.description?.trim(),
      category: params.category || 'general',
      visibility: params.visibility || 'public',
      hostName: params.hostName.trim(),
      hostAuthToken,
      password: hasPassword ? params.password!.trim() : undefined, // Preserved for legacy clients
      passwordHash,
      locked: false,
      maxParticipants: maxP,
      createdAt: new Date().toISOString(),
      status: 'active',
      screenShareState: 'Idle',
      roomType: params.roomType || 'studio',
      settings: {
        allowChat: params.settings?.allowChat ?? true,
        allowReactions: params.settings?.allowReactions ?? true,
        allowHandRaise: params.settings?.allowHandRaise ?? true,
        requireApprovalToJoin: params.settings?.requireApprovalToJoin === true, // Invariant #2: defaults to false
        coHostsCanAdmit: params.settings?.coHostsCanAdmit ?? true,
      },
      sharedNotes: '',
      sharedFiles: [],
      whiteboardStrokes: [],
      isRecording: false,
      participants: [],
    };

    // Atomic insert into rooms.json and sessions.json
    await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
      data.rooms[roomId] = newRoom;
    });

    const sessions = await storageService.updateJson<SessionsFileSchema>('sessions.json', (data) => {
      if (!data.activeRooms.includes(roomId)) {
        data.activeRooms.push(roomId);
      }
      delete data.recoveringRooms[roomId];
    });

    await storageService.updateJson<ParticipantsFileSchema>('participants.json', (data) => {
      data.roomParticipants[roomId] = [];
    });

    await loggerService.logEvent('ROOM_CREATED', {
      roomId,
      userName: params.hostName,
      details: { roomName: newRoom.roomName, maxParticipants: newRoom.maxParticipants, hasPassword: !!newRoom.password },
    });

    await statisticsService.incrementRoomsCreated();
    await statisticsService.updateActiveRoomsCount(sessions.activeRooms.length);

    // Return without password in public response, but include hostAuthToken for creator
    const { password: _p, passwordHash: _ph, ...safeRoom } = newRoom;
    return { roomId, room: safeRoom as Room, hostAuthToken };
  }

  public async getRoom(roomId: string): Promise<{ room: Room; activeParticipantsCount: number; isRecovering: boolean }> {
    if (!isValidRoomIdFormat(roomId)) {
      throw new ValidationError('Invalid Room ID format. Expected 4-character ID (e.g. ABX9).');
    }

    const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
    const room = roomsFile.rooms[roomId];
    if (!room) {
      throw new RoomError(`Room ${roomId} not found or has ended.`);
    }

    const sessions = await storageService.readJson<SessionsFileSchema>('sessions.json');
    const isRecovering = !!sessions.recoveringRooms[roomId];

    const participantsFile = await storageService.readJson<ParticipantsFileSchema>('participants.json');
    const pIds = participantsFile.roomParticipants[roomId] || [];
    const activeParticipantsCount = pIds.length;

    const { password, passwordHash, hostAuthToken, ...safeRoom } = room;
    return {
      room: { ...(safeRoom as Room), status: isRecovering ? 'recovering' : 'active' },
      activeParticipantsCount,
      isRecovering,
    };
  }

  public async listPublicRooms(): Promise<
    Array<{
      roomId: string;
      roomName: string;
      hostName: string;
      roomType: Room['roomType'];
      category?: Room['category'];
      description?: string;
      participantsCount: number;
      maxParticipants: number;
      locked: boolean;
      hasPassword: boolean;
      screenShareState: Room['screenShareState'];
      createdAt: string;
    }>
  > {
    const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
    const participantsFile = await storageService.readJson<ParticipantsFileSchema>('participants.json');

    return Object.values(roomsFile.rooms)
      .filter((r) => r.status !== 'ended' && (r.visibility ?? 'public') === 'public')
      .map((r) => ({
        roomId: r.roomId,
        roomName: r.roomName,
        hostName: r.hostName,
        roomType: r.roomType || 'studio',
        category: r.category,
        description: r.description,
        participantsCount: (participantsFile.roomParticipants[r.roomId] || []).length,
        maxParticipants: r.maxParticipants,
        locked: r.locked,
        hasPassword: Boolean(r.passwordHash || r.password),
        screenShareState: r.screenShareState,
        createdAt: r.createdAt,
      }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async updateSettings(
    roomId: string,
    patch: Partial<NonNullable<Room['settings']>>
  ): Promise<Room['settings'] | undefined> {
    let nextSettings: Room['settings'] | undefined;
    await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
      const room = data.rooms[roomId];
      if (room) {
        room.settings = {
          allowChat: patch.allowChat ?? room.settings?.allowChat ?? true,
          allowReactions: patch.allowReactions ?? room.settings?.allowReactions ?? true,
          allowHandRaise: patch.allowHandRaise ?? room.settings?.allowHandRaise ?? true,
          requireApprovalToJoin:
            patch.requireApprovalToJoin ?? room.settings?.requireApprovalToJoin ?? false,
          coHostsCanAdmit: patch.coHostsCanAdmit ?? room.settings?.coHostsCanAdmit ?? true,
        };
        nextSettings = room.settings;
      }
    });
    return nextSettings;
  }

  public async validateJoin(params: {
    roomId: string;
    userName: string;
    password?: string;
    ipOrIdentifier?: string;
  }): Promise<Room> {
    const { room, isRecovering } = await this.getRoom(params.roomId);

    // 1. Check if user is banned
    const bansFile = await storageService.readJson<BansFileSchema>('bans.json');
    const isBanned = bansFile.bannedUsers.some(
      (b) => b.roomId === params.roomId && (b.userName.toLowerCase() === params.userName.toLowerCase() || (params.ipOrIdentifier && b.ipOrIdentifier === params.ipOrIdentifier))
    );
    if (isBanned) {
      throw new PermissionError('You have been removed and banned from joining this room.');
    }

    // 2. Check if locked (and not host recovery)
    if (room.locked && !isRecovering) {
      throw new PermissionError('This room is currently locked by the host.');
    }

    // 3. Cryptographic check of password if required
    const fullRooms = await storageService.readJson<RoomsFileSchema>('rooms.json');
    const storedRoom = fullRooms.rooms[params.roomId];
    const storedPassHash = storedRoom?.passwordHash || storedRoom?.password;
    if (storedPassHash && (!params.password || !verifyPassword(params.password.trim(), storedPassHash))) {
      throw new PermissionError('Incorrect room password.');
    }

    // 4. Check capacity
    const participantsFile = await storageService.readJson<ParticipantsFileSchema>('participants.json');
    const currentCount = (participantsFile.roomParticipants[params.roomId] || []).length;
    if (currentCount >= room.maxParticipants) {
      throw new RoomError('This room has reached maximum participant capacity.', 'ROOM_FULL');
    }

    return room;
  }

  public async toggleLock(roomId: string, locked: boolean): Promise<boolean> {
    await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
      if (data.rooms[roomId]) {
        data.rooms[roomId].locked = locked;
      }
    });
    await loggerService.logEvent(locked ? 'ROOM_LOCKED' : 'ROOM_UNLOCKED', { roomId });
    return locked;
  }

  public async setScreenShareState(roomId: string, state: Room['screenShareState']): Promise<void> {
    await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
      if (data.rooms[roomId]) {
        data.rooms[roomId].screenShareState = state;
      }
    });
    if (state === 'Sharing') {
      await loggerService.logEvent('SCREEN_STARTED', { roomId });
    } else if (state === 'Stopped' || state === 'Idle') {
      await loggerService.logEvent('SCREEN_STOPPED', { roomId });
    }
  }

  public async endRoom(roomId: string, reason = 'Ended by host'): Promise<void> {
    await storageService.updateJson<RoomsFileSchema>('rooms.json', (data) => {
      if (data.rooms[roomId]) {
        data.rooms[roomId].status = 'ended';
        delete data.rooms[roomId];
      }
    });

    const sessions = await storageService.updateJson<SessionsFileSchema>('sessions.json', (data) => {
      data.activeRooms = data.activeRooms.filter((id) => id !== roomId);
      delete data.recoveringRooms[roomId];
    });

    await storageService.updateJson<ParticipantsFileSchema>('participants.json', (data) => {
      const pIds = data.roomParticipants[roomId] || [];
      for (const pid of pIds) {
        delete data.participants[pid];
      }
      delete data.roomParticipants[roomId];
    });

    queueService.clearRoom(roomId);
    await statisticsService.updateActiveRoomsCount(sessions.activeRooms.length);
    await loggerService.logEvent('ROOM_ENDED', { roomId, details: { reason } });
  }

  public async clearAllRooms(): Promise<string[]> {
    const roomsFile = await storageService.readJson<RoomsFileSchema>('rooms.json');
    const clearedIds = Object.keys(roomsFile.rooms || {});

    await storageService.writeJson<RoomsFileSchema>('rooms.json', { rooms: {} });
    await storageService.writeJson<SessionsFileSchema>('sessions.json', {
      activeRooms: [],
      recoveringRooms: {},
    });
    await storageService.writeJson<ParticipantsFileSchema>('participants.json', {
      participants: {},
      roomParticipants: {},
    });
    await storageService.writeJson<BansFileSchema>('bans.json', { bannedUsers: [] });

    queueService.clearAll();
    await statisticsService.updateActiveRoomsCount(0);
    await loggerService.logEvent('ROOM_ENDED', {
      details: { reason: 'All rooms cleared by administrator', count: clearedIds.length },
    });
    return clearedIds;
  }
}

export const roomService = new RoomService();
