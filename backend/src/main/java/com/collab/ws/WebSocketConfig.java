package com.collab.ws;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

/**
 * Size and idle limits of the WebSocket container. The only socket endpoint is the Yjs relay at
 * /ws/yjs/{documentId} (see {@link YjsWebSocketConfig}).
 */
@Configuration
public class WebSocketConfig {

  @Bean
  public ServletServerContainerFactoryBean webSocketContainer() {
    ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
    container.setMaxTextMessageBufferSize(64 * 1024); // the Yjs relay sends binary only
    container.setMaxBinaryMessageBufferSize(4 * 1024 * 1024); // snapshots of big pages
    // An editor sends a cursor frame at least every 15 s (Yjs awareness keep-alive), so 5 minutes
    // without anything means the browser is gone.
    container.setMaxSessionIdleTimeout(5 * 60 * 1000L);
    return container;
  }
}
