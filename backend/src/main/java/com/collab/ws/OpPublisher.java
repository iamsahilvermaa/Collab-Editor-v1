package com.collab.ws;

import com.collab.live.LiveDocuments;
import com.collab.ot.OtDocument;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;

/**
 * Server ke apne edit (jaise version restore) ko room ke SAB logon ko "op" ki tarah bhejta hai. Jo
 * user restore karwata hai uska browser bhi isse normal remote edit ki tarah apply kar leta hai.
 */
@Component
public class OpPublisher implements LiveDocuments.Publisher {

  private static final Logger log = LoggerFactory.getLogger(OpPublisher.class);

  private final DocumentRoomRegistry rooms;
  private final ObjectMapper mapper;

  public OpPublisher(DocumentRoomRegistry rooms, ObjectMapper mapper) {
    this.rooms = rooms;
    this.mapper = mapper;
  }

  @Override
  public void publish(UUID documentId, UUID fromUserId, OtDocument.Applied applied) {
    String json;
    try {
      json =
          mapper.writeValueAsString(
              Envelope.of(
                  "op",
                  new OpMessage(
                      fromUserId, applied.revision(), OpCodec.toJson(mapper, applied.ops()))));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("JSON banane mein error", e);
    }
    for (Peer peer : rooms.peers(documentId)) {
      try {
        peer.session().sendMessage(new TextMessage(json));
      } catch (Exception e) {
        log.warn("[ws] publish fail {}: {}", peer.sessionId(), e.getMessage());
      }
    }
  }
}
