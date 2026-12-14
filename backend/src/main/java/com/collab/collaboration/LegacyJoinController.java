package com.collab.collaboration;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.server.ResponseStatusException;

@Controller
public class LegacyJoinController {
  @GetMapping("/join/{token}")
  public String join(@PathVariable String token) {
    if (!token.matches("[a-fA-F0-9]{32,64}"))
      throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return "redirect:/app/index.html#invite=" + token;
  }
}
