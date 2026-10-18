#!/usr/bin/env bash
# Run from the project root (the folder with backend/ and frontend/).
# These files belong to the removed OT system or to older phases. Nothing that is still used refers to them
# (checked by searching every import / class name). Review the list, then run: bash delete-stale-files.sh
set -e
B=backend/src/main/java/com/collab
T=backend/src/test/java/com/collab
F=frontend/src

rm -fv \
  $B/ws/DocumentWebSocketHandler.java $B/ws/ClusterBus.java $B/ws/ClusterCoordinator.java $B/ws/ClusterMessage.java \
  $B/ws/LeaseStore.java $B/ws/RedisClusterBus.java $B/ws/RedisLeaseStore.java $B/ws/RemoteWebSocketSession.java \
  $B/ws/DocumentRoomRegistry.java $B/ws/Envelope.java $B/ws/OpCodec.java $B/ws/OpMessage.java $B/ws/OpPublisher.java \
  $B/ws/Peer.java $B/ws/PeerFanout.java $B/ws/PeerInfo.java $B/ws/WsLimits.java $B/ws/WsLimitsConfig.java \
  $B/live/LiveConfig.java $B/live/LiveDocument.java $B/live/LiveDocuments.java \
  $B/ot/InvalidOpException.java $B/ot/Op.java $B/ot/Ot.java $B/ot/OtDocument.java \
  $B/document/JpaDocumentPersistence.java \
  $T/ot/OtDocumentHistoryTest.java $T/ot/OtSimulation.java $T/ot/OtTest.java \
  $T/live/InMemoryPersistence.java $T/live/LiveDocumentsDiscardTest.java $T/live/LiveDocumentsTest.java \
  $T/ws/ClusterTwoNodeTest.java $T/ws/DocumentWebSocketHandlerPresenceTest.java \
  $T/ws/DocumentWebSocketHandlerSecurityTest.java $T/ws/DocumentWebSocketHandlerTest.java

rm -fv \
  $F/ot/ot.js $F/ot/client.js $F/ot/simulation.test.mjs $F/ot/split.test.mjs \
  $F/editing/merge.js $F/editing/merge.test.mjs $F/editing/durable.js $F/editing/history.js $F/editing/history.test.mjs \
  $F/editing/find.js $F/editing/find.test.mjs $F/editing/reconnect.test.mjs $F/editing/restart.test.mjs \
  $F/components/Toolbar.jsx $F/components/CursorLayer.jsx $F/components/MouseLayer.jsx \
  $F/components/FindBar.jsx $F/components/FindLayer.jsx $F/components/ImageModal.jsx \
  frontend/docs/CURSOR-PROTOCOL.md docs/PHASE7-STATUS.md collab-slim.zip

# The phase-6 browser build. It still opens the removed /ws/documents socket. Rebuild instead:
#   cd frontend && npm ci && npm run build
rm -rfv backend/src/main/resources/static/app

rmdir --ignore-fail-on-non-empty $B/ot $B/live $T/ot $T/live $F/ot 2>/dev/null || true
echo "Done. Now: cd backend && mvn spotless:apply && mvn verify    and    cd frontend && npm ci && npm test && npm run build"
