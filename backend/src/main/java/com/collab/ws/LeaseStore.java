package com.collab.ws;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

/**
 * "Is document ka owner kaun sa server hai" ka register. Ek document ka ek hi owner ho sakta hai,
 * aur wo owner tab tak rehta hai jab tak lease renew karta rahe (asli: Redis key with expiry).
 */
public interface LeaseStore {

  Optional<String> owner(UUID documentId);

  /** Koi owner na ho to mujhe bana do. True = ab main owner hoon. */
  boolean tryAcquire(UUID documentId, String nodeId, Duration ttl);

  /**
   * Lease badhao. Key kho gayi aur kisi aur ne nahi li to wapas le lo. False = kisi aur ki ho gayi.
   */
  boolean renew(UUID documentId, String nodeId, Duration ttl);

  /** Sirf tab hatao jab abhi bhi meri ho. */
  void release(UUID documentId, String nodeId);

  /** "Main zinda hoon" ka nishan, taaki doosre dead server pehchan sakein. */
  void heartbeat(String nodeId, Duration ttl);

  boolean nodeAlive(String nodeId);
}
