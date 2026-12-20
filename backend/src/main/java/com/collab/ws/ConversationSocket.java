package com.collab.ws;

import com.collab.collaboration.ConversationController;
import com.collab.document.AccessChangedEvent;
import com.collab.document.DocumentDeletedEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Document-scoped chat notifications and WebRTC signalling. Audio never travels through this
 * server.
 */
@Component
public class ConversationSocket extends TextWebSocketHandler {
  private static final int MAX_VOICE = 4, MAX_ROOM = 64;
  private static final CloseStatus DENIED = new CloseStatus(4403, "Document access removed");
  private final ObjectMapper json;
  private final CollabAuthGateway gateway;
  private final Map<String, Peer> peers = new ConcurrentHashMap<>();
  private final Map<UUID, Room> rooms = new ConcurrentHashMap<>();
  private final ScheduledExecutorService checks =
      Executors.newSingleThreadScheduledExecutor(
          r -> {
            Thread t = new Thread(r, "conversation-access-check");
            t.setDaemon(true);
            return t;
          });

  private static class Room {
    final Map<String, Peer> members = new ConcurrentHashMap<>();
  }

  private static class Peer {
    final WebSocketSession session;
    final UUID doc;
    final WsUser user;
    final Room room;
    volatile boolean voice, camera, mic, screen, hand;
    long lastReaction, lastChat;
    long lastTyping;
    long window = System.currentTimeMillis();
    int frames;

    Peer(WebSocketSession s, UUID doc, WsUser user, Room room) {
      this.session = new ConcurrentWebSocketSessionDecorator(s, 3000, 256 * 1024);
      this.doc = doc;
      this.user = user;
      this.room = room;
    }
  }

  public ConversationSocket(ObjectMapper json, CollabAuthGateway gateway) {
    this.json = json;
    this.gateway = gateway;
    checks.scheduleWithFixedDelay(this::recheck, 30, 30, TimeUnit.SECONDS);
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession session) throws Exception {
    var doc = (UUID) session.getAttributes().get(WsAttributes.DOCUMENT_ID);
    var user = (WsUser) session.getAttributes().get(WsAttributes.USER);
    if (doc == null || user == null) {
      session.close(DENIED);
      return;
    }
    // compute serializes joins and removal of an empty room for this document.
    session.setTextMessageSizeLimit(48*1024);
    rooms.compute(
        doc,
        (id, existing) -> {
          Room room = existing == null ? new Room() : existing;
          synchronized (room) {
            if (room.members.size() >= MAX_ROOM) {
              close(session, new CloseStatus(1013, "Room is full"));
              return room;
            }
            Peer peer = new Peer(session, doc, user, room);
            room.members.put(session.getId(), peer);
            peers.put(session.getId(), peer);
            send(peer, Map.of("type", "hello", "id", session.getId()));
            send(peer, Map.of("type", "voice-roster", "peers", roster(room)));
          }
          return room;
        });
  }

  @Override
  protected void handleTextMessage(WebSocketSession session, TextMessage message) {
    Peer p = peers.get(session.getId());
    if (p == null) return;
    synchronized (p.room) {
      if (!p.room.members.containsKey(session.getId())) return;
      if (expired(p)) {
        close(p.session, new CloseStatus(4401, "Session expired"));
        return;
      }
      long now = System.currentTimeMillis();
      if (now - p.window >= 1000) {
        p.window = now;
        p.frames = 0;
      }
      if (++p.frames > 50 || message.getPayloadLength() > 48 * 1024) {
        close(p.session, CloseStatus.POLICY_VIOLATION);
        return;
      }
      try {
        JsonNode node = json.readTree(message.getPayload());
        String type = node.path("type").asText("");
        switch (type) {
          case "ping" -> send(p, Map.of("type", "pong"));
          case "typing" -> {
            if (now - p.lastTyping > 1000) {
              p.lastTyping = now;
              broadcast(
                  p.room,
                  Map.of("type", "typing", "userId", p.user.id(), "name", p.user.displayName()),
                  session.getId());
            }
          }
          case "voice-join" -> {
            if (p.voice) return;
            if(gateway.accessFor(p.user.id(),p.doc).isEmpty()){ close(p.session,DENIED);return; }
            if(p.room.members.values().stream().anyMatch(other -> other.voice && other.user.id().equals(p.user.id()))){
              send(p,Map.of("type","voice-error","message","You are already in this meeting on another tab or device."));return;
            }
            if (roster(p.room).size() >= MAX_VOICE) {
              send(
                  p,
                  Map.of("type", "voice-error", "message", "This call already has four people."));
              return;
            }
            List<Map<String, Object>> existing = roster(p.room);
            p.voice = true;
            send(p, Map.of("type", "voice-joined", "peers", existing));
            publishRoster(p.room);
          }
          case "voice-leave" -> leaveVoice(p);
          case "meet-state" -> {
            if(!p.voice)return;
            p.mic=node.path("mic").asBoolean(false);
            p.camera=node.path("camera").asBoolean(false);
            p.screen=node.path("screen").asBoolean(false);
            p.hand=node.path("hand").asBoolean(false);
            publishRoster(p.room);
          }
          case "meet-react", "meet-chat" -> {
            if(!p.voice)return;
            boolean reaction=type.equals("meet-react");
            String text=node.path("text").asText("").strip();
            if(reaction){
              if(!List.of("👍","👏","❤️","🎉","😂").contains(text)||now-p.lastReaction<500)return;
              p.lastReaction=now;
            }else{
              if(text.isBlank()||text.length()>1000)return;
              if(now-p.lastChat<250){send(p,Map.of("type","error","message","Message not sent. Please slow down."));return;}
              p.lastChat=now;
            }
            var event=Map.of("type",type,"from",session.getId(),"name",p.user.displayName(),"text",text);
            for(Peer member:p.room.members.values())if(member.voice)send(member,event);
          }
          case "meet-remove" -> {
            if(!p.voice||!gateway.accessFor(p.user.id(),p.doc).map(a->a.canManage()).orElse(false))return;
            Peer other=p.room.members.get(node.path("to").asText(""));
            if(other==null||other==p||!other.voice)return;
            leaveVoice(other);
            send(other,Map.of("type","voice-error","message","The document owner removed you from this call."));
          }
          case "signal" -> {
            if (!p.voice) return;
            Peer target = p.room.members.get(node.path("to").asText(""));
            if (target == null || target == p || !target.voice || expired(target)) return;
            JsonNode description = node.get("description"), candidate = node.get("candidate");
            if (description != null
                && description.isObject()
                && List.of("offer", "answer").contains(description.path("type").asText())
                && description.path("sdp").isTextual()
                && description.path("sdp").asText().length() < 40000) {
              send(
                  target,
                  Map.of("type", "signal", "from", session.getId(), "description", description));
            } else if (candidate != null
                && candidate.isObject()
                && candidate.path("candidate").isTextual()
                && candidate.path("candidate").asText().length() < 4096) {
              send(
                  target,
                  Map.of("type", "signal", "from", session.getId(), "candidate", candidate));
            }
          }
          default -> {
            /* ignore unknown commands; client cannot invent chat authors or rooms */
          }
        }
      } catch (Exception e) {
        send(p, Map.of("type", "error", "message", "Invalid conversation message"));
      }
    }
  }

