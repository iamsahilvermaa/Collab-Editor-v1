package com.collab.ws;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

/** Registers the live editing relay at /ws/yjs/{documentId}. */
@Configuration
@EnableWebSocket
public class YjsWebSocketConfig implements WebSocketConfigurer {

  private final YjsRelayHandler handler;
  private final DocumentHandshakeInterceptor interceptor;
  private final ConversationSocket conversation;
  private final String[] allowedOrigins;

  public YjsWebSocketConfig(
      YjsRelayHandler handler,
      DocumentHandshakeInterceptor interceptor,
      ConversationSocket conversation,
      @Value("${app.ws.allowed-origins:*}") String[] allowedOrigins) {
    this.handler = handler;
    this.interceptor = interceptor;
    this.conversation = conversation;
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry
        .addHandler(handler, "/ws/yjs/*")
        .addInterceptors(interceptor)
        .setAllowedOriginPatterns(allowedOrigins);
    registry
        .addHandler(conversation, "/ws/conversation/*")
        .addInterceptors(interceptor)
        .setAllowedOriginPatterns(allowedOrigins);
  }
}
