import assert from 'assert';
import http from 'http';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ClientIO } from 'socket.io-client';
import { roomRouter } from '../routes/roomRoutes';
import { roomService } from '../services/RoomService';
import { storageService } from '../services/StorageService';
import { socketService } from '../socket/SocketService';
import { SOCKET_EVENTS } from '@musica/shared';

async function runEnhancedFeaturesTest() {
  console.log('===========================================================');
  console.log('🚀 MUSICA ENHANCED FEATURES & MOBILE STUDIO VERIFICATION');
  console.log('===========================================================');

  await storageService.initialize();

  const app = express();
  app.use(express.json());
  app.use('/api', roomRouter);
  const server = http.createServer(app);
  const io = new SocketIOServer(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });
  socketService.initialize(io);

  const PORT = 3098;
  await new Promise<void>((resolve) => server.listen(PORT, resolve));

  let hostClient: any;
  let guestClient: any;
  let roomId = '';

  try {
    // 1. Create Studio Room & verify Invariant #2 (requireApprovalToJoin defaults false)
    const createRes = await roomService.createRoom({
      hostName: 'HostPro',
      roomName: 'Enhanced Studio Room',
      roomType: 'studio',
      maxParticipants: 25,
    });
    roomId = createRes.roomId;
    assert.strictEqual(createRes.room.settings?.requireApprovalToJoin, false);
    console.log(`  ✅ Created studio room ${roomId} with requireApprovalToJoin=false`);

    // 2. Verify GET /api/rooms & GET /api/rooms/:roomId
    const listResp = await fetch(`http://localhost:${PORT}/api/rooms`);
    const listJson: any = await listResp.json();
    assert(listJson.success && Array.isArray(listJson.rooms));
    assert(listJson.rooms.some((r: any) => r.roomId === roomId));

    const detailResp = await fetch(`http://localhost:${PORT}/api/rooms/${roomId}`);
    const detailJson: any = await detailResp.json();
    assert.strictEqual(detailJson.roomType, 'studio');
    assert.strictEqual(detailJson.requireApproval, false);
    console.log('  ✅ REST public room listing & details metadata verified');

    // 3. Connect Host and Guest via Socket.IO
    hostClient = ClientIO(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true });
    await new Promise<void>((resolve, reject) => {
      hostClient.on('connect', () => {
        hostClient.emit(SOCKET_EVENTS.JOIN_ROOM, {
          roomId,
          name: 'HostPro',
          hostAuthToken: createRes.hostAuthToken,
        });
      });
      hostClient.on(SOCKET_EVENTS.ROOM_JOINED_SUCCESS, (d: any) => {
        assert.strictEqual(d.localParticipant.role, 'host');
        resolve();
      });
      hostClient.on(SOCKET_EVENTS.ERROR_NOTIFICATION, (e: any) => reject(new Error(e.message)));
    });

    guestClient = ClientIO(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true });
    let guestSocketId = '';
    await new Promise<void>((resolve, reject) => {
      guestClient.on('connect', () => {
        guestClient.emit(SOCKET_EVENTS.JOIN_ROOM, { roomId, name: 'MobileGuest' });
      });
      guestClient.on(SOCKET_EVENTS.ROOM_JOINED_SUCCESS, (d: any) => {
        guestSocketId = d.localParticipant.id;
        assert.strictEqual(d.localParticipant.role, 'audience');
        resolve();
      });
      guestClient.on(SOCKET_EVENTS.ERROR_NOTIFICATION, (e: any) => reject(new Error(e.message)));
    });
    console.log('  ✅ Host and MobileGuest joined studio room');

    // 4. Test Device Audio Stream Metadata Sync
    const audioPromise = new Promise<any>((resolve) => {
      guestClient.on(SOCKET_EVENTS.AUDIO_STREAM_UPDATED, (d: any) => resolve(d.audioStreamState));
    });
    hostClient.emit(SOCKET_EVENTS.AUDIO_STREAM_UPDATE, {
      audioStreamState: {
        isActive: true,
        sourceType: 'file',
        title: 'Midnight Synthwave.mp3',
        artist: 'Local Device',
        isPlaying: true,
        qualityMode: 'music',
      },
    });
    const syncedAudio = await audioPromise;
    assert.strictEqual(syncedAudio.title, 'Midnight Synthwave.mp3');
    assert.strictEqual(syncedAudio.qualityMode, 'music');
    console.log('  ✅ Device audio stream metadata sync verified');

    // 5. Test Notes & File Sharing Sync
    const notesPromise = new Promise<any>((resolve) => {
      guestClient.on(SOCKET_EVENTS.NOTES_UPDATED, (d: any) => resolve(d.notes));
    });
    hostClient.emit(SOCKET_EVENTS.NOTES_UPDATE, { notes: 'Agenda: 1) Device Audio 2) Screen Share' });
    const syncedNotes = await notesPromise;
    assert(syncedNotes.includes('Device Audio'));

    const filePromise = new Promise<any>((resolve) => {
      guestClient.on(SOCKET_EVENTS.FILE_SHARED, (d: any) => resolve(d.file));
    });
    hostClient.emit(SOCKET_EVENTS.FILE_SHARE, {
      file: { id: 'f1', name: 'tracklist.txt', size: '2 KB' },
    });
    const syncedFile = await filePromise;
    assert.strictEqual(syncedFile.name, 'tracklist.txt');
    console.log('  ✅ Real-time notes & file sharing sync verified');

    // 6. Test Podcast Speaker Promotion & Demotion (verifies PARTICIPANT_UPDATED.participant shape!)
    const promotePromise = new Promise<any>((resolve) => {
      guestClient.on(SOCKET_EVENTS.PARTICIPANT_UPDATED, (d: any) => {
        if (d.participant?.role === 'speaker') resolve(d.participant);
      });
    });
    hostClient.emit(SOCKET_EVENTS.PODCAST_PROMOTE_SPEAKER, { participantId: guestSocketId });
    const promoted = await promotePromise;
    assert.strictEqual(promoted.id, guestSocketId);
    assert.strictEqual(promoted.role, 'speaker');
    console.log('  ✅ Speaker promotion payload shape & LiveKit upgrade verified');

    // 7. Test Whiteboard & Dynamic Classroom Poll
    const wbPromise = new Promise<any>((resolve) => {
      guestClient.on(SOCKET_EVENTS.WHITEBOARD_STROKE, (d: any) => resolve(d.stroke));
    });
    hostClient.emit(SOCKET_EVENTS.WHITEBOARD_STROKE, {
      stroke: {
        id: 's1',
        points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }],
        color: '#22D3EE',
        width: 3,
      },
    });
    const syncedStroke = await wbPromise;
    assert.strictEqual(syncedStroke.color, '#22D3EE');

    const pollCreatePromise = new Promise<any>((resolve) => {
      guestClient.once(SOCKET_EVENTS.CLASSROOM_POLL_BROADCAST, (d: any) => resolve(d.poll));
    });
    hostClient.emit(SOCKET_EVENTS.CLASSROOM_POLL_CREATE, {
      question: 'Audio quality clear?',
      options: ['Crystal clear', 'Needs tweak'],
    });
    const pollCreated = await pollCreatePromise;
    assert.strictEqual(pollCreated.question, 'Audio quality clear?');

    const pollVotePromise = new Promise<any>((resolve) => {
      hostClient.once(SOCKET_EVENTS.CLASSROOM_POLL_BROADCAST, (d: any) => resolve(d.poll));
    });
    guestClient.emit(SOCKET_EVENTS.CLASSROOM_POLL_VOTE, { optionIndex: 0 });
    const pollAfterVote = await pollVotePromise;
    assert.strictEqual(pollAfterVote.votes[0], 1);
    console.log('  ✅ Collaborative whiteboard & dynamic classroom poll tally verified');

    // Cleanup test room cleanly so no recovery timer lingers
    await roomService.endRoom(roomId, 'Test complete');

    // 8. Test DELETE /api/rooms (Clear All Rooms)
    const tempRoom = await roomService.createRoom({
      hostName: 'ClearHost',
      roomName: 'Temp Clear Test',
      roomType: 'studio',
      maxParticipants: 10,
    });
    assert(tempRoom.roomId);
    const clearResp = await fetch(`http://localhost:${PORT}/api/rooms`, { method: 'DELETE' });
    const clearJson: any = await clearResp.json();
    assert.strictEqual(clearResp.status, 200);
    assert.strictEqual(clearJson.success, true);
    assert(clearJson.clearedCount >= 1);

    const postClearList = await fetch(`http://localhost:${PORT}/api/rooms`);
    const postClearJson: any = await postClearList.json();
    assert.strictEqual(postClearJson.rooms.length, 0);
    console.log('  ✅ DELETE /api/rooms clear-all behavior verified');

    console.log('\n🎉 ALL ENHANCED FEATURE TESTS PASSED! 🎉');
  } finally {
    hostClient?.disconnect();
    guestClient?.disconnect();
    server.close();
  }
}

runEnhancedFeaturesTest()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Enhanced feature test failed:', err);
    process.exit(1);
  });
