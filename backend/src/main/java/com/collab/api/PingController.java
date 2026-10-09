package com.collab.api;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Sabse simple endpoint: check karne ke liye ki server chal raha hai. */
@RestController
@RequestMapping("/api")
public class PingController {

  @GetMapping("/ping")
  public Map<String, String> ping() {
    return Map.of("status", "ok", "service", "collab-backend");
  }
}
