package com.collab.ws;

import com.fasterxml.jackson.annotation.JsonInclude;

/** Har WebSocket message ka common shape: {"type": "...", "data": ...}. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record Envelope<T>(String type, T data) {

  public static <T> Envelope<T> of(String type, T data) {
    return new Envelope<>(type, data);
  }
}
