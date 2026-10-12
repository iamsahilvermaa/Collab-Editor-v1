package com.collab.ws;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.springframework.web.socket.TextMessage;

/**
 * Ek message room ke sab logon ko. Is server ke sockets ko seedha, aur doosre servers ke users ko
 * har server par sirf EK Redis message (jisme us server ke saare session ids hon). Isse 500 logon
 * ke room mein bhi har edit par Redis par servers ki ginti jitne publish hote hain, users ki nahi.
 */
final class PeerFanout {

  private PeerFanout() {}

  static void deliver(Collection<Peer> peers, String exceptSessionId, String json, Logger log) {
    Map<String, List<RemoteWebSocketSession>> remoteByNode = null;
    for (Peer p : peers) {
      if (exceptSessionId != null && exceptSessionId.equals(p.sessionId())) {
        continue;
      }
      RemoteWebSocketSession remote = p.remote();
      if (remote != null) {
        if (remoteByNode == null) {
          remoteByNode = new LinkedHashMap<>();
        }
        remoteByNode.computeIfAbsent(remote.originNode(), k -> new ArrayList<>()).add(remote);
        continue;
      }
      try {
        p.session().sendMessage(new TextMessage(json));
      } catch (Exception e) {
        log.warn("[ws] send fail {}: {}", p.sessionId(), e.getMessage());
      }
    }
    if (remoteByNode != null) {
      for (List<RemoteWebSocketSession> group : remoteByNode.values()) {
        try {
          RemoteWebSocketSession.sendBatch(group, json);
        } catch (RuntimeException e) {
          log.warn("[ws] remote send fail: {}", e.getMessage());
        }
      }
    }
  }
}
