package com.collab.api;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The simplest endpoint: to check whether the server is running. */
@RestController
@RequestMapping("/api")
public class PingController {

  @GetMapping("/ping")
  public Map<String, String> ping() {
    return Map.of("status", "ok", "service", "collab-backend");
  }
}
