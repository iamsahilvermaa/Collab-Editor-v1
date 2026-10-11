package com.collab.ws;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

  private final DocumentWebSocketHandler handler;
  private final DocumentHandshakeInterceptor interceptor;

  // Dev mein "*". Production mein application.yml mein app.ws.allowed-origins set karo.
  private final String[] allowedOrigins;

  public WebSocketConfig(
      DocumentWebSocketHandler handler,
      DocumentHandshakeInterceptor interceptor,
      @Value("${app.ws.allowed-origins:*}") String[] allowedOrigins) {
    this.handler = handler;
    this.interceptor = interceptor;
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry
        .addHandler(handler, "/ws/documents/*")
        .addInterceptors(interceptor)
        .setAllowedOriginPatterns(allowedOrigins);
  }

  @Bean
  public ServletServerContainerFactoryBean webSocketContainer() {
    ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
    container.setMaxTextMessageBufferSize(64 * 1024); // bada message aaye to connection band
    container.setMaxSessionIdleTimeout(5 * 60 * 1000L); // 5 min idle = disconnect
    return container;
  }
}