  private boolean expired(Peer p) {
    return p.user.tokenExpiresAt() != null && !p.user.tokenExpiresAt().isAfter(Instant.now());
  }

  private List<Map<String, Object>> roster(Room room) {
    List<Map<String, Object>> out = new ArrayList<>();
    for (Peer p : room.members.values())
      if (p.voice && !expired(p))
        out.add(
            Map.of("id", p.session.getId(), "userId", p.user.id(), "name", p.user.displayName(),"mic",p.mic,"camera",p.camera,"screen",p.screen,"hand",p.hand));
    return out;
  }

  private void publishRoster(Room room) {
    broadcast(room, Map.of("type", "voice-roster", "peers", roster(room)), null);
  }

  private void leaveVoice(Peer p) {
    if (p.voice) {
      p.voice = p.mic=p.camera=p.screen=p.hand=false;
      publishRoster(p.room);
    }
  }

  private void send(Peer p, Object message) {
    if (!p.session.isOpen() || expired(p)) return;
    try {
      p.session.sendMessage(new TextMessage(json.writeValueAsString(message)));
    } catch (Exception e) {
      close(p.session, CloseStatus.SERVER_ERROR);
    }
  }

  private void broadcast(Room room, Object message, String except) {
    for (Peer p : room.members.values()) if (!p.session.getId().equals(except)) send(p, message);
  }

  private static void close(WebSocketSession s, CloseStatus status) {
    try {
      s.close(status);
    } catch (Exception ignored) {
    }
  }

  private void remove(String id) {
    Peer p = peers.remove(id);
    if (p == null) return;
    rooms.computeIfPresent(
        p.doc,
        (doc, room) -> {
          room.members.remove(id);
          return room.members.isEmpty() ? null : room;
        });
    synchronized(p.room){if(p.voice)leaveVoice(p);}
  }

  @Override
  public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
    remove(session.getId());
  }

  @Override
  public void handleTransportError(WebSocketSession session, Throwable exception) {
    close(session, CloseStatus.SERVER_ERROR);
    remove(session.getId());
  }

  @TransactionalEventListener
  public void posted(ConversationController.Posted event) {
    Room room = rooms.get(event.documentId());
    if (room != null) broadcast(room, Map.of("type", "message", "message", event.message()), null);
  }

  @TransactionalEventListener
  public void accessChanged(AccessChangedEvent event) {
    if (event.removed())
      for (Peer p : peers.values())
        if (p.doc.equals(event.documentId()) && p.user.id().equals(event.userId())) {
          remove(p.session.getId());
          close(p.session, DENIED);
        }
  }

  @TransactionalEventListener
  public void deleted(DocumentDeletedEvent event) {
    for (Peer p : peers.values())
      if (p.doc.equals(event.documentId())) {
        remove(p.session.getId());
        close(p.session, DENIED);
      }
  }

  private void recheck() {
    for (Peer p : peers.values())
      try {
        var token =
            UriComponentsBuilder.fromUri(p.session.getUri())
                .build()
                .getQueryParams()
                .getFirst("token");
        if (expired(p)
            || token == null
            || gateway.authenticate(token).filter(u -> u.id().equals(p.user.id())).isEmpty()) {
          remove(p.session.getId());
          close(p.session, new CloseStatus(4401, "Session expired"));
        } else if (gateway.accessFor(p.user.id(), p.doc).isEmpty()) {
          remove(p.session.getId());
          close(p.session, DENIED);
        }
      } catch (Exception e) {
        remove(p.session.getId());
        close(p.session, new CloseStatus(1013, "Unable to verify access"));
      }
  }

  @PreDestroy
  void stop() {
    checks.shutdownNow();
    for (Peer p : peers.values()) close(p.session, CloseStatus.GOING_AWAY);
  }
}
